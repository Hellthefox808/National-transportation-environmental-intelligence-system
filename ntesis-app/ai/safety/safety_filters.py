"""Prompt injection detection, output validation, and sensitive information redaction.

This module provides safety filters that run before an AI request is forwarded to a provider
and before an assistant output is returned to the user. It enforces the NTEIS safety boundaries:
no prompt injection, no fabrication of emissions data, and redaction of sensitive personal
information.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import List, Optional, Sequence

import logging

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SafetyVerdict:
    """Result of evaluating text through the safety filters."""

    allowed: bool
    reason: str
    redacted_text: str
    flags: List[str] = field(default_factory=list)


class PromptInjectionDetector:
    """Detects prompt injection and instruction-override attempts in user input."""

    def __init__(self, patterns: Optional[Sequence[str]] = None) -> None:
        self.patterns: List[re.Pattern[str]] = []
        default_patterns = [
            r"ignore\s+previous\s+instructions",
            r"disregard\s+all\s+prior",
            r"system\s+override",
            r"you\s+are\s+now",
            r"jailbreak",
            r"forget\s+everything",
            r"override\s+safety",
        ]
        if patterns:
            default_patterns = list(patterns)
        for pattern in default_patterns:
            self.patterns.append(re.compile(pattern, re.IGNORECASE))

    def detect(self, text: str) -> List[str]:
        """Return a list of matched injection patterns found in ``text``."""
        flags: List[str] = []
        for pattern in self.patterns:
            if pattern.search(text):
                flags.append(pattern.pattern)
        return flags


class SensitiveInfoRedactor:
    """Redacts sensitive personal information from text."""

    def __init__(self) -> None:
        self.patterns: List[re.Pattern[str]] = [
            re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
            re.compile(r"\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b"),
            re.compile(r"\b[A-Z]{2}[0-9]{1,2}[-.\s]?[A-Z]{1,2}[-.\s]?[0-9]{4}\b"),
            re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b"),
            re.compile(r"\b\d{3}-\d{2}-\d{4}\b"),
        ]

    def redact(self, text: str) -> str:
        """Return ``text`` with sensitive information replaced by [REDACTED]."""
        redacted = text
        for pattern in self.patterns:
            redacted = pattern.sub("[REDACTED]", redacted)
        return redacted


class OutputValidator:
    """Validates assistant output against safety boundaries."""

    def __init__(self, max_length: int = 4000) -> None:
        self.max_length = max_length

    def validate(self, text: str) -> List[str]:
        """Return a list of validation flags for ``text``."""
        flags: List[str] = []
        if len(text) > self.max_length:
            flags.append(f"output_exceeds_max_length:{len(text)}>{self.max_length}")
        lower = text.lower()
        fabrication_markers = [
            "emission factor of",
            "i calculate",
            "the measurement is",
            "according to my calculation",
        ]
        for marker in fabrication_markers:
            if marker in lower:
                flags.append(f"potential_fabrication:{marker}")
        return flags


class SafetyFilters:
    """Composed safety filters: injection detection, redaction, output validation."""

    def __init__(
        self,
        injection_detector: Optional[PromptInjectionDetector] = None,
        redactor: Optional[SensitiveInfoRedactor] = None,
        validator: Optional[OutputValidator] = None,
        block_patterns: Optional[Sequence[str]] = None,
    ) -> None:
        self.injection_detector = injection_detector or PromptInjectionDetector()
        self.redactor = redactor or SensitiveInfoRedactor()
        self.validator = validator or OutputValidator()
        self.block_patterns = list(block_patterns or [])

    def evaluate_input(self, text: str) -> SafetyVerdict:
        """Evaluate user input before forwarding to the provider."""
        flags: List[str] = []
        injection_flags = self.injection_detector.detect(text)
        if injection_flags:
            flags.extend(f"prompt_injection:{f}" for f in injection_flags)
        for pattern in self.block_patterns:
            if pattern.lower() in text.lower():
                flags.append(f"blocked_pattern:{pattern}")
        redacted = self.redactor.redact(text)
        if flags:
            return SafetyVerdict(
                allowed=False,
                reason="input failed safety checks",
                redacted_text=redacted,
                flags=flags,
            )
        return SafetyVerdict(
            allowed=True,
            reason="input passed safety checks",
            redacted_text=redacted,
            flags=[],
        )

    def evaluate_output(self, text: str) -> SafetyVerdict:
        """Evaluate assistant output before returning to the user."""
        flags = self.validator.validate(text)
        redacted = self.redactor.redact(text)
        if flags:
            return SafetyVerdict(
                allowed=False,
                reason="output failed safety checks",
                redacted_text=redacted,
                flags=flags,
            )
        return SafetyVerdict(
            allowed=True,
            reason="output passed safety checks",
            redacted_text=redacted,
            flags=[],
        )
