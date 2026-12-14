import logging
from typing import List, Dict, Any, Optional
import chromadb
from app.core.config import settings
from app.vector_store.base import BaseVectorStore
from app.core.exceptions import VectorStoreException

logger = logging.getLogger("app.vector_store.chroma")


def get_or_create_collection(client, name: str):
    """get_or_create_collection that tolerates a concurrent creator.

    Several worker processes start at once. On an empty ChromaDB they can all
    find the collection missing and try to create it; every one but the first
    then fails with "already exists". In that case, open the existing one.
    """
    try:
        return client.get_or_create_collection(name=name, metadata={"hnsw:space": "cosine"})
    except Exception as e:
        if "already exists" not in str(e) and "UniqueConstraint" not in str(e):
            raise
        logger.info(f"Collection '{name}' was created concurrently; opening it")
        return client.get_collection(name=name)

class ChromaVectorStore(BaseVectorStore):
    """Implementation of BaseVectorStore utilizing ChromaDB HttpClient."""
    def __init__(self):
        # Connect lazily: connecting at import time would crash the API and the
        # Celery worker on startup whenever ChromaDB isn't reachable yet.
        self._client = None
        self._collection = None

    def _connect(self) -> None:
        try:
            logger.info(f"Connecting to ChromaDB at {settings.CHROMA_HOST}:{settings.CHROMA_PORT}...")
            client = chromadb.HttpClient(
                host=settings.CHROMA_HOST,
                port=settings.CHROMA_PORT
            )
            # Create or open the collection (cosine similarity)
            self._collection = get_or_create_collection(client, settings.CHROMA_COLLECTION_NAME)
            self._client = client
            logger.info("ChromaDB connection established successfully.")
        except Exception as e:
            logger.error(f"Failed to connect to ChromaDB: {str(e)}")
            raise VectorStoreException(f"ChromaDB connection failed: {str(e)}")

    @property
    def client(self):
        if self._client is None:
            self._connect()
        return self._client

    @property
    def collection(self):
        if self._collection is None:
            self._connect()
        return self._collection

    def add_embeddings(
        self, 
        ids: List[str], 
        embeddings: List[List[float]], 
        metadatas: List[Dict[str, Any]], 
        documents: List[str]
    ) -> None:
        try:
            # Add records to chroma collection
            self.collection.add(
                ids=ids,
                embeddings=embeddings,
                metadatas=metadatas,
                documents=documents
            )
        except Exception as e:
            logger.error(f"Error adding vectors to ChromaDB: {str(e)}")
            raise VectorStoreException(f"Error adding vectors: {str(e)}")

    def similarity_search(
        self, 
        query_embedding: List[float], 
        k: int = 5, 
        filter_dict: Optional[Dict[str, Any]] = None
    ) -> List[Dict[str, Any]]:
        try:
            results = self.collection.query(
                query_embeddings=[query_embedding],
                n_results=k,
                where=filter_dict
            )
            
            formatted = []
            if not results or not results["ids"] or len(results["ids"][0]) == 0:
                return formatted

            ids = results["ids"][0]
            # Convert distances (cosine distance = 1 - cosine_similarity) to a positive similarity score
            distances = results["distances"][0] if results.get("distances") else [0.0] * len(ids)
            documents = results["documents"][0] if results.get("documents") else [""] * len(ids)
            metadatas = results["metadatas"][0] if results.get("metadatas") else [{}] * len(ids)

            for idx in range(len(ids)):
                # cosine similarity score ranges from 0 to 1 (since vectors are unit length)
                score = 1.0 - distances[idx]
                formatted.append({
                    "id": ids[idx],
                    "score": round(score, 4),
                    "document": documents[idx],
                    "metadata": metadatas[idx]
                })

            return formatted
        except Exception as e:
            logger.error(f"Error executing similarity search in ChromaDB: {str(e)}")
            raise VectorStoreException(f"Query search failed: {str(e)}")

    def delete_embeddings(self, ids: List[str]) -> None:
        try:
            self.collection.delete(ids=ids)
        except Exception as e:
            logger.error(f"Error deleting vectors from ChromaDB: {str(e)}")
            raise VectorStoreException(f"Delete failed: {str(e)}")

    def delete_by_document(self, document_id: str) -> None:
        try:
            # Query chroma using where filters
            self.collection.delete(where={"document_id": document_id})
        except Exception as e:
            logger.error(f"Error deleting vectors for document {document_id}: {str(e)}")
            raise VectorStoreException(f"Delete by document failed: {str(e)}")

    def reset(self) -> None:
        try:
            self.client.reset()
            # Recreate the collection after reset
            self._collection = get_or_create_collection(self.client, settings.CHROMA_COLLECTION_NAME)
        except Exception as e:
            logger.error(f"Failed to reset ChromaDB client: {str(e)}")
            raise VectorStoreException(f"Reset failed: {str(e)}")


# Singleton instance mapping
vector_store = ChromaVectorStore()
