import logging
import json
import time
from typing import Dict, Any, List, Optional
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.database import SessionLocal
from app.services.llm import llm_service
from app.models.models import ChatMessage, AnalyticsEvent

logger = logging.getLogger("app.evaluation")

class RAGEvaluatorService:
    """Evaluates RAG pipeline outputs using LLM-as-a-judge prompts matching RAGAS metrics."""
    
    def evaluate_response(
        self,
        query: str,
        answer: str,
        retrieved_contexts: List[str],
        provider: Optional[str] = None,
        model: Optional[str] = None
    ) -> Dict[str, float]:
        """Calculates Faithfulness, Relevancy, Precision, and Recall scores for a conversation step."""
        provider = provider or settings.DEFAULT_LLM_PROVIDER
        model = model or settings.DEFAULT_LLM_MODEL
        
        context_str = "\n\n".join([f"Context [{idx+1}]: {c}" for idx, c in enumerate(retrieved_contexts)])
        
        evaluation_prompt = (
            "You are an expert AI quality assurance auditor. Evaluate the following RAG output based on 4 metrics. "
            "You must respond with a valid JSON object containing exactly these keys: "
            "'faithfulness', 'answer_relevancy', 'context_precision', and 'context_recall'. "
            "Each metric must be scored between 0.0 (worst) and 1.0 (best). Do not include any markdown quotes or code styling.\n\n"
            "Metrics definitions:\n"
            "1. faithfulness: Are all claims made in the answer directly and explicitly supported by the context?\n"
            "2. answer_relevancy: Does the generated answer directly address the user query without adding fluff?\n"
            "3. context_precision: Are the most relevant contexts placed at the top (Context [1], Context [2])?\n"
            "4. context_recall: Does the retrieved context contain all information necessary to answer the user query?\n\n"
            f"User Query: {query}\n\n"
            f"AI Generated Answer: {answer}\n\n"
            f"Retrieved Context:\n{context_str}\n\n"
            "JSON Response Format: "
            '{"faithfulness": 0.8, "answer_relevancy": 0.9, "context_precision": 0.75, "context_recall": 1.0}'
        )

        try:
            # Invoke LLM Judge
            judge_res = llm_service.generate(
                prompt=evaluation_prompt,
                system_prompt="You are a strict QA auditor. Return ONLY a raw JSON dictionary without formatting.",
                provider=provider,
                model=model
            )
            
            # Parse metrics JSON
            text = judge_res["text"].strip().replace("```json", "").replace("```", "")
            metrics = json.loads(text)
            
            # Standardize output
            return {
                "faithfulness": float(metrics.get("faithfulness", 0.0)),
                "answer_relevancy": float(metrics.get("answer_relevancy", 0.0)),
                "context_precision": float(metrics.get("context_precision", 0.0)),
                "context_recall": float(metrics.get("context_recall", 0.0))
            }
        except Exception as e:
            logger.error(f"Error executing LLM-as-a-judge evaluation: {str(e)}")
            # Return baseline fallbacks on crash
            return {
                "faithfulness": 0.0,
                "answer_relevancy": 0.0,
                "context_precision": 0.0,
                "context_recall": 0.0
            }

    def evaluate_and_log_message(self, db: Session, message_id: Any) -> Optional[Dict[str, float]]:
        """Trigger evaluation for a specific ChatMessage and persist the results in Analytics logs."""
        msg = db.query(ChatMessage).filter(ChatMessage.id == message_id).first()
        if not msg or msg.sender != "ai" or not msg.retrieved_chunks:
            return None

        # Fetch original user question from same session
        user_msg = db.query(ChatMessage).filter(
            ChatMessage.session_id == msg.session_id,
            ChatMessage.sender == "user",
            ChatMessage.created_at < msg.created_at
        ).order_by(ChatMessage.created_at.desc()).first()

        if not user_msg:
            return None

        query_text = user_msg.content
        answer_text = msg.content
        contexts = [c["text"] for c in msg.retrieved_chunks]

        # Evaluate
        logger.info(f"Running LLM evaluation audit for message: {message_id}...")
        scores = self.evaluate_response(query_text, answer_text, contexts)

        # Log to AnalyticsEvents table
        analytics_data = {
            "user_id": db.query(ChatMessage.session.has(user_id=ChatMessage.session.user_id)).scalar(), # lookup session owner
            "event_type": "rag_evaluation",
            "metadata_json": {
                "message_id": str(message_id),
                "scores": scores
            }
        }
        
        # Save event
        # Resolve owner ID
        from app.models.models import ChatSession
        session = db.query(ChatSession).filter(ChatSession.id == msg.session_id).first()
        if session:
            analytics_data["user_id"] = session.user_id
            
        from app.repositories.analytics import analytics_repository
        analytics_repository.create(db, obj_in_data=analytics_data)
        logger.info(f"Logged evaluation metrics for message {message_id}: {scores}")
        return scores

# Singleton helper
rag_evaluator_service = RAGEvaluatorService()
