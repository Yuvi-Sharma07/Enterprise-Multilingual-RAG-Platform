from typing import List, Optional, Any, Dict
from sqlalchemy.orm import Session
from app.repositories.base import BaseRepository
from app.models.models import Document, DocumentVersion, DocumentChunk

class DocumentRepository(BaseRepository[Document]):
    def get_by_hash(self, db: Session, user_id: Any, file_hash: str) -> Optional[Document]:
        """Checks if a document with the exact content hash already exists for this user."""
        return db.query(Document).filter(
            Document.user_id == user_id,
            Document.file_hash == file_hash
        ).first()

    def get_user_documents(
        self, db: Session, user_id: Any, skip: int = 0, limit: int = 100
    ) -> List[Document]:
        """Retrieves all documents belonging to a specific user (paginated)."""
        return db.query(Document).filter(Document.user_id == user_id).offset(skip).limit(limit).all()

    def get_all_documents_admin(
        self, db: Session, skip: int = 0, limit: int = 100
    ) -> List[Document]:
        """Retrieves all documents across all users (admin-only pagination)."""
        return db.query(Document).offset(skip).limit(limit).all()


class DocumentVersionRepository(BaseRepository[DocumentVersion]):
    def get_by_version(self, db: Session, document_id: Any, version_number: int) -> Optional[DocumentVersion]:
        """Gets a specific version of a document."""
        return db.query(DocumentVersion).filter(
            DocumentVersion.document_id == document_id,
            DocumentVersion.version_number == version_number
        ).first()

    def get_latest_version(self, db: Session, document_id: Any) -> Optional[DocumentVersion]:
        """Gets the most recent version record of a document."""
        return db.query(DocumentVersion).filter(
            DocumentVersion.document_id == document_id
        ).order_by(DocumentVersion.version_number.desc()).first()


class DocumentChunkRepository(BaseRepository[DocumentChunk]):
    def get_chunks_by_version(self, db: Session, version_id: Any) -> List[DocumentChunk]:
        """Retrieves all chunks matching a document version ID ordered by chunk index."""
        return db.query(DocumentChunk).filter(
            DocumentChunk.version_id == version_id
        ).order_by(DocumentChunk.chunk_index.asc()).all()

    def delete_chunks_by_document(self, db: Session, document_id: Any) -> None:
        """Deletes all chunks associated with a document (usually done on document delete)."""
        db.query(DocumentChunk).filter(DocumentChunk.document_id == document_id).delete()
        db.commit()


document_repository = DocumentRepository(Document)
document_version_repository = DocumentVersionRepository(DocumentVersion)
document_chunk_repository = DocumentChunkRepository(DocumentChunk)
