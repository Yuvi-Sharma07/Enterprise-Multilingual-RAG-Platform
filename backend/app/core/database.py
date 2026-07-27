from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from app.core.config import settings

# Create engine with pool connection tuning for enterprise traffic
engine = create_engine(
    settings.DATABASE_URL,
    pool_size=20,
    max_overflow=10,
    pool_timeout=30,
    pool_pre_ping=True,  # Automatically tests connection validity on checkout
)

# Thread-local sessionmaker
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

# Declarative base class using modern SQLAlchemy 2.0 syntax
class Base(DeclarativeBase):
    pass

# Dependency to inject DB session into FastAPI request handlers
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
