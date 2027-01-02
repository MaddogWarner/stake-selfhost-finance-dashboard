import ipaddress
import logging
import time

from fastapi import Depends, HTTPException, Request
from redis.asyncio import Redis

from app.db.redis import get_redis

logger = logging.getLogger(__name__)

# Atomic INCR + EXPIRE so a crash between commands cannot leave a permanent lockout key.
_INCR_WITH_EXPIRE_LUA = """
local current = redis.call('INCR', KEYS[1])
if current == 1 or redis.call('TTL', KEYS[1]) == -1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return current
"""


def client_ip(request: Request) -> str:
    # Rely on Uvicorn's ProxyHeadersMiddleware (constrained by --forwarded-allow-ips)
    # rather than blindly reading raw X-Forwarded-For headers.
    host = request.client.host if request.client else ""
    if not host:
        return "unknown"
    try:
        return ipaddress.ip_address(host.strip()).compressed
    except ValueError:
        return "unknown"


def rate_limit(
    scope: str,
    limit: int,
    window_seconds: int,
    *,
    fail_closed: bool = False,
    per_ip: bool = True,
):
    async def dependency(request: Request, redis: Redis = Depends(get_redis)) -> None:
        window = int(time.time()) // window_seconds
        subject = client_ip(request) if per_ip else "all"
        key = f"ratelimit:{scope}:{subject}:{window}"
        try:
            count = int(await redis.eval(_INCR_WITH_EXPIRE_LUA, 1, key, window_seconds))
        except Exception as exc:  # noqa: BLE001 - failure policy is explicit below
            if fail_closed:
                logger.error(
                    "Rate limiting unavailable for %s; rejecting request: %s",
                    scope,
                    type(exc).__name__,
                )
                raise HTTPException(
                    status_code=503,
                    detail="Authentication service temporarily unavailable.",
                ) from None
            logger.warning(
                "Rate limiting unavailable; allowing request: %s", type(exc).__name__
            )
            return
        if count > limit:
            # Log once per window, not once per rejected request.
            if count == limit + 1:
                logger.warning("Rate limit %s exceeded by %s", scope, subject)
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Try again shortly.",
                headers={"Retry-After": str(window_seconds)},
            )

    return dependency
