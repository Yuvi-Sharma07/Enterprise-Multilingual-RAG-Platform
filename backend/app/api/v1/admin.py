import uuid
import logging
from typing import List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.api.deps import require_admin
from app.models.models import User, Document, AnalyticsEvent
from app.repositories.user import user_repository
from app.repositories.document import document_repository
from app.schemas.schemas import UserOut, DocumentOut

router = APIRouter()
logger = logging.getLogger("app.api.admin")

@router.get("/users", response_model=List[UserOut])
def admin_list_users(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin)
):
    """Admin-only endpoint: Lists all users registered in the system."""
    logger.info(f"Admin {admin_user.email} listing all registered users...")
    return user_repository.get_multi(db, skip=skip, limit=limit)


@router.put("/users/{user_id}/role", response_model=UserOut)
def admin_update_user_role(
    user_id: uuid.UUID,
    role: str,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin)
):
    """Admin-only endpoint: Modifies a user's permission role ('admin' or 'user')."""
    if role not in ["admin", "user"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail="Invalid role. Must be 'admin' or 'user'."
        )
        
    user = user_repository.get(db, id=user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    logger.info(f"Admin {admin_user.email} updating role for user {user.email} to {role}...")
    user.role = role
    db.commit()
    db.refresh(user)
    return user


@router.get("/documents", response_model=List[DocumentOut])
def admin_list_all_documents(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin)
):
    """Admin-only endpoint: Lists all uploaded documents globally."""
    logger.info(f"Admin {admin_user.email} listing all global documents...")
    return document_repository.get_all_documents_admin(db, skip=skip, limit=limit)


@router.get("/audit-logs", response_model=List[Dict[str, Any]])
def admin_get_audit_logs(
    limit: int = 100,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin)
):
    """Admin-only endpoint: Retrieves historical system audit telemetry events."""
    logger.info(f"Admin {admin_user.email} querying system audit logs...")
    
    events = db.query(AnalyticsEvent).order_by(
        AnalyticsEvent.timestamp.desc()
    ).limit(limit).all()
    
    audit_data = []
    for ev in events:
        audit_data.append({
            "id": str(ev.id),
            "user_id": str(ev.user_id) if ev.user_id else "anonymous",
            "event_type": ev.event_type,
            "latency_ms": ev.latency_ms,
            "token_count": ev.token_count,
            "metadata": ev.metadata_json,
            "timestamp": ev.timestamp.isoformat()
        })
        
    return audit_data
