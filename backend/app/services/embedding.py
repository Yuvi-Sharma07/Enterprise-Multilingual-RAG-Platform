import logging
from typing import List
from sentence_transformers import SentenceTransformer
from app.core.config import settings

logger = logging.getLogger("app.services.embedding")

class EmbeddingService:
    """Service to generate vector embeddings using local SentenceTransformer models."""
    def __init__(self):
        self._model = None

    @property
    def model(self) -> SentenceTransformer:
        """Lazily load sentence-transformer model to avoid heavy startup memory allocation."""
        if self._model is None:
            logger.info(f"Loading SentenceTransformer embedding model: {settings.EMBEDDING_MODEL_NAME}...")
            # We enforce CPU device mapping by default unless CUDA is explicitly available.
            # This is standard for generic container environments.
            self._model = SentenceTransformer(settings.EMBEDDING_MODEL_NAME)
            logger.info("Embedding model loaded successfully.")
        return self._model

    def embed_query(self, text: str) -> List[float]:
        """Generates a dense vector embedding for a query string."""
        return self.model.encode(text, normalize_embeddings=True).tolist()

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        """Generates dense vector embeddings for a list of document strings."""
        if not texts:
            return []
        return self.model.encode(texts, normalize_embeddings=True, show_progress_bar=False).tolist()

# Singleton helper
embedding_service = EmbeddingService()
