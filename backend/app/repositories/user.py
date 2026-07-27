from typing import Optional
from sqlalchemy.orm import Session
from app.repositories.base import BaseRepository
from app.models.models import User

class UserRepository(BaseRepository[User]):
    def get_by_email(self, db: Session, email: str) -> Optional[User]:
        """Looks up a user by their email address (case-insensitive)."""
        return db.query(User).filter(User.email == email.lower().strip()).first()

user_repository = UserRepository(User)
