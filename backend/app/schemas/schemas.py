import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, EmailStr, Field

# ==========================================
# USER & AUTH SCHEMAS
# ==========================================
class UserBase(BaseModel):
    email: EmailStr
    full_name: str

class UserCreate(UserBase):
    password: str = Field(..., min_length=8, description="Password must be at least 8 characters long")

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserOut(UserBase):
    id: uuid.UUID
    role: str
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut

class TokenPayload(BaseModel):
    sub: Optional[str] = None
    role: Optional[str] = None
    exp: Optional[int] = None


# ==========================================
# DOCUMENT SCHEMAS
# ==========================================
class DocumentBase(BaseModel):
    name: str
    description: Optional[str] = None

class DocumentOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    file_type: str
    file_hash: str
    latest_version: int
    status: str
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class DocumentVersionOut(BaseModel):
    id: uuid.UUID
    document_id: uuid.UUID
    version_number: int
    file_path: str
    file_size: int
    chunk_count: int
    created_at: datetime

    class Config:
        from_attributes = True


# ==========================================
# CHAT SCHEMAS
# ==========================================
class ChatSessionCreate(BaseModel):
    title: str = Field(..., max_length=255)

class ChatSessionOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class ChatMessageCreate(BaseModel):
    content: str
    llm_provider: Optional[str] = None  # Use settings default if empty
    language: Optional[str] = "en"       # Target language: "en", "hi", "pa"

class ChatMessageOut(BaseModel):
    id: uuid.UUID
    session_id: uuid.UUID
    sender: str
    content: str
    query_translation: Optional[str] = None
    retrieved_chunks: Optional[List[Dict[str, Any]]] = None
    tokens_used: int
    response_time_ms: int
    llm_provider: Optional[str] = None
    llm_model: Optional[str] = None
    created_at: datetime
    feedback_rating: Optional[int] = None # Inline rating: +1, -1 or None

    class Config:
        from_attributes = True


# ==========================================
# FEEDBACK SCHEMAS
# ==========================================
class FeedbackCreate(BaseModel):
    rating: int = Field(..., description="Rating must be +1 (thumbs up) or -1 (thumbs down)")
    comment: Optional[str] = None

class FeedbackOut(BaseModel):
    id: uuid.UUID
    message_id: uuid.UUID
    rating: int
    comment: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


# ==========================================
# ANALYTICS & ADMIN SCHEMAS
# ==========================================
class SummaryMetricsOut(BaseModel):
    total_users: int
    total_documents: int
    total_queries: int
    daily_active_users: int
    avg_latency_ms: float
    total_tokens_consumed: int

class ActivityChartPoint(BaseModel):
    day: str
    events: int
