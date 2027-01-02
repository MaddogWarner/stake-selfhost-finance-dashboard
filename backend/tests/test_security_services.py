import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import bcrypt
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from pydantic import SecretStr
from starlette.requests import Request

from app.api.admin import StakeLoginRequest, StakeTokenUpdate
from app.main import is_csrf_allowed
from app.services import crypto_service
from app.services.auth_service import (
    check_session,
    create_session,
    destroy_session,
    validate_password,
    verify_password,
    verify_password_async,
)
from app.services.rate_limit_service import client_ip, rate_limit
from app.utils.tickers import validate_ticker


class FakeRedis:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}
        self.counts: dict[str, int] = {}

    async def set(self, key, value, ex=None):
        self.values[key] = value

    async def exists(self, key):
        return int(key in self.values)

    async def delete(self, *keys):
        for key in keys:
            self.values.pop(key, None)

    async def eval(self, script, numkeys, key, window_seconds):
        self.counts[key] = self.counts.get(key, 0) + 1
        return self.counts[key]


class FailingRedis:
    async def eval(self, script, numkeys, key, window_seconds):
        raise ConnectionError("redis unavailable")


def request(
    headers=(),
    *,
    client=("127.0.0.1", 1234),
    method="POST",
    scheme="https",
):
    return Request(
        {
            "type": "http",
            "method": method,
            "scheme": scheme,
            "path": "/api/sync",
            "headers": headers,
            "client": client,
        }
    )


class SecurityServiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_password_policy_and_verification(self):
        validate_password("correct horse battery staple 9!")
        with self.assertRaises(ValueError):
            validate_password("short 1!")  # under 12 characters
        with self.assertRaises(ValueError):
            validate_password("x1!" + "x" * 70)  # over 72 bytes
        with self.assertRaises(ValueError):
            validate_password("no digits here!!")  # missing number
        with self.assertRaises(ValueError):
            validate_password("NoSpecials12345")  # missing special character
        hashed = bcrypt.hashpw(
            b"correct horse battery staple 9!", bcrypt.gensalt()
        ).decode()
        self.assertTrue(verify_password("correct horse battery staple 9!", hashed))
        self.assertFalse(verify_password("incorrect password", hashed))
        self.assertTrue(
            await verify_password_async("correct horse battery staple 9!", hashed)
        )

    def test_crypto_round_trip_and_wrong_key(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(crypto_service, "KEY_PATH", Path(directory) / "fernet.key"),
            patch.object(crypto_service.settings, "token_encryption_key", None),
        ):
            crypto_service.initialise_crypto()
            encrypted = crypto_service.encrypt("secret")
            self.assertEqual(crypto_service.decrypt(encrypted), "secret")
            self.assertEqual(crypto_service.KEY_PATH.stat().st_mode & 0o777, 0o600)
            crypto_service._fernet = Fernet(Fernet.generate_key())
            with self.assertRaises(InvalidToken):
                crypto_service.decrypt(encrypted)

    async def test_session_lifecycle(self):
        redis = FakeRedis()
        token = await create_session(redis)
        self.assertTrue(await check_session(redis, token))
        await destroy_session(redis, token)
        self.assertFalse(await check_session(redis, token))

    async def test_rate_limit_ignores_raw_forwarded_header(self):
        redis = FakeRedis()
        req = request(
            ((b"x-forwarded-for", b"192.0.2.10"),),
            client=("198.51.100.7", 4321),
        )
        self.assertEqual(client_ip(req), "198.51.100.7")
        self.assertEqual(client_ip(request(client=("not-an-ip", 1))), "unknown")
        dependency = rate_limit("test", 2, 60)
        with patch("app.services.rate_limit_service.time.time", return_value=120):
            await dependency(req, redis)
            await dependency(req, redis)
            with self.assertRaises(HTTPException) as raised:
                await dependency(req, redis)
        self.assertEqual(raised.exception.status_code, 429)
        self.assertEqual(raised.exception.headers, {"Retry-After": "60"})

    async def test_rate_limit_fail_closed_and_global_scope(self):
        failing = FailingRedis()
        open_dep = rate_limit("global", 5, 60, fail_closed=False)
        closed_dep = rate_limit("auth_login", 5, 60, fail_closed=True)
        await open_dep(request(), failing)
        with self.assertRaises(HTTPException) as raised:
            await closed_dep(request(), failing)
        self.assertEqual(raised.exception.status_code, 503)

        redis = FakeRedis()
        global_dep = rate_limit("auth_login_global", 2, 300, per_ip=False)
        with patch("app.services.rate_limit_service.time.time", return_value=600):
            await global_dep(request(client=("192.0.2.1", 1)), redis)
            await global_dep(request(client=("192.0.2.2", 1)), redis)
            with self.assertRaises(HTTPException) as limit_exc:
                await global_dep(request(client=("192.0.2.3", 1)), redis)
        self.assertEqual(limit_exc.exception.status_code, 429)

    def test_csrf_protection(self):
        same_origin = request(
            (
                (b"host", b"localhost:3443"),
                (b"origin", b"https://localhost:3443"),
                (b"sec-fetch-site", b"same-origin"),
                (b"content-length", b"16"),
                (b"content-type", b"application/json"),
            )
        )
        self.assertEqual(is_csrf_allowed(same_origin), (True, 200, ""))

        sibling_port = request(
            (
                (b"host", b"localhost:3443"),
                (b"origin", b"https://localhost:8443"),
                (b"sec-fetch-site", b"same-site"),
            )
        )
        self.assertEqual(is_csrf_allowed(sibling_port)[0:2], (False, 403))

        text_plain_body = request(
            (
                (b"host", b"localhost:3443"),
                (b"origin", b"https://localhost:3443"),
                (b"sec-fetch-site", b"same-origin"),
                (b"content-length", b"16"),
                (b"content-type", b"text/plain"),
            )
        )
        self.assertEqual(is_csrf_allowed(text_plain_body)[0:2], (False, 415))

        api_client = request(
            (
                (b"host", b"127.0.0.1:3443"),
                (b"content-length", b"20"),
                (b"content-type", b"application/json"),
            )
        )
        self.assertEqual(is_csrf_allowed(api_client), (True, 200, ""))

    def test_ticker_validation_and_secret_schemas(self):
        for valid in ("CBA", "CBA.AX", "BRK.B", "BF-B", "360"):
            self.assertEqual(validate_ticker(valid), valid)
        for invalid in ("", "../etc", "AAPL?x=1", "CBA#frag", "CBA:ASX", "A" * 21):
            with self.assertRaises(ValueError):
                validate_ticker(invalid)

        token_payload = StakeTokenUpdate(token="super-secret-token")
        self.assertIsInstance(token_payload.token, SecretStr)
        self.assertNotIn("super-secret-token", repr(token_payload))

        login_payload = StakeLoginRequest(
            username="user@example.com", password="pw", otp="123456"
        )
        self.assertIsInstance(login_payload.otp, SecretStr)
        self.assertNotIn("123456", repr(login_payload))


if __name__ == "__main__":
    unittest.main()
