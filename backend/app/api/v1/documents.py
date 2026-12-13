import os
import uuid
import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status, Response
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.database import get_db
from app.api.deps import require_user_or_admin
from app.models.models import User, Document
from app.repositories.document import document_repository, document_version_repository
from app.schemas.schemas import DocumentOut, DocumentVersionOut
from app.services.document_processing import document_processing_service
from app.workers.tasks import process_document_task
from app.vector_store.chroma import vector_store

router = APIRouter()
logger = logging.getLogger("app.api.documents")

# Shared with the Celery worker (same volume in docker-compose)
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "/workspace/uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

@router.post("/upload", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    description: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Uploads a PDF, DOCX, or TXT file. Checks for duplicate hashes and schedules background chunking/indexing."""
    # 1. Enforce security file restrictions
    filename = file.filename
    ext = filename.split(".")[-1].lower() if "." in filename else ""
    if ext not in settings.ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type. Allowed extensions: {', '.join(settings.ALLOWED_EXTENSIONS)}"
        )

    # Read content to enforce file limits and calculate duplicate hash
    content = await file.read()
    size_mb = len(content) / (1024 * 1024)
    if size_mb > settings.MAX_FILE_SIZE_MB:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File exceeds maximum size of {settings.MAX_FILE_SIZE_MB}MB."
        )

    # 2. Duplicate Detection via file hash
    file_hash = document_processing_service.calculate_hash(content)
    existing_dup = document_repository.get_by_hash(db, user_id=current_user.id, file_hash=file_hash)
    if existing_dup:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Duplicate document detected. This exact file is already uploaded under '{existing_dup.name}'."
        )

    # Check if a document with the SAME NAME exists (triggers document versioning)
    existing_doc = db.query(Document).filter(
        Document.user_id == current_user.id,
        Document.name == filename
    ).first()

    # Save to upload directory
    file_uuid = uuid.uuid4()
    saved_filename = f"{file_uuid}.{ext}"
    saved_filepath = os.path.join(UPLOAD_DIR, saved_filename)
    
    with open(saved_filepath, "wb") as f:
        f.write(content)

    if existing_doc:
        # Document versioning: append new version to existing document record
        logger.info(f"Filename collision on '{filename}'. Creating new document version...")
        new_version_num = existing_doc.latest_version + 1
        existing_doc.latest_version = new_version_num
        existing_doc.file_hash = file_hash  # track the content of the latest version
        existing_doc.status = "processing"
        db.commit()
        db.refresh(existing_doc)
        
        version_data = {
            "document_id": existing_doc.id,
            "version_number": new_version_num,
            "file_path": saved_filepath,
            "file_size": len(content),
            "chunk_count": 0
        }
        version = document_version_repository.create(db, obj_in_data=version_data)
        document_record = existing_doc
    else:
        # Create brand new document
        doc_data = {
            "user_id": current_user.id,
            "name": filename,
            "file_type": ext,
            "file_hash": file_hash,
            "latest_version": 1,
            "status": "processing"
        }
        document_record = document_repository.create(db, obj_in_data=doc_data)
        
        version_data = {
            "document_id": document_record.id,
            "version_number": 1,
            "file_path": saved_filepath,
            "file_size": len(content),
            "chunk_count": 0
        }
        version = document_version_repository.create(db, obj_in_data=version_data)

    # 3. Trigger asynchronous background parsing
    process_document_task.delay(
        document_id=str(document_record.id),
        version_id=str(version.id),
        file_path=saved_filepath,
        file_type=ext
    )

    return document_record


@router.get("/", response_model=List[DocumentOut])
def list_documents(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Retrieves all uploaded documents belonging to the user."""
    return document_repository.get_user_documents(db, user_id=current_user.id, skip=skip, limit=limit)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    document_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Deletes document metadata, database chunk relations, file path, and vectors from ChromaDB."""
    doc = document_repository.get(db, id=document_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found."
        )
    if doc.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to delete this document."
        )

    # Clean local storage file paths
    for ver in doc.versions:
        try:
            if os.path.exists(ver.file_path):
                os.remove(ver.file_path)
        except Exception as e:
            logger.error(f"Failed to delete local file: {ver.file_path} | {str(e)}")

    # Clean vectors in ChromaDB
    try:
        vector_store.delete_by_document(str(doc.id))
    except Exception as e:
        logger.error(f"Error purging ChromaDB vectors for document {doc.id}: {str(e)}")

    # Cascade deletes SQL chunks, versions, and main record
    document_repository.remove(db, id=doc.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{document_id}/versions", response_model=List[DocumentVersionOut])
def get_document_versions(
    document_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Retrieves full version logs for a document."""
    doc = document_repository.get(db, id=document_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found."
        )
    if doc.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized."
        )
    return doc.versions
