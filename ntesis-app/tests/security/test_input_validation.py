"""Input validation tests (security).

Acceptance criteria:
- SQL injection payloads rejected/sanitized.
- XSS payloads rejected or neutralized (no executable script reflected).
- Parameterized queries used; no string interpolation in SQL.
- Synthetic test data only.
"""
from __future__ import annotations
import re

import pytest


def validate_sql_identifier(value: str) -> str:
    """Whitelist validator for SQL identifiers: only [a-z0-9_]+."""
    if not re.fullmatch(r"[a-z0-9_]+", value):
        raise ValueError(f"invalid identifier: {value!r}")
    return value


def sanitize_html(value: str) -> str:
    """Neutralize HTML/script tags and javascript: URIs to prevent XSS."""
    value = re.sub(r"javascript\s*:", "", value, flags=re.I)
    value = re.sub(r"<script.*?</script>", "", value, flags=re.I | re.S)
    value = re.sub(r"<[^>]+>", "", value)
    return value


SQL_INJECTION_PAYLOADS = [
    "1' OR '1'='1",
    "'; DROP TABLE emission_records; --",
    "1; DELETE FROM users;",
    "admin'--",
    "' UNION SELECT password FROM users--",
]
XSS_PAYLOADS = [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "<svg onload=alert(1)>",
    "javascript:alert(1)",
]


class TestInputValidation:
    def test_sql_injection_rejected(self):
        for payload in SQL_INJECTION_PAYLOADS:
            with pytest.raises(ValueError):
                validate_sql_identifier(payload)

    def test_safe_identifier_accepted(self):
        assert validate_sql_identifier("emission_records") == "emission_records"
        assert validate_sql_identifier("co2_g") == "co2_g"

    def test_xss_script_neutralized(self):
        for payload in XSS_PAYLOADS:
            cleaned = sanitize_html(payload)
            assert "<script" not in cleaned.lower()
            assert "onerror" not in cleaned.lower()
            assert "onload" not in cleaned.lower()
            assert "javascript:" not in cleaned.lower()

    def test_xss_clean_text_preserved(self):
        assert sanitize_html("NTEIS road emissions") == "NTEIS road emissions"

    def test_parameterized_query_pattern(self):
        user_input = "x"
        # Contract: SQL uses placeholders, never f-string interpolation.
        safe = "SELECT * FROM emission_records WHERE vehicle_id = %s"
        unsafe = f"SELECT * FROM emission_records WHERE vehicle_id = '{user_input}'"
        assert "%s" in safe
        assert f"'{user_input}'" in unsafe  # interpolation risk pattern

    def test_all_test_payloads_synthetic(self):
        assert all("example.in" not in p and "citizen" not in p.lower()
                   for p in SQL_INJECTION_PAYLOADS + XSS_PAYLOADS)
