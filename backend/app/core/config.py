import logging
import secrets
from typing import List, Optional
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    # App General Settings
    PROJECT_NAME: str = "Multilingual RAG Platform"
    API_V1_STR: str = "/api/v1"
    LOG_LEVEL: str = "INFO"

    # Database Settings
    DATABASE_URL: str = "postgresql://postgres:password@localhost:5432/rag_db"

    # Cache / Message Broker Settings
    REDIS_URL: str = "redis://localhost:6379/0"

    # Vector Store Settings
    CHROMA_HOST: str = "localhost"
    CHROMA_PORT: int = 8000
    CHROMA_COLLECTION_NAME: str = "rag_documents"

    # Security Settings
    # Must be set via environment / .env in any real deployment. If unset, a random
    # secret is generated at startup (tokens then stop working after a restart).
    JWT_SECRET: Optional[str] = None
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 day

    # Initial admin account seeded on first startup. If ADMIN_PASSWORD is unset,
    # a random one is generated and printed once in the startup logs.
    ADMIN_EMAIL: str = "admin@ragplatform.com"
    ADMIN_PASSWORD: Optional[str] = None

    # LLM Provider Keys
    OPENAI_API_KEY: Optional[str] = None
    GEMINI_API_KEY: Optional[str] = None
    IBM_GRANITE_API_KEY: Optional[str] = None
    IBM_GRANITE_URL: str = "https://us-south.ml.cloud.ibm.com"
    IBM_GRANITE_PROJECT_ID: Optional[str] = None

    # LLM Defaults
    DEFAULT_LLM_PROVIDER: str = "gemini"  # "openai", "gemini", or "granite"
    # One model per provider, so picking a provider never sends it another
    # provider's model name. Providers retire models: override these in .env.
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    OPENAI_MODEL: str = "gpt-4o-mini"
    GRANITE_MODEL: str = "ibm/granite-3-8b-instruct"

    def model_for(self, provider: Optional[str] = None) -> str:
        provider = provider or self.DEFAULT_LLM_PROVIDER
        return {
            "gemini": self.GEMINI_MODEL,
            "openai": self.OPENAI_MODEL,
            "granite": self.GRANITE_MODEL,
        }.get(provider, self.GEMINI_MODEL)

    # OCR Settings
    TESSERACT_CMD: str = "tesseract"

    # Text Chunking Settings
    DEFAULT_CHUNK_SIZE: int = 500
    DEFAULT_CHUNK_OVERLAP: int = 50
    MAX_CHUNK_SIZE: int = 2000

    # Model Settings (for local sentence transformers)
    EMBEDDING_MODEL_NAME: str = "BAAI/bge-m3"
    RERANK_MODEL_NAME: str = "BAAI/bge-reranker-large"

    # Security / File Limits
    ALLOWED_EXTENSIONS: List[str] = ["pdf", "docx", "txt"]
    MAX_FILE_SIZE_MB: int = 15  # 15 MB

    # Semantic Cache Settings
    # Measured with benchmark/run.py: same-meaning paraphrases score 0.75-0.90,
    # but a look-alike question with a different answer scores up to 0.965. No
    # threshold separates them, so the cache only serves near-identical
    # questions; 0.98 leaves a margin above 0.965.
    SEMANTIC_CACHE_THRESHOLD: float = 0.98
    SEMANTIC_CACHE_TTL: int = 3600 * 24  # 1 day

    class Config:
        case_sensitive = True
        env_file = ".env"
        # Unknown keys in .env (e.g. the old DEFAULT_LLM_MODEL) shouldn't stop startup
        extra = "ignore"

settings = Settings()

if not settings.JWT_SECRET:
    logging.getLogger("app.config").warning(
        "JWT_SECRET is not set; using a random per-process secret. "
        "Set JWT_SECRET in the environment for persistent sessions."
    )
    settings.JWT_SECRET = secrets.token_urlsafe(48)
