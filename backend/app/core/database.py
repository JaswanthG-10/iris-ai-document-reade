from typing import Generator
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from app.core.config import settings

# Determine if we are using SQLite and apply appropriate connection flags
is_sqlite = settings.DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False, "timeout": 15} if is_sqlite else {}

# Create SQLAlchemy engine
engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    echo=False,
)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

# Create session factory
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

_tables_created = False


def ensure_tables_exist():
    global _tables_created
    if not _tables_created:
        try:
            from app.models.base import Base
            Base.metadata.create_all(bind=engine)
            _tables_created = True
        except Exception:
            pass


def get_db() -> Generator:
    """Dependency injection helper for database sessions.

    Yields a database session and closes it when the request completes.
    """
    ensure_tables_exist()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
