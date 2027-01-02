"""Ticker/exchange normalisation shared by the Stake sync and manual entry paths.

Tickers are stored in bare form (no exchange suffix); the exchange is stored
separately as ``ASX`` or ``NYSE``. This is the storage form — yfinance appends
``.AX`` for ASX tickers at call time, so do not reuse yfinance's own helper here.
"""

import re

TICKER_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9.\-]{0,19}$"
_TICKER_RE = re.compile(TICKER_PATTERN)


def normalise_exchange(value: str | None) -> str:
    raw = (value or "").upper()
    if raw in {"ASX", "AU", "AUS"}:
        return "ASX"
    return "NYSE"


def validate_ticker(value: str) -> str:
    cleaned = value.strip()
    if not _TICKER_RE.fullmatch(cleaned):
        raise ValueError(
            "Ticker must be 1-20 characters using only letters, digits, '.', or '-'."
        )
    return cleaned


def normalise_ticker(value: str, exchange: str) -> str:
    ticker = value.upper().strip()
    if exchange == "ASX":
        ticker = ticker.removesuffix(".AX")
    return ticker
