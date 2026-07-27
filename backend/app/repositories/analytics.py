from typing import List, Dict, Any, Optional
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.repositories.base import BaseRepository
from app.models.models import AnalyticsEvent, SemanticCache, User, Document, ChatMessage

class AnalyticsRepository(BaseRepository[AnalyticsEvent]):
    def get_summary_metrics(self, db: Session) -> Dict[str, Any]:
        """Calculates system-wide usage indicators for dashboard panels."""
        total_users = db.query(func.count(User.id)).scalar() or 0
        total_documents = db.query(func.count(Document.id)).scalar() or 0
        
        # Calculate queries count
        total_queries = db.query(func.count(ChatMessage.id)).filter(
            ChatMessage.sender == "user"
        ).scalar() or 0
        
        # Calculate daily active users (DAU) - active in last 24h
        cutoff_24h = datetime.utcnow() - timedelta(hours=24)
        dau = db.query(func.count(func.distinct(AnalyticsEvent.user_id))).filter(
            AnalyticsEvent.timestamp >= cutoff_24h,
            AnalyticsEvent.user_id.isnot(None)
        ).scalar() or 0

        # Calculate average response latency and total token consumption
        chat_stats = db.query(
            func.avg(ChatMessage.response_time_ms).label("avg_latency"),
            func.sum(ChatMessage.tokens_used).label("total_tokens")
        ).filter(ChatMessage.sender == "ai").first()

        avg_latency = float(chat_stats.avg_latency) if chat_stats and chat_stats.avg_latency else 0.0
        total_tokens = int(chat_stats.total_tokens) if chat_stats and chat_stats.total_tokens else 0

        return {
            "total_users": total_users,
            "total_documents": total_documents,
            "total_queries": total_queries,
            "daily_active_users": dau,
            "avg_latency_ms": round(avg_latency, 2),
            "total_tokens_consumed": total_tokens
        }

    def get_daily_activity(self, db: Session, days: int = 7) -> List[Dict[str, Any]]:
        """Retrieves user active actions over a series of days."""
        cutoff_date = datetime.utcnow() - timedelta(days=days)
        results = db.query(
            func.date_trunc('day', AnalyticsEvent.timestamp).label("day"),
            func.count(AnalyticsEvent.id).label("count")
        ).filter(
            AnalyticsEvent.timestamp >= cutoff_date
        ).group_by(
            func.date_trunc('day', AnalyticsEvent.timestamp)
        ).order_by("day").all()

        return [{"day": r.day.strftime("%Y-%m-%d"), "events": r.count} for r in results]


class SemanticCacheRepository(BaseRepository[SemanticCache]):
    def get_valid_cache(self, db: Session, query_hash: str) -> Optional[SemanticCache]:
        """Checks for a valid, non-expired cache matching the query hash."""
        now = datetime.utcnow()
        return db.query(SemanticCache).filter(
            SemanticCache.query_hash == query_hash,
            SemanticCache.expires_at > now
        ).first()

    def remove_expired_entries(self, db: Session) -> int:
        """Deletes cache rows past their expiration date."""
        now = datetime.utcnow()
        deleted = db.query(SemanticCache).filter(SemanticCache.expires_at <= now).delete()
        db.commit()
        return deleted


analytics_repository = AnalyticsRepository(AnalyticsEvent)
semantic_cache_repository = SemanticCacheRepository(SemanticCache)
