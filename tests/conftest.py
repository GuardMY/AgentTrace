from __future__ import annotations

import pytest

from agenttrace.api import trace


@pytest.fixture
def configured_trace(tmp_path):
    trace.configure(project="test-agent", storage_url=str(tmp_path / "agenttrace.db"), strict_mode=True)
    yield trace
    trace._shutdown()

