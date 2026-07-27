from typing import List, Optional, Any
from sqlalchemy.orm import Session
from app.repositories.base import BaseRepository
from app.models.models import ChatSession, ChatMessage

class ChatSessionRepository(BaseRepository[ChatSession]):
    def get_user_sessions(
        self, db: Session, user_id: Any, skip: int = 0, limit: int = 100
    ) -> List[ChatSession]:
        """Retrieves conversation sessions for a specific user."""
        return db.query(ChatSession).filter(
            ChatSession.user_id == user_id
        ).order_by(ChatSession.updated_at.desc()).offset(skip).limit(limit).all()

    def search_sessions_by_title(
        self, db: Session, user_id: Any, query_str: str
    ) -> List[ChatSession]:
        """Filters user conversation sessions based on matching title query."""
        return db.query(ChatSession).filter(
            ChatSession.user_id == user_id,
            ChatSession.title.ilike(f"%{query_str}%")
        ).order_by(ChatSession.updated_at.desc()).all()


class ChatMessageRepository(BaseRepository[ChatMessage]):
    def get_session_messages(self, db: Session, session_id: Any) -> List[ChatMessage]:
        """Retrieves all chat messages in a session in chronological order."""
        return db.query(ChatMessage).filter(
            ChatMessage.session_id == session_id
        ).order_by(ChatMessage.created_at.asc()).all()

    def search_messages(
        self, db: Session, user_id: Any, query_str: str
    ) -> List[ChatMessage]:
        """Searches for keyword matches inside historical user/AI messages."""
        return db.query(ChatMessage).join(
            ChatSession, ChatSession.id == ChatMessage.session_id
        ).filter(
            ChatSession.user_id == user_id,
            ChatMessage.content.ilike(f"%{query_str}%")
        ).order_by(ChatMessage.created_at.desc()).all()


chat_session_repository = ChatSessionRepository(ChatSession)
chat_message_repository = ChatMessageRepository(ChatMessage)
