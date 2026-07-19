from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone

import pytest

from agenttrace.api import TraceAPI


def test_multiturn_graph_logs_search_and_redaction(configured_trace):
    trace = configured_trace
    logging.getLogger("test.agent").setLevel(logging.INFO)

    @trace.task(name="Planner", node_key="planner")
    def planner(step: int):
        logging.getLogger("test.agent").info("planning step %s for user@example.com", step)
        return {"step": step}

    @trace.tool(name="Search", node_key="search")
    def search_tool(api_key: str):
        return f"found with {api_key}"

    @trace.turn()
    def chat(message: str):
        planner(1)
        search_tool("sk-secretkey12345678901234")
        planner(2)
        return "answer for 13800138000"

    with trace.session("session-123"):
        chat("contact user@example.com")
        chat("second turn")

    project = trace.storage.list_projects()[0]
    session = trace.storage.get_session("session-123")
    assert session is not None
    assert session["turn_count"] == 2
    assert session["status"] == "success"
    assert session["span_count"] == 8

    first_turn = session["turns"][0]
    expanded = trace.storage.get_turn_graph(first_turn["id"], "expanded")
    aggregated = trace.storage.get_turn_graph(first_turn["id"], "aggregated")
    assert len(expanded["nodes"]) == 4
    nodes = {node["logical_node_key"]: node for node in aggregated["nodes"]}
    assert nodes["planner"]["call_count"] == 2
    assert nodes["search"]["call_count"] == 1
    edges = {(edge["source"], edge["target"]) for edge in aggregated["edges"]}
    assert ("planner", "search") in edges
    assert ("search", "planner") in edges

    search_span = next(node for node in expanded["nodes"] if node["logical_node_key"] == "search")
    detail = trace.storage.get_span(search_span["span_id"])
    assert detail is not None
    assert "sk-secretkey" not in detail["input"]["content"]
    assert "[REDACTED]" in detail["input"]["content"]
    root = trace.storage.get_span(first_turn["root_span_id"])
    assert root is not None
    assert "13800138000" not in root["output"]["content"]

    planner_span = next(node for node in expanded["nodes"] if node["logical_node_key"] == "planner")
    logs = trace.storage.list_logs(planner_span["span_id"])
    assert logs["items"]
    assert "user@example.com" not in logs["items"][0]["message"]
    results = trace.storage.search(project_id=project["id"], query="planning")
    assert any(item["hit_type"] == "日志" for item in results["items"])


def test_session_aggregated_graph_connects_turn_boundaries(configured_trace):
    trace = configured_trace

    @trace.task(name="Await input", node_key="langgraph.await_input")
    def await_input():
        return None

    @trace.turn(name="User conversation turn", node_key="conversation.user_turn", session_id="session-aggregated")
    def chat(message: str):
        await_input()
        return message

    chat("first message")
    chat("second message")

    graph = trace.storage.get_session_aggregated_graph("session-aggregated")
    nodes = {node["logical_node_key"]: node for node in graph["nodes"]}
    edges = {(edge["source"], edge["target"], edge["relation"]): edge for edge in graph["edges"]}

    assert graph["projection"] == "session_aggregated"
    assert nodes["conversation.user_turn"]["call_count"] == 2
    assert nodes["langgraph.await_input"]["call_count"] == 2
    assert edges[("langgraph.await_input", "conversation.user_turn", "session")]["count"] == 1


def test_graph_cache_write_failure_rolls_back_and_returns_graph(configured_trace):
    trace = configured_trace

    @trace.turn(session_id="cache-failure")
    def chat():
        return "ok"

    chat()
    turn_id = trace.storage.get_session("cache-failure")["turns"][0]["id"]
    trace.storage._conn.execute(
        "CREATE TRIGGER fail_graph_cache_insert BEFORE INSERT ON graph_projection_cache "
        "BEGIN SELECT RAISE(ABORT, 'cache unavailable'); END"
    )
    trace.storage._conn.commit()

    graph = trace.storage.get_turn_graph(turn_id, "aggregated")

    assert graph["projection"] == "aggregated"
    assert trace.storage._conn.in_transaction is False


