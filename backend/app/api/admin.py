import logging
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, SecretStr
from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.redis import get_redis
from app.db.session import get_db
from app.models.api_usage import ApiUsage
from app.models.holding import Holding
from app.services import stake_client, stake_service
from app.services.rate_limit_service import rate_limit
from app.services.rate_limiter import FMP_DAILY_LIMIT
from app.services.settings_service import (
    VALID_SOURCES,
    get_data_source,
    get_stake_token,
    get_stake_token_meta,
    set_data_source,
    set_stake_token,
)
from app.services.stake_service import get_cached_token, set_cached_token

router = APIRouter()
logger = logging.getLogger(__name__)


class AppSettingsRead(BaseModel):
    data_source: str


class AppSettingsUpdate(BaseModel):
    data_source: str


class StakeTokenUpdate(BaseModel):
    token: SecretStr


class StakeLoginRequest(BaseModel):
    username: str
    password: SecretStr
    otp: SecretStr | None = None


class StakeStatus(BaseModel):
    configured: bool
    last_sync: datetime | None
    token_saved_at: datetime | None
    token_state: Literal["none", "ok", "expiring_soon", "expired"]


async def _stake_status(db: AsyncSession) -> StakeStatus:
    last_sync = (
        await db.execute(select(func.max(Holding.last_synced_at)))
    ).scalar_one_or_none()
    stored_token = await get_stake_token(db)
    configured = get_cached_token() is not None or stored_token is not None
    token_saved_at, token_invalid = await get_stake_token_meta(db)
    if not configured:
        token_state: Literal["none", "ok", "expiring_soon", "expired"] = "none"
    elif token_invalid:
        token_state = "expired"
    elif token_saved_at and token_saved_at <= datetime.now(timezone.utc) - timedelta(
        days=25
    ):
        token_state = "expiring_soon"
    else:
        token_state = "ok"
    return StakeStatus(
        configured=configured,
        last_sync=last_sync,
        token_saved_at=token_saved_at,
        token_state=token_state,
    )


@router.get("/admin/usage")
async def get_usage(db: AsyncSession = Depends(get_db)) -> dict:
    count = (
        await db.execute(
            select(ApiUsage.call_count).where(
                ApiUsage.provider == "fmp",
                # Match the outbound limiter's existing server-local quota day.
                ApiUsage.date == date.today(),  # noqa: DTZ011
            )
        )
    ).scalar_one_or_none() or 0
    return {
        "fmp": {
            "today": count,
            "limit": FMP_DAILY_LIMIT,
            "remaining": max(FMP_DAILY_LIMIT - count, 0),
        }
    }


@router.get("/admin/settings", response_model=AppSettingsRead)
async def get_settings(
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> dict[str, str]:
    return {"data_source": await get_data_source(redis, db)}


@router.post("/admin/settings", response_model=AppSettingsRead)
async def update_settings(
    settings: AppSettingsUpdate,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> dict[str, str]:
    data_source = settings.data_source.lower()
    if data_source not in VALID_SOURCES:
        raise HTTPException(
            status_code=422, detail="data_source must be one of: both, fmp, yfinance"
        )
    return {"data_source": await set_data_source(redis, db, data_source)}


@router.get("/admin/stake-status", response_model=StakeStatus)
async def stake_status(db: AsyncSession = Depends(get_db)) -> StakeStatus:
    return await _stake_status(db)


@router.post(
    "/admin/stake-token",
    response_model=StakeStatus,
    dependencies=[Depends(rate_limit("stake_token", 10, 60, fail_closed=True))],
)
async def set_stake_token_endpoint(
    payload: StakeTokenUpdate, db: AsyncSession = Depends(get_db)
) -> StakeStatus:
    token = payload.token.get_secret_value().strip()
    if not token:
        raise HTTPException(status_code=400, detail="Token must not be empty.")
    try:
        await stake_client.validate_token(token)
    except Exception as exc:  # noqa: BLE001 - sanitise third-party Stake errors
        # Logs only the exception class name, never submitted secrets.
        # nosemgrep: python.lang.security.audit.logging.logger-credential-leak.python-logger-credential-disclosure
        logger.warning("Stake token validation failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=400,
            detail="Stake rejected this token. Check that it is current and try again.",
        ) from None

    await set_stake_token(db, token)
    set_cached_token(token)
    return await _stake_status(db)


@router.post(
    "/admin/stake-login",
    response_model=StakeStatus,
    dependencies=[Depends(rate_limit("stake_login", 5, 60, fail_closed=True))],
)
async def stake_login(
    payload: StakeLoginRequest, db: AsyncSession = Depends(get_db)
) -> StakeStatus:
    username = payload.username.strip()
    password = payload.password.get_secret_value()
    if not username or not password:
        raise HTTPException(
            status_code=400, detail="Username and password are required."
        )
    otp = payload.otp.get_secret_value().strip() if payload.otp else None
    try:
        token = await stake_service.authenticate(username, password, otp)
    except Exception as exc:  # noqa: BLE001 - sanitise third-party Stake errors
        # Logs only the exception class name, never submitted secrets.
        # nosemgrep: python.lang.security.audit.logging.logger-credential-leak.python-logger-credential-disclosure
        logger.warning("Stake credential login failed (%s)", type(exc).__name__)
        # 400, not 401: in this app 401 means the dashboard session is invalid
        # (the frontend interceptor logs out on it); a Stake rejection is a
        # problem with the submitted credentials/OTP, like stake-token above.
        raise HTTPException(
            status_code=400,
            detail=(
                "Stake login failed. Check your credentials and, if 2FA is "
                "enabled, include a current OTP code."
            ),
        ) from None
    if not token:
        raise HTTPException(
            status_code=400,
            detail="Stake login succeeded but returned no session token.",
        )

    await set_stake_token(db, token)
    set_cached_token(token)
    return await _stake_status(db)
