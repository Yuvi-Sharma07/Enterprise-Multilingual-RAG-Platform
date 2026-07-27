import logging
from typing import Dict, Any, List
from fastapi import APIRouter, Depends, status, HTTPException
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.api.deps import require_user_or_admin, require_admin
from app.models.models import User
from app.repositories.analytics import analytics_repository
from app.repositories.feedback import feedback_repository
from app.evaluation.evaluator import rag_evaluator_service

router = APIRouter()
logger = logging.getLogger("app.api.analytics")

@router.get("/dashboard", response_model=Dict[str, Any])
def get_dashboard_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Retrieves system-wide performance and engagement indicators for user dashboards."""
    logger.info(f"Analytics requested by user {current_user.email}")
    
    # 1. Fetch relational summaries (users, doc counts, queries, DAU, token totals)
    metrics = analytics_repository.get_summary_metrics(db)
    
    # 2. Fetch daily activity logs (last 7 days)
    chart_points = analytics_repository.get_daily_activity(db, days=7)
    metrics["activity_chart"] = chart_points
    
    # 3. Retrieve feedback aggregations (positive/negative thumb ratios)
    fb_metrics = feedback_repository.get_feedback_metrics(db)
    metrics["feedback_summary"] = fb_metrics
    
    return metrics


@router.post("/messages/{message_id}/evaluate", status_code=status.HTTP_200_OK)
def trigger_message_evaluation(
    message_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Triggers LLM-as-a-judge quality score evaluation (faithfulness, relevancy, etc.) for a specific message."""
    scores = rag_evaluator_service.evaluate_and_log_message(db, message_id)
    if not scores:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Evaluation failed. Ensure the message exists, is sent by AI, and contains retrieved source contexts."
        )
    return {"message_id": message_id, "scores": scores}
