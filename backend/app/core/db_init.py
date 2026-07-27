import logging
from sqlalchemy.orm import Session
from app.core.database import Base, engine, SessionLocal
from app.core.security import get_password_hash
from app.models.models import User

logger = logging.getLogger("app.db_init")

def init_db() -> None:
    """Creates database tables and seeds initial administrative users."""
    logger.info("Initializing database tables...")
    try:
        # Create all tables if they do not exist
        Base.metadata.create_all(bind=engine)
        logger.info("Database tables initialized successfully.")
    except Exception as e:
        logger.error(f"Error initializing database tables: {e}")
        raise e

    # Seed Admin user
    db = SessionLocal()
    try:
        seed_admin_user(db)
    finally:
        db.close()

def seed_admin_user(db: Session) -> None:
    """Seeds a default administrator user if the table is empty."""
    admin_email = "admin@ragplatform.com"
    admin = db.query(User).filter(User.email == admin_email).first()
    
    if not admin:
        logger.info(f"Seeding default admin user: {admin_email}")
        new_admin = User(
            email=admin_email,
            hashed_password=get_password_hash("AdminSecuredPassword2026!"),
            full_name="System Administrator",
            role="admin",
            is_active=True
        )
        db.add(new_admin)
        db.commit()
        logger.info("Default admin user seeded successfully.")
    else:
        logger.info("Admin user already exists. Skipping seeding.")
