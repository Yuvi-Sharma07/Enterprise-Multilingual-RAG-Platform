import uuid
import logging
from celery import Celery
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.database import SessionLocal
from app.services.document_processing import document_processing_service
from app.services.embedding import embedding_service
from app.vector_store.chroma import vector_store
from app.repositories.document import document_repository, document_version_repository
from app.models.models import DocumentChunk

logger = logging.getLogger("app.workers.tasks")

# Initialize Celery Application
celery_app = Celery(
    "rag_tasks", 
    broker=settings.REDIS_URL, 
    backend=settings.REDIS_URL
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=600  # 10 minute timeout per document
)

@celery_app.task(name="process_document")
def process_document_task(document_id: str, version_id: str, file_path: str, file_type: str) -> bool:
    """Background task to extract text, chunk content, generate vectors, and index inside ChromaDB."""
    logger.info(f"Starting background processing for document: {document_id}, version: {version_id}")
    
    # Establish separate DB session for worker execution
    db: Session = SessionLocal()
    
    document = document_repository.get(db, id=uuid.UUID(document_id))
    version = document_version_repository.get(db, id=uuid.UUID(version_id))
    
    if not document or not version:
        logger.error(f"Failed to find document {document_id} or version {version_id} in database.")
        db.close()
        return False
        
    try:
        # 1. Update Document status to processing
        document.status = "processing"
        document.error_message = None
        db.commit()

        # 2. Extract text with Tesseract OCR fallback
        pages_data = document_processing_service.extract_text(file_path, file_type)
        
        # 3. Create document chunks
        raw_chunks = document_processing_service.chunk_text(pages_data)
        
        if not raw_chunks:
            raise ValueError("Document contains no readable text content.")
            
        logger.info(f"Successfully generated {len(raw_chunks)} chunks for document.")
        
        # 4. Generate embeddings
        chunk_contents = [c["content"] for c in raw_chunks]
        embeddings = embedding_service.embed_documents(chunk_contents)
        
        # 5. Insert Chunks into SQL database & Vector Database
        chroma_ids = []
        chroma_metadatas = []
        chroma_docs = []
        
        for idx, rc in enumerate(raw_chunks):
            vector_chunk_id = f"chunk_{version_id}_{idx}"
            
            # Map SQL document chunk
            chunk_data = {
                "document_id": document.id,
                "version_id": version.id,
                "chunk_index": rc["chunk_index"],
                "content": rc["content"],
                "token_count": rc["token_count"],
                "language": rc["language"],
                "metadata_json": rc["metadata"],
                "vector_chunk_id": vector_chunk_id
            }
            
            db_chunk = DocumentChunk(**chunk_data)
            db.add(db_chunk)
            
            # Prepare Chroma vector upload data
            chroma_ids.append(vector_chunk_id)
            chroma_docs.append(rc["content"])
            
            # Keep important properties in vector metadata for filtered vector searches
            meta = {
                "document_id": str(document.id),
                "version_id": str(version.id),
                "user_id": str(document.user_id),
                "page": rc["metadata"]["page"],
                "language": rc["language"],
                "file_type": file_type
            }
            chroma_metadatas.append(meta)
            
        # 6. Add embeddings batch to vector database
        logger.info(f"Uploading {len(embeddings)} vectors to ChromaDB...")
        vector_store.add_embeddings(
            ids=chroma_ids,
            embeddings=embeddings,
            metadatas=chroma_metadatas,
            documents=chroma_docs
        )
        
        # 7. Retire chunks of older versions so retrieval only sees the latest content
        stale_chunks = db.query(DocumentChunk).filter(
            DocumentChunk.document_id == document.id,
            DocumentChunk.version_id != version.id
        ).all()
        stale_vector_ids = [c.vector_chunk_id for c in stale_chunks]
        for c in stale_chunks:
            db.delete(c)

        # 8. Finalize database transaction
        version.chunk_count = len(raw_chunks)
        document.status = "completed"
        db.commit()

        if stale_vector_ids:
            try:
                vector_store.delete_embeddings(stale_vector_ids)
                logger.info(f"Removed {len(stale_vector_ids)} vectors from previous versions of {document_id}")
            except Exception as e:
                logger.error(f"Failed to remove stale vectors for document {document_id}: {str(e)}")

        logger.info(f"Successfully indexed document {document_id}")
        return True
        
    except Exception as e:
        db.rollback()
        logger.exception(f"Fatal error processing document {document_id}: {str(e)}")
        document.status = "failed"
        document.error_message = str(e)
        db.commit()
        return False
    finally:
        db.close()