def test_exception_is_recorded_without_affecting_exception_semantics(configured_trace):
    trace = configured_trace

    @trace.tool(name="Failing tool")
    def fail():
        raise ValueError("Bearer abcdefghijklmnop secret")

    @trace.turn(session_id="error-session")
    def chat():
        fail()

    with pytest.raises(ValueError, match="Bearer"):
        chat()
    session = trace.storage.get_session("error-session")
    assert session and session["status"] == "error"
    graph = trace.storage.get_turn_graph(session["turns"][0]["id"], "expanded")
    failing = next(node for node in graph["nodes"] if node["kind"] == "tool")
    detail = trace.storage.get_span(failing["span_id"])
    assert detail and detail["status"] == "error"
    assert "abcdefghijklmnop" not in detail["error_message"]


def test_generator_completion_and_early_close(configured_trace):
    trace = configured_trace

    @trace.turn(session_id="stream-complete")
    def complete_stream():
        yield "a"
        yield "b"

    assert list(complete_stream()) == ["a", "b"]
    complete = trace.storage.get_session("stream-complete")
    detail = trace.storage.get_span(complete["turns"][0]["root_span_id"])
    assert detail["status"] == "ok"
    assert detail["output"]["content"] == "ab"
    assert detail["attributes"]["agenttrace.stream.chunk_count"] == 2

    @trace.turn(session_id="stream-incomplete")
    def incomplete_stream():
        yield "first"
        yield "second"

    stream = incomplete_stream()
    assert next(stream) == "first"
    stream.close()
    incomplete = trace.storage.get_session("stream-incomplete")
    assert incomplete["status"] == "incomplete"
    incomplete_detail = trace.storage.get_span(incomplete["turns"][0]["root_span_id"])
    assert incomplete_detail["attributes"]["agenttrace.stream.complete"] is False


@pytest.mark.asyncio
async def test_async_and_async_generator(configured_trace):
    trace = configured_trace

    @trace.tool(name="Async tool")
    async def tool(value: str):
        await asyncio.sleep(0)
        return value.upper()

    @trace.turn(session_id="async-session")
    async def chat():
        return await tool("ok")

    assert await chat() == "OK"

    @trace.turn(session_id="async-stream")
    async def stream():
        yield "x"
        await asyncio.sleep(0)
        yield "y"

    values = [item async for item in stream()]
    assert values == ["x", "y"]
    session = trace.storage.get_session("async-stream")
    detail = trace.storage.get_span(session["turns"][0]["root_span_id"])
    assert detail["output"]["content"] == "xy"
    assert detail["attributes"]["agenttrace.stream.complete"] is True


def test_short_chinese_search_uses_substring_fallback(configured_trace):
    trace = configured_trace

    @trace.turn(session_id="chinese-search")
    def chat(message: str):
        return "已找到订单"

    chat("查询订单")
    project_id = trace.storage.list_projects()[0]["id"]
    results = trace.storage.search(project_id=project_id, query="订单")
    assert results["items"]
    assert any("订单" in item["snippet"] for item in results["items"])


def test_retention_deletes_old_complete_sessions_but_keeps_pinned(configured_trace):
    trace = configured_trace

    @trace.turn(session_id=lambda name: name)
    def chat(name: str):
        return name

    chat("old-session")
    chat("pinned-session")
    trace.storage.set_pinned("pinned-session", True)
    old = (datetime.now(timezone.utc) - timedelta(days=60)).isoformat()
    trace.storage._conn.execute("UPDATE sessions SET started_at=? WHERE id IN ('old-session','pinned-session')", (old,))
    trace.storage._conn.commit()
    result = trace.storage.cleanup(max_age_days=30, max_storage=10**9, keep_pinned=True)
    assert result["deleted_count"] == 1
    assert trace.storage.get_session("old-session") is None
    assert trace.storage.get_session("pinned-session") is not None


def test_fail_open_storage_initialization():
    api = TraceAPI()
    api.configure(project="fail-open", storage="missing-plugin", strict_mode=False)

    @api.turn(session_id="no-storage")
    def business(value: str):
        return value.upper()

    assert business("still works") == "STILL WORKS"
    assert api.storage.storage_status()["degraded"] is True
    api._shutdown()


def test_log_event_id_deduplicates_across_capture_sources(configured_trace):
    trace = configured_trace

    @trace.turn(session_id="log-dedup")
    def chat():
        from agenttrace.logging.stdlib import capture_log

        common = {
            "level": "INFO",
            "logger_name": "test",
            "message": "same event",
            "fields": {},
            "exception": None,
            "event_key": "event-123",
        }
        capture_log(source="logging", **common)
        capture_log(source="structlog", **common)

    chat()
    session = trace.storage.get_session("log-dedup")
    root_span_id = session["turns"][0]["root_span_id"]
    logs = trace.storage.list_logs(root_span_id)
    assert len(logs["items"]) == 1
