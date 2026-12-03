"""Document access controls and user-role filtering during retrieval.

This module enforces document-level authorization so that users can only retrieve documents they
are permitted to see, based on their assigned roles and classification markings.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Set

import logging

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class UserContext:
    """Represents an authenticated user and their roles."""

    user_id: str
    roles: Set[str] = field(default_factory=set)
    department: Optional[str] = None
    clearance_level: int = 0


@dataclass(frozen=True)
class DocumentAccessPolicy:
    """Access policy attached to a document."""

    document_id: str
    allowed_roles: Set[str] = field(default_factory=set)
    allowed_departments: Set[str] = field(default_factory=set)
    min_clearance_level: int = 0
    is_public: bool = False


class AccessControlManager:
    """Filters documents based on user roles, department, and clearance level."""

    def __init__(self, policies: Optional[Dict[str, DocumentAccessPolicy]] = None) -> None:
        self.policies: Dict[str, DocumentAccessPolicy] = dict(policies or {})

    def register_policy(self, policy: DocumentAccessPolicy) -> None:
        """Register or update an access policy for a document."""
        self.policies[policy.document_id] = policy

    def is_accessible(self, user: UserContext, document_id: str) -> bool:
        """Return True if ``user`` may access ``document_id``."""
        policy = self.policies.get(document_id)
        if policy is None:
            logger.warning(
                "No access policy registered for document %s; denying access", document_id
            )
            return False
        if policy.is_public:
            return True
        if user.roles & policy.allowed_roles:
            return True
        if (
            user.department
            and user.department in policy.allowed_departments
        ):
            return True
        if (
            policy.min_clearance_level > 0
            and user.clearance_level >= policy.min_clearance_level
        ):
            return True
        logger.info(
            "Access denied for user %s to document %s",
            user.user_id,
            document_id,
        )
        return False

    def filter_accessible(
        self, user: UserContext, document_ids: Sequence[str]
    ) -> List[str]:
        """Return the subset of ``document_ids`` that ``user`` may access."""
        return [doc_id for doc_id in document_ids if self.is_accessible(user, doc_id)]

    def filter_documents(
        self, user: UserContext, documents: Sequence[dict]
    ) -> List[dict]:
        """Filter a sequence of document dicts (each with ``id`` key) by access."""
        return [doc for doc in documents if self.is_accessible(user, str(doc.get("id", "")))]
