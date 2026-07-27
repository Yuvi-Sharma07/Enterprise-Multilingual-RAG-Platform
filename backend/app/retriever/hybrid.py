import logging
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from rank_bm25 import BM25Okapi
from app.services.embedding import embedding_service
from app.vector_store.chroma import vector_store
from app.repositories.document import document_chunk_repository
from app.models.models import DocumentChunk

logger = logging.getLogger("app.retriever.hybrid")

class HybridRetriever:
    """Combines Dense Vector similarity search with Sparse BM25 search using Reciprocal Rank Fusion."""
    
    def __init__(self):
        pass

    def retrieve(
        self, 
        db: Session, 
        user_id: Any, 
        query: str, 
        k: int = 5, 
        w_dense: float = 0.7, 
        filter_doc_ids: Optional[List[Any]] = None
    ) -> List[Dict[str, Any]]:
        """Performs hybrid search combining BM25 keyword matching and dense vector retrieval."""
        logger.info(f"Initiating hybrid search for query: '{query}' (k={k}, w_dense={w_dense})")
        
        # 1. Prepare query embedding
        query_embedding = embedding_service.embed_query(query)
        
        # Setup vector store metadata filter
        vector_filter: Dict[str, Any] = {"user_id": str(user_id)}
        if filter_doc_ids:
            if len(filter_doc_ids) == 1:
                vector_filter["document_id"] = str(filter_doc_ids[0])
            else:
                # Chroma doesn't natively support easy complex OR filters in simple query format directly, 
                # so we can filter post-retrieval or rely on PostgreSQL to pull relevant chunks.
                pass

        # 2. Run Dense Vector Search
        # Retrieve twice the target size to allow meaningful fusion
        dense_results = vector_store.similarity_search(
            query_embedding=query_embedding, 
            k=k * 3, 
            filter_dict=vector_filter
        )
        
        # Apply document filters if necessary (safety check)
        if filter_doc_ids:
            str_doc_ids = [str(did) for did in filter_doc_ids]
            dense_results = [
                dr for dr in dense_results 
                if str(dr["metadata"].get("document_id")) in str_doc_ids
            ]

        # 3. Run Sparse BM25 Search
        # Fetch candidate chunks from SQL DB to build local BM25 index
        # To maintain high performance, we restrict our BM25 search space to chunks belonging to the user's active documents.
        query_stmt = db.query(DocumentChunk).filter(DocumentChunk.document_id.in_(
            db.query(DocumentChunk.document_id).filter(
                DocumentChunk.vector_chunk_id.in_([dr["id"] for dr in dense_results])
            )
        ) if not filter_doc_ids else DocumentChunk.document_id.in_(filter_doc_ids))
        
        # If no dense results and no explicit document filter, fetch all user chunks (fallback)
        if not dense_results and not filter_doc_ids:
            # Get documents belonging to user
            from app.models.models import Document
            user_doc_ids = [d.id for d in db.query(Document.id).filter(Document.user_id == user_id).all()]
            if user_doc_ids:
                query_stmt = db.query(DocumentChunk).filter(DocumentChunk.document_id.in_(user_doc_ids))
            else:
                return []
                
        candidate_chunks = query_stmt.all()
        
        sparse_results = []
        if candidate_chunks:
            # Tokenize chunks
            tokenized_corpus = [c.content.lower().split() for c in candidate_chunks]
            bm25 = BM25Okapi(tokenized_corpus)
            
            # Score corpus
            tokenized_query = query.lower().split()
            scores = bm25.get_scores(tokenized_query)
            
            # Map chunk objects to scores
            chunk_scores = []
            for idx, score in enumerate(scores):
                if score > 0.0:  # Only count positive keyword matches
                    chunk_scores.append((candidate_chunks[idx], score))
                    
            # Sort and take top matches
            chunk_scores.sort(key=lambda x: x[1], reverse=True)
            sparse_results = chunk_scores[:k * 3]

        # 4. Perform Reciprocal Rank Fusion (RRF)
        # RRF Score = Sum_m (1 / (60 + rank_m))
        rrf_scores: Dict[str, Dict[str, Any]] = {}
        
        # Helper to map SQL Chunk entities from ID
        chunk_mapping: Dict[str, Any] = {
            c.vector_chunk_id: c for c in candidate_chunks
        }
        
        # Process Dense ranks
        for rank, dr in enumerate(dense_results):
            vid = dr["id"]
            if vid not in rrf_scores:
                rrf_scores[vid] = {
                    "dense_rank": rank + 1,
                    "sparse_rank": None,
                    "vector_score": dr["score"],
                    "document": dr["document"],
                    "metadata": dr["metadata"]
                }
            else:
                rrf_scores[vid]["dense_rank"] = rank + 1

        # Process Sparse ranks
        for rank, (chunk, score) in enumerate(sparse_results):
            vid = chunk.vector_chunk_id
            if vid not in rrf_scores:
                rrf_scores[vid] = {
                    "dense_rank": None,
                    "sparse_rank": rank + 1,
                    "vector_score": 0.0,
                    "document": chunk.content,
                    "metadata": {
                        "document_id": str(chunk.document_id),
                        "version_id": str(chunk.version_id),
                        "page": chunk.metadata_json.get("page", 1),
                        "language": chunk.language
                    }
                }
            else:
                rrf_scores[vid]["sparse_rank"] = rank + 1

        # Calculate final RRF fusion score
        constant_k = 60
        final_list = []
        
        for vid, item in rrf_scores.items():
            dense_rank = item["dense_rank"]
            sparse_rank = item["sparse_rank"]
            
            dense_rrf = 1.0 / (constant_k + dense_rank) if dense_rank else 0.0
            sparse_rrf = 1.0 / (constant_k + sparse_rank) if sparse_rank else 0.0
            
            # Weighted fusion
            item["rrf_score"] = (w_dense * dense_rrf) + ((1.0 - w_dense) * sparse_rrf)
            item["id"] = vid
            final_list.append(item)

        # Sort by final RRF score in descending order
        final_list.sort(key=lambda x: x["rrf_score"], reverse=True)
        
        # Take the top-k results
        top_k_results = final_list[:k]
        logger.info(f"Hybrid retrieval finished. Selected top {len(top_k_results)} candidate chunks.")
        
        return top_k_results

# Singleton helper
hybrid_retriever = HybridRetriever()
