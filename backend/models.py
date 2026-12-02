"""SQLAlchemy ORM models and Pydantic schemas."""

from datetime import datetime, timezone
from typing import Literal, Optional
from pydantic import BaseModel, Field
from sqlalchemy import Boolean, Column, DateTime, Float, Index, Integer, String, UniqueConstraint
from backend.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class HistoricalPrice(Base):
    __tablename__ = "historical_prices"

    id = Column(Integer, primary_key=True, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    asset_type = Column(String(16), nullable=False, index=True)  # "stock" | "crypto"
    period = Column(String(16), nullable=False, index=True)
    timestamp = Column(String(64), nullable=False)
    open = Column(Float, nullable=False)
    high = Column(Float, nullable=False)
    low = Column(Float, nullable=False)
    close = Column(Float, nullable=False)
    volume = Column(Float, nullable=False, default=0.0)
    cached_at = Column(DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_hist_symbol_type_period", "symbol", "asset_type", "period"),
    )


class WatchlistItem(Base):
    __tablename__ = "watchlist_items"

    id = Column(Integer, primary_key=True, index=True)
    symbol = Column(String(32), nullable=False)
    name = Column(String(128), nullable=False)
    asset_type = Column(String(16), nullable=False)  # "stock" | "crypto"
    added_at = Column(DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("symbol", "asset_type", name="uq_watchlist_symbol_type"),
    )


class PriceAlert(Base):
    __tablename__ = "price_alerts"

    id = Column(Integer, primary_key=True, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    name = Column(String(128), nullable=False)
    asset_type = Column(String(16), nullable=False)
    condition = Column(String(16), nullable=False)  # "above" | "below"
    target_price = Column(Float, nullable=False)
    reference_price = Column(Float, nullable=True)
    is_triggered = Column(Boolean, default=False, nullable=False)
    acknowledged = Column(Boolean, default=False, nullable=False)
    triggered_price = Column(Float, nullable=True)
    triggered_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class RecentlyViewed(Base):
    __tablename__ = "recently_viewed"

    id = Column(Integer, primary_key=True, index=True)
    symbol = Column(String(32), nullable=False)
    name = Column(String(128), nullable=False)
    asset_type = Column(String(16), nullable=False)
    viewed_at = Column(DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("symbol", "asset_type", name="uq_recent_symbol_type"),
    )


class AppSetting(Base):
    __tablename__ = "app_settings"

    key = Column(String(64), primary_key=True)
    value = Column(String(256), nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)


# --- Pydantic Schemas ---

class WatchlistCreate(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=24)
    name: str = Field(..., min_length=1, max_length=128)
    asset_type: Literal["stock", "crypto"]


class PriceAlertCreate(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=24)
    name: str = Field(..., min_length=1, max_length=128)
    asset_type: Literal["stock", "crypto"]
    condition: Literal["above", "below"]
    target_price: float = Field(..., gt=0)
    reference_price: Optional[float] = None


class RecentViewCreate(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=24)
    name: str = Field(..., min_length=1, max_length=128)
    asset_type: Literal["stock", "crypto"]


class SettingsUpdate(BaseModel):
    refresh_interval_seconds: Optional[str] = None
    enable_websocket: Optional[str] = None
    default_chart_type: Optional[Literal["candlestick", "line"]] = None
    default_indicators: Optional[str] = None
    preferred_currency: Optional[str] = None
