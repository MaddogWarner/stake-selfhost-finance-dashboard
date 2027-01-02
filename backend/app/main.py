import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from alembic.config import Config
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from alembic import command
from app.api import admin, auth, fundamentals, holdings, news, prices
from app.config import settings
from app.db.redis import close_redis
from app.db.session import AsyncSessionLocal
from app.scheduler.registry import start_scheduler, stop_scheduler
from app.services.auth_service import require_auth
from app.services.crypto_service import initialise_crypto
from app.services.rate_limit_service import rate_limit
from app.services.stake_service import bootstrap_stake_token
from app.version import __version__

_UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def _expected_origin(request: Request) -> str | None:
    host = request.headers.get("host")
    if not host:
        return None
    scheme = request.url.scheme
    return f"{scheme}://{host}".rstrip("/")


def is_csrf_allowed(request: Request) -> tuple[bool, int, str]:
    """Validate browser CSRF signals (Origin, Sec-Fetch-Site, Content-Type)."""
    if request.method.upper() not in _UNSAFE_METHODS:
        return True, 200, ""

    allowed_cors = set(settings.cors_origin_list)
    expected = _expected_origin(request)
    origin = request.headers.get("origin")
    sec_fetch_site = (request.headers.get("sec-fetch-site") or "").lower()

    if origin is not None:
        normalised_origin = origin.rstrip("/")
        is_same_origin = expected is not None and normalised_origin == expected
        is_allowed_cors = normalised_origin in allowed_cors
        if not is_same_origin and not is_allowed_cors:
            return False, 403, "Cross-origin request rejected."
        # Explicit cross-origin CORS requests (e.g. local dev) must trigger preflight.
        if not is_same_origin and not request.headers.get("x-requested-with"):
            return False, 403, "Missing required request header."

    if sec_fetch_site and sec_fetch_site not in {"same-origin", "none"}:
        # Block same-site (sibling port/subdomain) and cross-site browser requests
        # unless explicitly permitted by CORS_ORIGINS with preflight header.
        if not (
            origin is not None
            and origin.rstrip("/") in allowed_cors
            and request.headers.get("x-requested-with")
        ):
            return False, 403, "Cross-origin request rejected."

    # Reject non-JSON request bodies (blocks form and text/plain CSRF).
    content_length = request.headers.get("content-length")
    has_body = bool(request.headers.get("transfer-encoding")) or (
        content_length is not None and content_length not in {"", "0"}
    )
    if has_body:
        content_type = (request.headers.get("content-type") or "").split(";", 1)[0]
        if content_type.strip().lower() != "application/json":
            return False, 415, "Content-Type must be application/json."

    return True, 200, ""


def _run_migrations() -> None:
    cfg = Config("alembic.ini")
    command.upgrade(cfg, "head")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await asyncio.to_thread(_run_migrations)
    initialise_crypto()
    async with AsyncSessionLocal() as db:
        await bootstrap_stake_token(db)
    start_scheduler()
    try:
        yield
    finally:
        stop_scheduler()
        await close_redis()


app = FastAPI(
    title="Stake Investment Dashboard", version=__version__, lifespan=lifespan
)


@app.middleware("http")
async def csrf_protection(request: Request, call_next):
    allowed, status_code, detail = is_csrf_allowed(request)
    if not allowed:
        return JSONResponse(status_code=status_code, content={"detail": detail})
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-Requested-With"],
)

protected = [Depends(require_auth), Depends(rate_limit("global", 240, 60))]
app.include_router(auth.router, prefix="/api", tags=["auth"])
app.include_router(
    holdings.router, prefix="/api", tags=["holdings"], dependencies=protected
)
app.include_router(
    prices.router, prefix="/api", tags=["prices"], dependencies=protected
)
app.include_router(
    fundamentals.router, prefix="/api", tags=["fundamentals"], dependencies=protected
)
app.include_router(news.router, prefix="/api", tags=["news"], dependencies=protected)
app.include_router(admin.router, prefix="/api", tags=["admin"], dependencies=protected)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "timestamp": datetime.now(timezone.utc).isoformat()}


# Under /api so the production nginx proxy reaches it (it only forwards /api).
@app.get(
    "/api/version",
    dependencies=[Depends(rate_limit("global", 240, 60))],
)
async def version() -> dict[str, str]:
    return {"version": __version__}
