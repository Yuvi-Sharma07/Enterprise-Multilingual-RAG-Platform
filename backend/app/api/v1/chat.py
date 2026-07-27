import uuid
import logging
import json
import time
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Response
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.database import get_db, SessionLocal
from app.api.deps import require_user_or_admin
from app.models.models import User, ChatSession, ChatMessage, Feedback
from app.repositories.chat import chat_session_repository, chat_message_repository
from app.repositories.feedback import feedback_repository
from app.schemas.schemas import (
    ChatSessionOut, ChatSessionCreate, 
    ChatMessageOut, ChatMessageCreate, 
    FeedbackCreate, FeedbackOut
)
from app.services.rag_engine import rag_engine_service
from app.services.llm import llm_service
from app.retriever.hybrid import hybrid_retriever
from app.reranker.reranker import reranker
from app.repositories.analytics import analytics_repository

router = APIRouter()
logger = logging.getLogger("app.api.chat")

@router.post("/sessions", response_model=ChatSessionOut, status_code=status.HTTP_201_CREATED)
def create_session(
    session_in: ChatSessionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Creates a new conversational thread for a user."""
    session_data = {
        "user_id": current_user.id,
        "title": session_in.title
    }
    return chat_session_repository.create(db, obj_in_data=session_data)


@router.get("/sessions", response_model=List[ChatSessionOut])
def list_sessions(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Lists conversational threads belonging to the current user."""
    return chat_session_repository.get_user_sessions(db, user_id=current_user.id, skip=skip, limit=limit)


@router.get("/sessions/{session_id}/messages", response_model=List[ChatMessageOut])
def get_session_messages(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Retrieves full conversation logs for a session, mapping inline feedback rating."""
    session = chat_session_repository.get(db, id=session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found")
    if session.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Unauthorized")
        
    messages = chat_message_repository.get_session_messages(db, session_id=session_id)
    
    # Map feedback inline for ease of frontend consumption
    for msg in messages:
        msg.feedback_rating = msg.feedback.rating if msg.feedback else None
        
    return messages


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Deletes an entire chat session and cascaded logs."""
    session = chat_session_repository.get(db, id=session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found")
    if session.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Unauthorized")
        
    chat_session_repository.remove(db, id=session_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/sessions/{session_id}/message", response_model=ChatMessageOut)
def send_message(
    session_id: uuid.UUID,
    message_in: ChatMessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Synchronous QA messaging: translates query, retrieves, reranks, and responds."""
    session = chat_session_repository.get(db, id=session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found")
    if session.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized")

    # 1. Save User Message
    user_msg_data = {
        "session_id": session_id,
        "sender": "user",
        "content": message_in.content
    }
    chat_message_repository.create(db, obj_in_data=user_msg_data)

    # 2. Invoke RAGEngine
    result = rag_engine_service.answer_query(
        db=db,
        user_id=current_user.id,
        session_id=session_id,
        user_query=message_in.content,
        llm_provider=message_in.llm_provider,
        enable_expansion=True
    )
    
    # Retrieve the last AI message
    ai_msg = db.query(ChatMessage).filter(
        ChatMessage.session_id == session_id,
        ChatMessage.sender == "ai"
    ).order_by(ChatMessage.created_at.desc()).first()
    
    return ai_msg


@router.post("/sessions/{session_id}/message/stream")
def send_message_stream(
    session_id: uuid.UUID,
    message_in: ChatMessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """High-performance Server-Sent Events (SSE) streaming RAG response."""
    session = chat_session_repository.get(db, id=session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found")
    if session.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized")

    provider = message_in.llm_provider or settings.DEFAULT_LLM_PROVIDER
    model = settings.DEFAULT_LLM_MODEL
    
    # Create user message immediately
    user_msg = ChatMessage(
        session_id=session_id,
        sender="user",
        content=message_in.content
    )
    db.add(user_msg)
    db.commit()

    def stream_generator():
        accumulated_text = ""
        start_time = time.time()
        
        # We open a separate database session for the duration of the stream to save results
        db_stream = SessionLocal()
        try:
            # 1. Detect Lang & Translate query
            search_query, target_lang = rag_engine_service._detect_and_translate_query(
                message_in.content, provider, model
            )

            # 2. Hybrid Retrieval
            chunks = hybrid_retriever.retrieve(
                db=db_stream,
                user_id=current_user.id,
                query=search_query,
                k=7
            )

            # 3. Rerank
            reranked_chunks = reranker.rerank(search_query, chunks, top_n=3)

            # 4. Generate Prompt Context
            context_str = "\n\n".join([
                f"[Source Page {c['metadata'].get('page')}]: {c['document']}" 
                for c in reranked_chunks
            ])

            system_prompt = (
                "You are an advanced, enterprise-grade AI assistant. Your task is to answer the user's question accurately "
                "using only the provided retrieved document context.\n\n"
                "Guidelines:\n"
                "1. If the retrieved context does not contain enough information to answer the question, state that clearly. "
                "Do not make up answers.\n"
                "2. Rely strictly on the context. Do not hallucinate.\n"
                f"3. You MUST write your final response in this language: {target_lang}.\n"
                "4. Provide structured, clean, and helpful answers.\n\n"
                f"Retrieved Context:\n{context_str}"
            )

            # 5. Stream LLM text
            stream = llm_service.generate_stream(
                prompt=message_in.content,
                system_prompt=system_prompt,
                provider=provider,
                model=model
            )

            for token in stream:
                accumulated_text += token
                # Yield tokens as SSE
                yield f"data: {json.dumps({'token': token})}\n\n"

            latency_ms = int((time.time() - start_time) * 1000)
            tokens_used = llm_service._estimate_tokens(message_in.content + accumulated_text)

            # Save chunks metadata
            chunks_metadata = []
            for c in reranked_chunks:
                chunks_metadata.append({
                    "chunk_id": c["id"],
                    "document_id": c["metadata"].get("document_id"),
                    "page": c["metadata"].get("page"),
                    "text": c["document"][:200] + "..."
                })

            # 6. Save AI Response Message
            ai_msg = ChatMessage(
                session_id=session_id,
                sender="ai",
                content=accumulated_text,
                query_translation=search_query if search_query != message_in.content else None,
                retrieved_chunks=chunks_metadata,
                tokens_used=tokens_used,
                response_time_ms=latency_ms,
                llm_provider=provider,
                llm_model=model
            )
            db_stream.add(ai_msg)

            # Update session timestamp
            session_obj = db_stream.query(ChatSession).get(session_id)
            if session_obj:
                session_obj.updated_at = datetime.utcnow() # Wait, need datetime import
            
            # Log Analytics Event
            analytics_repository.create(db_stream, obj_in_data={
                "user_id": current_user.id,
                "event_type": "query",
                "latency_ms": latency_ms,
                "token_count": tokens_used,
                "metadata_json": {
                    "llm_provider": provider,
                    "llm_model": model,
                    "stream": True,
                    "chunks_retrieved": len(reranked_chunks),
                    "language": target_lang
                }
            })
            
            db_stream.commit()
            
        except Exception as err:
            logger.exception("Error during response streaming")
            yield f"data: {json.dumps({'error': str(err)})}\n\n"
        finally:
            db_stream.close()

    return StreamingResponse(stream_generator(), media_type="text/event-stream")


@router.post("/messages/{message_id}/feedback", response_model=FeedbackOut)
def submit_feedback(
    message_id: uuid.UUID,
    feedback_in: FeedbackCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user_or_admin)
):
    """Submits 👍 (+1) or 👎 (-1) feedback for an AI-generated chat message response."""
    msg = chat_message_repository.get(db, id=message_id)
    if not msg or msg.sender != "ai":
        raise HTTPException(status_code=404, detail="AI message not found")
        
    # Verify session ownership
    session = chat_session_repository.get(db, id=msg.session_id)
    if session.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized")

    # If feedback already exists, update it, otherwise create new
    existing_fb = feedback_repository.get_by_message_id(db, message_id=message_id)
    fb_data = {
        "message_id": message_id,
        "rating": feedback_in.rating,
        "comment": feedback_in.comment
    }
    
    if existing_fb:
        updated = feedback_repository.update(db, db_obj=existing_fb, obj_in_data=fb_data)
        return updated
        
    new_fb = feedback_repository.create(db, obj_in_data=fb_data)
    
    # Log feedback analytics event
    analytics_repository.create(db, obj_in_data={
        "user_id": current_user.id,
        "event_type": "feedback",
        "metadata_json": {
            "rating": feedback_in.rating,
            "message_id": str(message_id)
        }
    })
    
    return new_fb
