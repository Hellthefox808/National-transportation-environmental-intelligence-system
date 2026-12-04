"""Database session, lazy engine initialization, connection pooling, and health checks."""

from threading import Lock
from typing import Any, Optional

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.db.base import Base

_engine_lock = Lock()
_engine: Any = None
_session_factory: Any = None


def get_engine():
    """Lazily construct SQLAlchemy engine so app import does not require DB driver eagerly."""
    global _engine, _session_factory
    if _engine is None:
        with _engine_lock:
            if _engine is None:
                is_sqlite = settings.DATABASE_URL.startswith("sqlite")
                kwargs: dict[str, Any] = {"pool_pre_ping": True}
                if not is_sqlite:
                    kwargs.update(
                        {
                            "pool_size": 5,
                            "max_overflow": 10,
                            "pool_recycle": 1800,
                            "pool_timeout": 10,
                        }
                    )
                _engine = create_engine(settings.DATABASE_URL, **kwargs)
                _session_factory = sessionmaker(
                    autocommit=False, autoflush=False, bind=_engine
                )
    return _engine


def SessionLocal():
    """Return a bound SQLAlchemy Session initialized lazily."""
    if _session_factory is None:
        get_engine()
    assert _session_factory is not None
    return _session_factory()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_health(db_engine: Optional[Any] = None) -> str:
    """Execute lightweight readiness query without leaking connection details."""
    try:
        target = db_engine if db_engine is not None else get_engine()
        with target.connect() as conn:
            conn.execute(text("SELECT 1"))
        return "connected"
    except Exception:
        return "degraded"


__all__ = ["Base", "get_engine", "SessionLocal", "get_db", "check_database_health"]
