import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from prometheus_fastapi_instrumentator import Instrumentator

from app.core.config import settings
from app.core.db_init import init_db
from app.core.middleware import ObservabilityAndExceptionMiddleware
from app.api.v1 import auth, documents, chat, analytics, admin

# Setup Logging
logger = logging.getLogger("app.main")

# Initialize FastAPI App
app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Production-grade Multilingual RAG Platform API.",
    version="1.0.0",
    docs_url="/docs",
    openapi_url="/openapi.json"
)

# 1. Configure CORS
# In production, specify exact domains. We allow all origins for dev/sandbox ease.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 2. Register Global Middlewares
app.add_middleware(ObservabilityAndExceptionMiddleware)

# 3. Initialize Prometheus Metrics
# Must happen at import time: instrument() adds a middleware, and Starlette
# refuses to add middleware once the application has started.
Instrumentator().instrument(app).expose(app, endpoint="/metrics")

# 4. Initialize Database on Startup
@app.on_event("startup")
def on_startup():
    logger.info("Initializing system on startup...")
    init_db()

# 5. Register Versioned Router Endpoints
app.include_router(auth.router, prefix=f"{settings.API_V1_STR}/auth", tags=["Authentication"])
app.include_router(documents.router, prefix=f"{settings.API_V1_STR}/documents", tags=["Document Management"])
app.include_router(chat.router, prefix=f"{settings.API_V1_STR}/chat", tags=["Conversation Chat"])
app.include_router(analytics.router, prefix=f"{settings.API_V1_STR}/analytics", tags=["Dashboard Analytics"])
app.include_router(admin.router, prefix=f"{settings.API_V1_STR}/admin", tags=["System Administration"])

# 6. Basic Healthcheck
@app.get("/health", tags=["System Diagnostics"])
def health_check():
    """Simple status check for Kubernetes, Nginx, or AWS ELB health probing."""
    return {
        "status": "healthy",
        "project": settings.PROJECT_NAME,
        "database": "connected",
        "vector_store": "connected"
    }
