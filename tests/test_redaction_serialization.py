from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum

from agenttrace.config import RedactionConfig
from agenttrace.redaction import Redactor
from agenttrace.serialization import serialize


class Level(Enum):
    HIGH = "high"


@dataclass
class Example:
    when: datetime
    level: Level


def test_serialization_and_nested_field_redaction():
    value = serialize({
        "model": Example(datetime(2026, 1, 1, tzinfo=timezone.utc), Level.HIGH),
        "headers": {"authorization": "Bearer abcdefghijklmnop"},
        "customer": {"phone": "custom-value"},
    })
    clean = Redactor(RedactionConfig(field_paths=["$.customer.phone"])).redact_value(value)
    assert "custom-value" not in clean.content
    assert "abcdefghijklmnop" not in clean.content
    assert clean.redaction_count == 2


def test_unsupported_binary_is_not_expanded():
    value = serialize(b"secret bytes")
    assert "secret bytes" not in value.content
    assert value.serialization_error

