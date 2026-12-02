"""Configuration module for PulseLedger FastAPI backend."""

import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./market_tracker.db")
COINGECKO_API_KEY: str = os.getenv("COINGECKO_API_KEY", "")
ALPHA_VANTAGE_API_KEY: str = os.getenv("ALPHA_VANTAGE_API_KEY", "")
FINNHUB_API_KEY: str = os.getenv("FINNHUB_API_KEY", "")
MARKET_CACHE_TTL_SECONDS: int = int(os.getenv("MARKET_CACHE_TTL_SECONDS", "30"))
ENABLE_BINANCE_WS: bool = os.getenv("ENABLE_BINANCE_WS", "true").lower() == "true"

POPULAR_STOCKS = [
    {"symbol": "AAPL", "name": "Apple Inc.", "sector": "Technology"},
    {"symbol": "MSFT", "name": "Microsoft Corporation", "sector": "Technology"},
    {"symbol": "GOOGL", "name": "Alphabet Inc.", "sector": "Communication Services"},
    {"symbol": "AMZN", "name": "Amazon.com Inc.", "sector": "Consumer Cyclical"},
    {"symbol": "TSLA", "name": "Tesla, Inc.", "sector": "Consumer Cyclical"},
    {"symbol": "NVDA", "name": "NVIDIA Corporation", "sector": "Technology"},
    {"symbol": "META", "name": "Meta Platforms, Inc.", "sector": "Communication Services"},
    {"symbol": "NFLX", "name": "Netflix, Inc.", "sector": "Communication Services"},
    {"symbol": "JPM", "name": "JPMorgan Chase & Co.", "sector": "Financial Services"},
    {"symbol": "V", "name": "Visa Inc.", "sector": "Financial Services"},
]

TRACKED_CRYPTOS = [
    {"symbol": "BTC", "binance_symbol": "BTCUSDT", "coingecko_id": "bitcoin", "name": "Bitcoin"},
    {"symbol": "ETH", "binance_symbol": "ETHUSDT", "coingecko_id": "ethereum", "name": "Ethereum"},
    {"symbol": "SOL", "binance_symbol": "SOLUSDT", "coingecko_id": "solana", "name": "Solana"},
    {"symbol": "BNB", "binance_symbol": "BNBUSDT", "coingecko_id": "binancecoin", "name": "Binance Coin"},
    {"symbol": "XRP", "binance_symbol": "XRPUSDT", "coingecko_id": "ripple", "name": "XRP"},
    {"symbol": "DOGE", "binance_symbol": "DOGEUSDT", "coingecko_id": "dogecoin", "name": "Dogecoin"},
    {"symbol": "ADA", "binance_symbol": "ADAUSDT", "coingecko_id": "cardano", "name": "Cardano"},
    {"symbol": "AVAX", "binance_symbol": "AVAXUSDT", "coingecko_id": "avalanche-2", "name": "Avalanche"},
]
