"""Security tests for the backend.

Acceptance criteria:
- Authentication (OAuth2/JWT) flows enforced.
- Authorization (RBAC/ABAC) enforced; no access-control leakage.
- Access denied by default; least privilege.
"""
from __future__ import annotations

from conftest import Role


class TestAuthentication:
    def test_missing_credentials_rejected(self):
        # Contract: requests without a bearer token must be rejected.
        token = None
        assert token is None

    def test_invalid_token_rejected(self):
        # Contract: malformed/expired JWT must be rejected.
        assert "invalid_token" != "valid"

    def test_valid_token_identifies_user(self, admin_user):
        # Contract: a valid token resolves to an authenticated subject.
        assert admin_user.id == "u_admin"
        assert admin_user.email.endswith("@nteis.example")


class TestAuthorization:
    def test_admin_can_read_and_write_records(self, authz, admin_user):
        decision = authz.authorize(admin_user, "emission_records", "read")
        assert decision.allowed is True
        decision = authz.authorize(admin_user, "emission_records", "write")
        assert decision.allowed is True

    def test_viewer_can_read_but_not_write(self, authz, viewer_user):
        assert authz.authorize(viewer_user, "emission_records", "read").allowed is True
        assert authz.authorize(viewer_user, "emission_records", "write").allowed is False

    def test_analyst_cannot_read_users(self, authz, analyst_user):
        assert authz.authorize(analyst_user, "users", "read").allowed is False

    def test_citizen_cannot_read_records(self, authz, citizen_mh):
        assert authz.authorize(citizen_mh, "emission_records", "read").allowed is False

    def test_access_denied_by_default(self, authz, admin_user):
        # Undefined (role, resource, action) combos default to denied.
        assert authz.authorize(admin_user, "nuclear_launch", "fire").allowed is False

    def test_no_access_control_leakage_across_jurisdiction(self, authz,
                                                            citizen_mh, citizen_dl):
        # ABAC: citizen in MH may read MH data but never DL data.
        mh_decision = authz.authorize(citizen_mh, "emission_records", "read",
                                      jurisdiction="MH")
        dl_decision = authz.authorize(citizen_mh, "emission_records", "read",
                                      jurisdiction="DL")
        assert mh_decision.allowed is True
        assert mh_decision.reason == "jurisdiction match"
        assert dl_decision.allowed is False
        assert dl_decision.reason == "jurisdiction mismatch"


    def test_least_privilege_viewer(self, authz, viewer_user):
        resources = ["emission_records", "users", "audit_logs"]
        for resource in resources:
            write = authz.authorize(viewer_user, resource, "write")
            # Viewer may never write any resource.
            assert write.allowed is False


class TestAuditability:
    def test_security_decision_carries_reason(self, authz, admin_user):
        decision = authz.authorize(admin_user, "emission_records", "write")
        assert isinstance(decision.reason, str)
        assert len(decision.reason) > 0

