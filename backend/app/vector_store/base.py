from abc import ABC, abstractmethod
from typing import List, Dict, Any, Tuple, Optional

class BaseVectorStore(ABC):
    """Abstract interface defining required behaviors for vector store providers."""
    
    @abstractmethod
    def add_embeddings(
        self, 
        ids: List[str], 
        embeddings: List[List[float]], 
        metadatas: List[Dict[str, Any]], 
        documents: List[str]
    ) -> None:
        """Stores chunk texts, embeddings, and metadata attributes inside the vector database."""
        pass

    @abstractmethod
    def similarity_search(
        self, 
        query_embedding: List[float], 
        k: int = 5, 
        filter_dict: Optional[Dict[str, Any]] = None
    ) -> List[Dict[str, Any]]:
        """Queries the vector database for nearest neighbors of the query embedding.
        
        Returns a list of dictionaries with structure:
        {
            "id": str,
            "score": float,
            "document": str,
            "metadata": dict
        }
        """
        pass

    @abstractmethod
    def delete_embeddings(self, ids: List[str]) -> None:
        """Deletes specific vectors by their ID lists."""
        pass

    @abstractmethod
    def delete_by_document(self, document_id: str) -> None:
        """Deletes all vectors associated with a specific document ID."""
        pass

    @abstractmethod
    def reset(self) -> None:
        """Clears all vectors in the collection (mostly for integration testing)."""
        pass
