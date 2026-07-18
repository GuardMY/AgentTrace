# AgentTrace

AgentTrace is a local, offline diagnostics workbench for Python agent call chains.
It groups multiple turns into sessions, records actual span relationships, and
provides expanded and aggregated graph views through a bundled web interface.

```bash
pip install -e ".[dev]"
agenttrace ui
```

```python
from agenttrace import trace

trace.configure(project="example-agent")

@trace.tool(name="lookup")
def lookup(query: str) -> str:
    return f"result for {query}"

@trace.turn()
def chat(message: str) -> str:
    return lookup(message)

with trace.session("demo-session"):
    chat("find an order")
```

The default SQLite database is stored in the platform-specific user data
directory. No external requests, telemetry, fonts, or CDN assets are used.

完整中文教程：[AgentTrace 详细使用教程](docs/AgentTrace-使用教程.md)
