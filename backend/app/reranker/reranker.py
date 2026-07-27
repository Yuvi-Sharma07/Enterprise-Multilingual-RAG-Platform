import logging
from typing import List, Dict, Any
from sentence_transformers import CrossEncoder
from app.core.config import settings

logger = logging.getLogger("app.reranker")

class CrossEncoderReranker:
    """Reranks retrieved document chunks using a Cross-Encoder model to improve retrieval quality."""
    
    def __init__(self):
        self._model = None

    @property
    def model(self) -> CrossEncoder:
        """Lazily loads cross-encoder reranking model."""
        if self._model is None:
            logger.info(f"Loading CrossEncoder reranking model: {settings.RERANK_MODEL_NAME}...")
            try:
                # Lazy loading models reduces server initialization overhead.
                # Default is cross-encoder/ms-marco-MiniLM-L-6-v2 or BAAI/bge-reranker-large
                self._model = CrossEncoder(settings.RERANK_MODEL_NAME)
                logger.info("Reranker model loaded successfully.")
            except Exception as e:
                logger.error(f"Failed to load CrossEncoder model {settings.RERANK_MODEL_NAME}: {str(e)}")
                # If loading fails, model remains None, triggering the fallback list sorting.
        return self._model

    def rerank(
        self, 
        query: str, 
        chunks: List[Dict[str, Any]], 
        top_n: int = 5
    ) -> List[Dict[str, Any]]:
        """Re-orders candidate chunks based on semantic alignment scores against query."""
        if not chunks:
            return []
            
        model = self.model
        if model is None:
            logger.warning("Reranking model is unavailable. Falling back to default retriever ordering.")
            return chunks[:top_n]

        try:
            logger.info(f"Reranking {len(chunks)} candidate chunks for query...")
            # Create (query, text) pairs
            pairs = [[query, chunk["document"]] for chunk in chunks]
            
            # Predict scores (higher values mean higher relevance)
            scores = model.predict(pairs, show_progress_bar=False).tolist()
            
            # Append scores to chunks
            for idx, score in enumerate(scores):
                chunks[idx]["rerank_score"] = float(score)

            # Sort candidate list by score descending
            chunks.sort(key=lambda x: x["rerank_score"], reverse=True)
            
            logger.info("Reranking completed successfully.")
            return chunks[:top_n]
            
        except Exception as e:
            logger.error(f"Error occurred during CrossEncoder reranking: {str(e)}. Falling back.")
            return chunks[:top_n]

# Singleton helper
reranker = CrossEncoderReranker()
