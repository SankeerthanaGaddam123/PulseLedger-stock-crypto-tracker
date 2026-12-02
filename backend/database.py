"""SQLAlchemy database configuration supporting SQLite and MySQL."""

from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
from backend.config import DATABASE_URL

connect_args = {}
if DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """Dependency providing a SQLAlchemy session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Create all database tables and seed default settings if missing."""
    from backend import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        default_settings = {
            "refresh_interval_seconds": "30",
            "enable_websocket": "true",
            "default_chart_type": "candlestick",
            "default_indicators": "sma20,sma50,ema20",
            "preferred_currency": "USD",
        }
        for k, v in default_settings.items():
            existing = db.query(models.AppSetting).filter(models.AppSetting.key == k).first()
            if not existing:
                db.add(models.AppSetting(key=k, value=v))
        db.commit()
    finally:
        db.close()
