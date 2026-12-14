import logging
import time
from typing import Generator, Dict, Any, Optional
import openai
import google.generativeai as genai
import requests
import tiktoken
from app.core.config import settings
from app.core.exceptions import LLMException

logger = logging.getLogger("app.llm")

class LLMService:
    """Unified service for orchestrating OpenAI, Gemini, and IBM Granite LLM generations."""
    
    def __init__(self):
        # Configure OpenAI Client
        self.openai_client = None
        if settings.OPENAI_API_KEY:
            self.openai_client = openai.OpenAI(api_key=settings.OPENAI_API_KEY)
            
        # Configure Gemini
        if settings.GEMINI_API_KEY:
            genai.configure(api_key=settings.GEMINI_API_KEY)

    def _estimate_tokens(self, text: str, model_name: str = "gpt-4o-mini") -> int:
        """Helper to compute token counts using tiktoken or simple word estimation."""
        try:
            encoding = tiktoken.encoding_for_model(model_name)
            return len(encoding.encode(text))
        except Exception:
            # Fallback estimation: roughly 4 characters per token
            return max(1, len(text) // 4)

    @staticmethod
    def _provider_error(provider: str, model: str, exc: Exception) -> LLMException:
        """Turns a provider SDK error into a readable LLMException."""
        if isinstance(exc, LLMException):
            return exc
        detail = str(exc).strip().splitlines()[0][:300] if str(exc).strip() else exc.__class__.__name__
        hint = ""
        if "not found" in detail.lower() or exc.__class__.__name__ == "NotFound":
            hint = (f" The model may be retired or unavailable for this API key: set "
                    f"{provider.upper()}_MODEL in .env to a current model.")
        return LLMException(f"{provider} model '{model}' failed: {exc.__class__.__name__}: {detail.rstrip('.')}.{hint}")

    def generate(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        provider: Optional[str] = None,
        model: Optional[str] = None
    ) -> Dict[str, Any]:
        """Runs synchronous completion return."""
        provider = provider or settings.DEFAULT_LLM_PROVIDER
        model = model or settings.model_for(provider)
        try:
            return self._generate(prompt, system_prompt, provider, model)
        except Exception as e:
            raise self._provider_error(provider, model, e) from e

    def _generate(
        self,
        prompt: str,
        system_prompt: Optional[str],
        provider: str,
        model: str
    ) -> Dict[str, Any]:
        
        start_time = time.time()
        logger.info(f"Generating completions via {provider} / {model}...")

        if provider == "openai":
            if not self.openai_client:
                raise LLMException("OpenAI API key not configured.")
            messages = []
            if system_prompt:
                messages.append({"role": "system", "content": system_prompt})
            messages.append({"role": "user", "content": prompt})

            resp = self.openai_client.chat.completions.create(
                model=model,
                messages=messages,
                temperature=0.3
            )
            text = resp.choices[0].message.content
            tokens = resp.usage.total_tokens if resp.usage else self._estimate_tokens(prompt + text)
            
        elif provider == "gemini":
            if not settings.GEMINI_API_KEY:
                raise LLMException("Gemini API key not configured.")
            
            # Combine system instruction and query context
            full_prompt = prompt
            if system_prompt:
                full_prompt = f"{system_prompt}\n\nUser Question:\n{prompt}"
                
            gemini_model = genai.GenerativeModel(model_name=model)
            resp = gemini_model.generate_content(
                full_prompt,
                generation_config={"temperature": 0.3}
            )
            text = resp.text
            tokens = self._estimate_tokens(full_prompt + text)

        elif provider == "granite":
            # IBM Granite REST API via Watsonx
            text, tokens = self._generate_granite_watsonx(prompt, system_prompt, model)
            
        else:
            raise LLMException(f"Unsupported LLM provider: {provider}")

        latency = int((time.time() - start_time) * 1000)
        return {
            "text": text,
            "tokens_used": tokens,
            "response_time_ms": latency,
            "provider": provider,
            "model": model
        }

    def generate_stream(
        self, 
        prompt: str, 
        system_prompt: Optional[str] = None,
        provider: Optional[str] = None,
        model: Optional[str] = None
    ) -> Generator[str, None, None]:
        """Streams generated completions chunk-by-chunk."""
        provider = provider or settings.DEFAULT_LLM_PROVIDER
        model = model or settings.model_for(provider)
        try:
            yield from self._generate_stream(prompt, system_prompt, provider, model)
        except Exception as e:
            raise self._provider_error(provider, model, e) from e

    def _generate_stream(
        self,
        prompt: str,
        system_prompt: Optional[str],
        provider: str,
        model: str
    ) -> Generator[str, None, None]:
        
        logger.info(f"Initiating stream via {provider} / {model}...")

        if provider == "openai":
            if not self.openai_client:
                raise LLMException("OpenAI API key not configured.")
            messages = []
            if system_prompt:
                messages.append({"role": "system", "content": system_prompt})
            messages.append({"role": "user", "content": prompt})

            stream = self.openai_client.chat.completions.create(
                model=model,
                messages=messages,
                temperature=0.3,
                stream=True
            )
            for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    yield chunk.choices[0].delta.content

        elif provider == "gemini":
            if not settings.GEMINI_API_KEY:
                raise LLMException("Gemini API key not configured.")
                
            full_prompt = prompt
            if system_prompt:
                full_prompt = f"{system_prompt}\n\nUser Question:\n{prompt}"

            gemini_model = genai.GenerativeModel(model_name=model)
            stream = gemini_model.generate_content(
                full_prompt,
                generation_config={"temperature": 0.3},
                stream=True
            )
            for chunk in stream:
                yield chunk.text

        elif provider == "granite":
            # IBM Granite streaming support via Watsonx REST Server or Fallback API
            # For simplicity in container environments, we run standard request stream or yield text in steps
            # Watsonx streaming endpoint can be queried, or we stream normal REST response
            # Let's mock a fast streaming response generator by yielding Granite chunks, or yielding full text in segments
            full_text, tokens = self._generate_granite_watsonx(prompt, system_prompt, model)
            # Yield in smaller increments to simulate token-by-token streaming
            words = full_text.split(" ")
            for i in range(0, len(words), 3):
                yield " ".join(words[i:i+3]) + " "
                time.sleep(0.02)
        else:
            raise LLMException(f"Unsupported LLM provider: {provider}")

    def _generate_granite_watsonx(
        self, 
        prompt: str, 
        system_prompt: Optional[str], 
        model: str
    ) -> tuple[str, int]:
        """Helper to invoke IBM Granite on Watsonx.ai REST Interface."""
        if not settings.IBM_GRANITE_API_KEY:
            # Fallback mock if key not set
            logger.warning("IBM Granite API key missing. Returning fallback response.")
            mock_text = "[Granite Fallback]: IBM Granite model mock response. Configure IBM_GRANITE_API_KEY to hit Watsonx endpoints."
            return mock_text, self._estimate_tokens(prompt + mock_text)

        # Watsonx authentication token request
        try:
            token_url = "https://iam.cloud.ibm.com/identity/token"
            headers = {"Content-Type": "application/x-www-form-urlencoded"}
            data = {
                "grant_type": "urn:ibm:params:oauth:grant-type:apikey",
                "apikey": settings.IBM_GRANITE_API_KEY
            }
            token_resp = requests.post(token_url, headers=headers, data=data, timeout=10)
            token_resp.raise_for_status()
            access_token = token_resp.json()["access_token"]
            
            # Generate request body
            watsonx_url = f"{settings.IBM_GRANITE_URL}/ml/v1/text/generation?version=2023-05-29"
            auth_headers = {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "Authorization": f"Bearer {access_token}"
            }
            
            input_text = prompt
            if system_prompt:
                input_text = f"<|system|>\n{system_prompt}\n<|user|>\n{prompt}\n<|assistant|>\n"
                
            payload = {
                "model_id": model,
                "input": input_text,
                "parameters": {
                    "decoding_method": "greedy",
                    "max_new_tokens": 1024,
                    "min_new_tokens": 1
                },
                "project_id": settings.IBM_GRANITE_PROJECT_ID
            }
            
            response = requests.post(watsonx_url, headers=auth_headers, json=payload, timeout=30)
            response.raise_for_status()
            
            res_json = response.json()
            generated_text = res_json["results"][0]["generated_text"]
            input_tokens = res_json["results"][0]["input_token_count"]
            gen_tokens = res_json["results"][0]["generated_token_count"]
            
            return generated_text, (input_tokens + gen_tokens)
            
        except Exception as e:
            logger.error(f"Error querying Watsonx API: {str(e)}")
            raise LLMException(f"Watsonx/Granite execution failed: {str(e)}")

# Singleton helper
llm_service = LLMService()
