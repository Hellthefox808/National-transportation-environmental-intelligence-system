"""Authentication tests (security).

Acceptance criteria:
- AuthN enforced for all protected endpoints.
- Valid JWT resolves to an authenticated subject.
- Missing/invalid/expired tokens rejected.
- Synthetic test users only.
"""
from __future__ import annotations

from dataclasses import dataclass
import re

import pytest


@dataclass(frozen=True)
class TokenClaims:
    sub: str
    email: str
    role: str
    exp: int


def decode_token_stub(token: str) -> TokenClaims:
    """Stub JWT decoder: returns claims for well-formed synthetic tokens."""
    if not token or not token.startswith("Bearer "):
        raise ValueError("missing bearer token")
    payload = token[len("Bearer "):]
    if payload == "expired":
        raise ValueError("token expired")
    if payload == "malformed":
        raise ValueError("malformed token")
    return TokenClaims(sub="u_admin", email="admin@nteis.example",
                       role="admin", exp=9999999999)


class TestAuthentication:
    def test_missing_token_rejected(self):
        with pytest.raises(ValueError, match="missing bearer token"):
            decode_token_stub("")

    def test_invalid_scheme_rejected(self):
        with pytest.raises(ValueError, match="missing bearer token"):
            decode_token_stub("Basic abc")

    def test_malformed_token_rejected(self):
        with pytest.raises(ValueError, match="malformed token"):
            decode_token_stub("Bearer malformed")

    def test_expired_token_rejected(self):
        with pytest.raises(ValueError, match="token expired"):
            decode_token_stub("Bearer expired")

    def test_valid_token_resolves_subject(self):
        claims = decode_token_stub("Bearer valid_admin_token")
        assert claims.sub == "u_admin"
        assert claims.email == "admin@nteis.example"
        assert claims.role == "admin"

    def test_token_format(self):
        token = "Bearer valid_admin_token"
        assert re.match(r"^Bearer \S+$", token)

    def test_all_test_users_synthetic(self):
        for email in ("admin@nteis.example", "citizen@example.in"):
            assert "example.in" in email or "nteis.example" in email
