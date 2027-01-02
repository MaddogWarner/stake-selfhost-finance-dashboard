import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, SecretStr
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.redis import get_redis
from app.db.session import get_db
from app.services.auth_service import (
    SESSION_COOKIE,
    SESSION_TTL_SECONDS,
    check_session,
    create_session,
    destroy_session,
    get_password_hash,
    set_password,
    validate_password,
    verify_password_async,
)
from app.services.rate_limit_service import client_ip, rate_limit

router = APIRouter()
logger = logging.getLogger(__name__)
AuthStatus = Literal["setup_required", "unauthenticated", "authenticated"]


class PasswordRequest(BaseModel):
    password: SecretStr


def _set_cookie(response: Response, token: str) -> None:
    # SameSite=Strict paired with server-side Origin/Sec-Fetch-Site and Content-Type
    # CSRF validation blocks cross-site and same-site cross-origin requests.
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_TTL_SECONDS,
        path="/",
        httponly=True,
        secure=True,
        samesite="strict",
    )


@router.get("/auth/status")
async def status(
    request: Request,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    _limit: None = Depends(rate_limit("global", 240, 60)),
) -> dict[str, AuthStatus]:
    if await get_password_hash(db) is None:
        return {"status": "setup_required"}
    if await check_session(redis, request.cookies.get(SESSION_COOKIE)):
        return {"status": "authenticated"}
    return {"status": "unauthenticated"}


@router.post(
    "/auth/setup",
    dependencies=[Depends(rate_limit("auth_setup", 5, 60, fail_closed=True))],
)
async def setup(
    payload: PasswordRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> dict[str, AuthStatus]:
    password = payload.password.get_secret_value()
    try:
        validate_password(password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if not await set_password(db, password):
        logger.warning("Rejected repeat setup attempt from %s", client_ip(request))
        raise HTTPException(status_code=409, detail="Setup has already been completed.")
    # Logs only the source IP, never the password.
    # nosemgrep: python.lang.security.audit.logging.logger-credential-leak.python-logger-credential-disclosure
    logger.warning("Admin password set via setup wizard from %s", client_ip(request))
    token = await create_session(redis)
    _set_cookie(response, token)
    return {"status": "authenticated"}


@router.post(
    "/auth/login",
    dependencies=[
        Depends(rate_limit("auth_login", 5, 60, fail_closed=True)),
        Depends(
            rate_limit("auth_login_global", 20, 300, fail_closed=True, per_ip=False)
        ),
    ],
)
async def login(
    payload: PasswordRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> dict[str, AuthStatus]:
    password_hash = await get_password_hash(db)
    if password_hash is None:
        raise HTTPException(status_code=409, detail="Complete setup before logging in.")
    if not await verify_password_async(
        payload.password.get_secret_value(), password_hash
    ):
        logger.warning("Failed dashboard login from %s", client_ip(request))
        raise HTTPException(status_code=401, detail="Incorrect password.")
    logger.info("Dashboard login from %s", client_ip(request))
    await destroy_session(redis, request.cookies.get(SESSION_COOKIE))
    token = await create_session(redis)
    _set_cookie(response, token)
    return {"status": "authenticated"}


@router.post(
    "/auth/logout",
    dependencies=[Depends(rate_limit("auth_logout", 30, 60))],
)
async def logout(
    request: Request, response: Response, redis: Redis = Depends(get_redis)
) -> dict[str, AuthStatus]:
    await destroy_session(redis, request.cookies.get(SESSION_COOKIE))
    response.delete_cookie(
        SESSION_COOKIE, path="/", secure=True, httponly=True, samesite="strict"
    )
    return {"status": "unauthenticated"}
