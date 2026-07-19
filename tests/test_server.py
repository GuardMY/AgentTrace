from __future__ import annotations

from fastapi.testclient import TestClient

from agenttrace.server import create_app


def test_api_contract_and_spa(configured_trace):
    trace = configured_trace

    @trace.tool(name="Lookup")
    def lookup(value: str):
        return {"value": value}

    @trace.turn(session_id="api-session")
    def chat(message: str):
        return lookup(message)

    chat("needle")
    app = create_app(storage=trace.storage, config=trace.config)
    with TestClient(app) as client:
        projects = client.get("/api/projects")
        assert projects.status_code == 200
        project_id = projects.json()["items"][0]["id"]
        sessions = client.get(f"/api/projects/{project_id}/sessions").json()
        assert sessions["items"][0]["id"] == "api-session"
        session = client.get("/api/sessions/api-session").json()
        turn_id = session["turns"][0]["id"]
        session_aggregated = client.get("/api/sessions/api-session/aggregated")
        assert session_aggregated.status_code == 200
        assert session_aggregated.json()["projection"] == "session_aggregated"
        expanded = client.get(f"/api/turns/{turn_id}/expanded").json()
        assert len(expanded["nodes"]) == 2
        span_id = expanded["nodes"][1]["span_id"]
        assert client.get(f"/api/spans/{span_id}").status_code == 200
        assert client.get("/api/search", params={"project_id": project_id, "query": "needle"}).status_code == 200
        assert client.patch("/api/sessions/api-session/pin", json={"pinned": True}).json()["pinned"] is True
        assert client.get("/").status_code == 200


def test_error_response_shape(configured_trace):
    app = create_app(storage=configured_trace.storage, config=configured_trace.config)
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/sessions/missing")
        assert response.status_code == 404
        body = response.json()
        assert set(body) == {"code", "message", "detail", "request_id"}
