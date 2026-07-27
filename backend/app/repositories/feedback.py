from typing import Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.repositories.base import BaseRepository
from app.models.models import Feedback

class FeedbackRepository(BaseRepository[Feedback]):
    def get_by_message_id(self, db: Session, message_id: Any) -> Optional[Feedback]:
        """Gets feedback rating linked to a specific ChatMessage."""
        return db.query(Feedback).filter(Feedback.message_id == message_id).first()

    def get_feedback_metrics(self, db: Session) -> Dict[str, Any]:
        """Aggregates positive/negative feedback metrics for dashboard analytics."""
        results = db.query(
            Feedback.rating, 
            func.count(Feedback.id).label("count")
        ).group_by(Feedback.rating).all()
        
        metrics = {"positive": 0, "negative": 0, "total": 0}
        for rating, count in results:
            if rating > 0:
                metrics["positive"] = count
            else:
                metrics["negative"] = count
            metrics["total"] += count
            
        return metrics

feedback_repository = FeedbackRepository(Feedback)
