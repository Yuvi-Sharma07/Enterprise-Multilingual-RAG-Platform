import logging
from datetime import datetime
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from app.core.config import settings
from app.services.cache import semantic_cache_service
from app.services.document_processing import document_processing_service
from app.services.llm import llm_service
from app.retriever.hybrid import hybrid_retriever
from app.reranker.reranker import reranker
from app.repositories.chat import chat_message_repository, chat_session_repository
from app.repositories.analytics import analytics_repository

logger = logging.getLogger("app.services.rag_engine")

class RAGEngineService:
    """Orchestrates RAG workflows: semantic cache, query translation/expansion, hybrid search, reranking, and generation."""
    
    def _detect_and_translate_query(
        self, 
        query: str, 
        provider: str, 
        model: str
    ) -> tuple[str, str]:
        """Detects language and translates queries to English if Hindi or Punjabi."""
        lang = document_processing_service.detect_language(query)
        # Standard maps
        lang_names = {
            "hi": "Hindi",
            "pa": "Punjabi",
            "en": "English"
        }
        
        target_lang = lang_names.get(lang, "English")
        
        # If query is not in English, translate it to English for better document matching
        if lang != "en" and lang in ["hi", "pa"]:
            logger.info(f"Query language '{lang}' detected. Translating query to English...")
            translation_prompt = (
                f"You are a translation assistant. Translate the following search query into a clear English search query. "
                f"Provide ONLY the English translation. Do not include any explanations or quotes.\n\nQuery: {query}"
            )
            try:
                trans_result = llm_service.generate(
                    prompt=translation_prompt,
                    provider=provider,
                    model=model
                )
                translated_query = trans_result["text"].strip().replace('"', '')
                logger.info(f"Translated query: '{query}' -> '{translated_query}'")
                return translated_query, target_lang
            except Exception as e:
                logger.error(f"Failed to translate query: {str(e)}")
                return query, target_lang
                
        return query, target_lang

    def _expand_query_variations(
        self, 
        query: str, 
        provider: str, 
        model: str
    ) -> List[str]:
        """Generates query variations to improve recall (Query Expansion)."""
        logger.info(f"Expanding queries for: '{query}'")
        expansion_prompt = (
            f"You are a search optimizer. Generate exactly 2 alternative query variations for the following search terms. "
            f"Write each alternative on a new line. Do not write bullet points, numbering, or introductory text. "
            f"Keep variations concise.\n\nQuery: {query}"
        )
        
        variations = [query]
        try:
            exp_result = llm_service.generate(
                prompt=expansion_prompt,
                provider=provider,
                model=model
            )
            lines = exp_result["text"].strip().split("\n")
            for line in lines:
                cleaned = line.strip().strip("-").strip("*").strip("123456789. ")
                if cleaned and cleaned.lower() != query.lower():
                    variations.append(cleaned)
            logger.info(f"Expanded queries: {variations}")
        except Exception as e:
            logger.error(f"Failed to expand query: {str(e)}")
            
        return variations[:3]

    def answer_query(
        self,
        db: Session,
        user_id: Any,
        session_id: Any,
        user_query: str,
        llm_provider: Optional[str] = None,
        llm_model: Optional[str] = None,
        filter_doc_ids: Optional[List[Any]] = None,
        enable_expansion: bool = True
    ) -> Dict[str, Any]:
        """Performs full sync RAG pipeline, checking semantic cache first."""
        provider = llm_provider or settings.DEFAULT_LLM_PROVIDER
        model = llm_model or settings.model_for(provider)
        
        # 1. Check Semantic Cache
        cached_response = semantic_cache_service.get(db, user_id, user_query)
        if cached_response:
            # Create cached chat message
            msg_data = {
                "session_id": session_id,
                "sender": "ai",
                "content": cached_response,
                "tokens_used": 0,
                "response_time_ms": 0,
                "llm_provider": provider,
                "llm_model": f"{model} (cached)"
            }
            ai_message = chat_message_repository.create(db, obj_in_data=msg_data)
            
            # Log Cache Hit Event
            analytics_repository.create(db, obj_in_data={
                "user_id": user_id,
                "event_type": "cache_hit",
                "metadata_json": {"query": user_query}
            })
            
            return {
                "answer": cached_response,
                "retrieved_chunks": [],
                "cached": True,
                "message": ai_message
            }

        # 2. Detect Language & Translate
        search_query, target_language = self._detect_and_translate_query(user_query, provider, model)

        # 3. Query Expansion
        queries_to_search = [search_query]
        if enable_expansion:
            queries_to_search = self._expand_query_variations(search_query, provider, model)

        # 4. Multi-Query Hybrid Retrieval
        merged_chunks = {}
        for q in queries_to_search:
            chunks = hybrid_retriever.retrieve(
                db=db,
                user_id=user_id,
                query=q,
                k=7,
                filter_doc_ids=filter_doc_ids
            )
            for chunk in chunks:
                vid = chunk["id"]
                if vid not in merged_chunks or chunk["rrf_score"] > merged_chunks[vid]["rrf_score"]:
                    merged_chunks[vid] = chunk

        candidate_list = list(merged_chunks.values())

        # 5. Rerank
        reranked_chunks = reranker.rerank(
            query=search_query,
            chunks=candidate_list,
            top_n=5
        )

        # 6. Build Context Prompt
        context_str = "\n\n".join([
            f"[Source page: {c['metadata'].get('page')}]: {c['document']}" 
            for c in reranked_chunks
        ])

        system_prompt = (
            "You are an advanced, enterprise-grade AI assistant. Your task is to answer the user's question accurately "
            "using only the provided retrieved document context.\n\n"
            "Guidelines:\n"
            "1. If the retrieved context does not contain enough information to answer the question, state that clearly. "
            "Do not make up answers.\n"
            "2. Rely strictly on the context. Do not hallucinate.\n"
            f"3. You MUST write your final response in this language: {target_language}.\n"
            "4. Provide structured, clean, and helpful answers.\n\n"
            f"Retrieved Context:\n{context_str}"
        )

        # 7. Generate Response
        llm_response = llm_service.generate(
            prompt=user_query,
            system_prompt=system_prompt,
            provider=provider,
            model=model
        )

        answer_text = llm_response["text"]
        tokens_used = llm_response["tokens_used"]
        response_time = llm_response["response_time_ms"]

        # 8. Set Semantic Cache for future hits
        semantic_cache_service.set(db, user_id, user_query, answer_text)

        # 9. Format retrieved chunks metadata for database logging
        chunks_metadata = []
        for c in reranked_chunks:
            chunks_metadata.append({
                "chunk_id": c["id"],
                "document_id": c["metadata"].get("document_id"),
                "page": c["metadata"].get("page"),
                "text": c["document"][:200] + "..."
            })

        # Save AI Answer Message
        msg_data = {
            "session_id": session_id,
            "sender": "ai",
            "content": answer_text,
            "query_translation": search_query if search_query != user_query else None,
            "retrieved_chunks": chunks_metadata,
            "tokens_used": tokens_used,
            "response_time_ms": response_time,
            "llm_provider": provider,
            "llm_model": model
        }
        ai_message = chat_message_repository.create(db, obj_in_data=msg_data)

        # 10. Log Query Analytics Event
        analytics_repository.create(db, obj_in_data={
            "user_id": user_id,
            "event_type": "query",
            "latency_ms": response_time,
            "token_count": tokens_used,
            "metadata_json": {
                "llm_provider": provider,
                "llm_model": model,
                "chunks_retrieved": len(reranked_chunks),
                "language": target_language
            }
        })

        # Update Session modification time
        session = chat_session_repository.get(db, id=session_id)
        if session:
            session.updated_at = datetime.utcnow()
            db.commit()

        return {
            "answer": answer_text,
            "retrieved_chunks": chunks_metadata,
            "cached": False,
            "latency_ms": response_time,
            "tokens_used": tokens_used,
            "message": ai_message
        }

# Singleton helper
rag_engine_service = RAGEngineService()
