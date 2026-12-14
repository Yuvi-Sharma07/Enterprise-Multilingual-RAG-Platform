import logging
import hashlib
import uuid
from datetime import datetime, timedelta
from typing import Any, Optional
from sqlalchemy.orm import Session
from app.core.config import settings
from app.services.embedding import embedding_service
from app.vector_store.chroma import vector_store, get_or_create_collection
from app.repositories.analytics import semantic_cache_repository
from app.models.models import SemanticCache

logger = logging.getLogger("app.services.cache")


def query_script(text: str) -> str:
    """The writing system of a query: devanagari, gurmukhi or latin.

    The cache is scoped by script so that a Punjabi question is never answered
    with a cached Hindi or English answer: bge-m3 is multilingual, so the same
    question in two languages embeds almost identically, but the cached text is
    in the language it was first asked in.
    """
    deva = sum(1 for ch in text if "\u0900" <= ch <= "\u097f")
    guru = sum(1 for ch in text if "\u0a00" <= ch <= "\u0a7f")
    if deva == 0 and guru == 0:
        return "latin"
    return "devanagari" if deva >= guru else "gurmukhi"

class SemanticCacheService:
    """Provides vector-similarity-based semantic caching for LLM responses."""
    
    def __init__(self):
        self._cache_collection = None

    @property
    def cache_collection(self):
        """Lazy loader for cache vector collection."""
        if self._cache_collection is None:
            try:
                # We reuse the main Chroma client but load/create a dedicated cache collection
                self._cache_collection = get_or_create_collection(vector_store.client, "semantic_cache_collection")
            except Exception as e:
                logger.error(f"Failed to create/get semantic cache collection in Chroma: {str(e)}")
        return self._cache_collection

    def _get_query_hash(self, user_id: Any, text: str) -> str:
        # Scoped per user: answers are built from the user's private documents,
        # so they must never be served to another user.
        key = f"{user_id}:{text.strip().lower()}"
        return hashlib.sha256(key.encode("utf-8")).hexdigest()

    @staticmethod
    def _cache_id(q_hash: str) -> uuid.UUID:
        # SemanticCache.id is a UUID column, so derive a deterministic UUID from the hash.
        return uuid.uuid5(uuid.NAMESPACE_OID, q_hash)

    def get(self, db: Session, user_id: Any, query: str) -> Optional[str]:
        """Looks up similar query responses in the semantic cache.
        
        Returns cached text if a highly similar query (> threshold) in the same
        script is found and has not expired.
        """
        if self.cache_collection is None:
            return None

        try:
            # 1. Generate query embedding
            query_vector = embedding_service.embed_query(query)
            
            # 2. Query Chroma for similar cached query
            results = self.cache_collection.query(
                query_embeddings=[query_vector],
                n_results=1,
                where={"$and": [{"user_id": str(user_id)}, {"script": query_script(query)}]}
            )
            
            if not results or not results["ids"] or len(results["ids"][0]) == 0:
                return None
                
            distance = results["distances"][0][0]
            similarity = 1.0 - distance
            
            # If similarity is below our confidence threshold, it's a cache miss
            if similarity < settings.SEMANTIC_CACHE_THRESHOLD:
                logger.info(f"Semantic Cache Miss. Closest query similarity was {similarity:.2f}")
                return None

            cache_id = results["ids"][0][0]
            cached_query = results["documents"][0][0]
            
            # 3. Double-check expiration from SQL database
            sql_cache = semantic_cache_repository.get(db, id=uuid.UUID(cache_id))
            if not sql_cache:
                return None
                
            if sql_cache.expires_at < datetime.utcnow():
                # Cache expired, remove it asynchronously
                logger.info("Semantic cache hit but expired. Evicting...")
                self.evict(db, cache_id)
                return None
                
            logger.info(f"Semantic Cache HIT! Match: '{cached_query}' (Similarity: {similarity:.2f})")
            return sql_cache.response_text
            
        except Exception as e:
            logger.error(f"Error querying semantic cache: {str(e)}")
            return None

    def set(self, db: Session, user_id: Any, query: str, response: str) -> None:
        """Saves a new query and response pair into the cache."""
        if self.cache_collection is None:
            return

        try:
            q_hash = self._get_query_hash(user_id, query)
            cache_id = self._cache_id(q_hash)
            
            # Expiration
            expires_at = datetime.utcnow() + timedelta(seconds=settings.SEMANTIC_CACHE_TTL)
            
            # 1. Add to SQL database for lifecycle auditing
            # Delete if duplicate hash exists
            existing = db.query(SemanticCache).filter(SemanticCache.query_hash == q_hash).first()
            if existing:
                db.delete(existing)
                db.commit()

            cache_data = {
                "id": cache_id,
                "query_text": query,
                "query_hash": q_hash,
                "response_text": response,
                "expires_at": expires_at
            }
            semantic_cache_repository.create(db, obj_in_data=cache_data)
            
            # 2. Add to Chroma cache collection
            query_vector = embedding_service.embed_query(query)
            self.cache_collection.upsert(
                ids=[str(cache_id)],
                embeddings=[query_vector],
                metadatas=[{"expires_at": expires_at.isoformat(), "user_id": str(user_id),
                            "script": query_script(query)}],
                documents=[query]
            )
            logger.info(f"Successfully cached query semantically: '{query[:40]}...'")
            
        except Exception as e:
            db.rollback()
            logger.error(f"Error setting semantic cache: {str(e)}")

    def evict(self, db: Session, cache_id: str) -> None:
        """Evicts a cache entry from both Chroma and PostgreSQL."""
        try:
            # Delete from SQL
            semantic_cache_repository.remove(db, id=uuid.UUID(cache_id))
            # Delete from Chroma
            if self.cache_collection:
                self.cache_collection.delete(ids=[cache_id])
            logger.info(f"Evicted cache entry: {cache_id}")
        except Exception as e:
            logger.error(f"Failed to evict cache {cache_id}: {str(e)}")

# Singleton helper
semantic_cache_service = SemanticCacheService()
