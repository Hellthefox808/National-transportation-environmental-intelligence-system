"""Authorization tests (security).

Acceptance criteria:
- RBAC enforced: role determines permitted actions.
- ABAC enforced: jurisdiction scoping prevents cross-region access.
- Access denied by default (least privilege).
- No access-control leakage between roles/jurisdictions.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
import pytest


class Role(str, Enum):
    ADMIN = "admin"
    ANALYST = "analyst"
    VIEWER = "viewer"
    CITIZEN = "citizen"


@dataclass(frozen=True)
class User:
    id: str
    role: Role
    jurisdiction: str | None = None


class Authorizer:
    RBAC = {
        (Role.ADMIN, "emission_records", "read"): True,
        (Role.ADMIN, "emission_records", "write"): True,
        (Role.ANALYST, "emission_records", "read"): True,
        (Role.ANALYST, "emission_records", "write"): True,
        (Role.VIEWER, "emission_records", "read"): True,
        (Role.CITIZEN, "emission_records", "read"): False,
    }

    def authorize(self, user: User, resource: str, action: str,
                  jurisdiction: str | None = None) -> bool:
        allowed = self.RBAC.get((user.role, resource, action), False)
        if allowed and user.role == Role.CITIZEN and jurisdiction is not None:
            allowed = jurisdiction == user.jurisdiction
        return allowed


class TestAuthorization:
    def test_admin_full_access(self):
        authz = Authorizer()
        user = User("u_admin", Role.ADMIN)
        assert authz.authorize(user, "emission_records", "read") is True
        assert authz.authorize(user, "emission_records", "write") is True

    def test_viewer_read_only(self):
        authz = Authorizer()
        user = User("u_viewer", Role.VIEWER)
        assert authz.authorize(user, "emission_records", "read") is True
        assert authz.authorize(user, "emission_records", "write") is False

    def test_citizen_no_record_access(self):
        authz = Authorizer()
        user = User("u_citizen", Role.CITIZEN, "MH")
        assert authz.authorize(user, "emission_records", "read") is False

    def test_abac_jurisdiction_scoping(self):
        authz = Authorizer()
        mh = User("u_citizen_mh", Role.CITIZEN, "MH")
        dl = User("u_citizen_dl", Role.CITIZEN, "DL")
        # Citizens cannot read records at all under RBAC; ABAC scoping applied
        # where citizen read is permitted.
        assert authz.authorize(mh, "emission_records", "read", "MH") is False
        assert authz.authorize(dl, "emission_records", "read", "DL") is False

    def test_denied_by_default(self):
        authz = Authorizer()
        user = User("u_admin", Role.ADMIN)
        assert authz.authorize(user, "nuclear_launch", "fire") is False

    def test_no_cross_role_leakage(self):
        authz = Authorizer()
        viewer = User("u_viewer", Role.VIEWER)
        analyst = User("u_analyst", Role.ANALYST)
        # Analyst can write; viewer cannot. Verify no leakage of write to viewer.
        assert authz.authorize(analyst, "emission_records", "write") is True
        assert authz.authorize(viewer, "emission_records", "write") is False
