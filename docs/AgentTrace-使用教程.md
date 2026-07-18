# AgentTrace 详细使用教程

本文档适用于 AgentTrace `0.1.0`，介绍如何在 Python Agent 应用中采集调用链，并使用本地 Web 工作台排查 Session、Turn、Span、输入输出、日志和异常。

AgentTrace 默认完全在本机运行：数据写入 SQLite，Web 服务只监听回环地址，前端资源随 Python 包分发，不依赖 CDN 或外部遥测服务。

## 目录

- 入门：[核心概念](#1-核心概念)、[环境要求](#2-环境要求)、[安装](#3-安装)、[五分钟快速开始](#4-五分钟快速开始)、[初始化与配置优先级](#5-初始化与配置优先级)
- SDK：[Session 与 Turn](#6-session-与-turn)、[节点装饰器](#7-节点装饰器)、[四种调用形态](#8-同步异步与流式调用)、[运行关系](#9-串行分支并行与循环)、[序列化](#10-输入输出序列化)、[脱敏](#11-脱敏)、[日志](#12-python-日志接入)、[自动识别与 OTel](#13-自动识别与-opentelemetry)
- 配置与启动：[TOML](#14-toml-配置)、[环境变量](#15-环境变量)、[SQLite](#16-sqlite-数据位置)、[启动 UI](#17-启动-web-工作台)
- Web 排查：[会话列表](#18-会话列表使用方法)、[全文搜索](#19-全文搜索)、[三栏工作台](#20-三栏排查工作台)、[节点详情](#21-节点详情)、[历史路径](#22-历史路径对比)、[保留策略](#23-保留策略与数据维护)
- 运维与开发：[状态语义](#24-异常取消与完整性状态)、[Fail-Open](#25-fail-open-与-strict-mode)、[上下文](#26-主动-flush-和当前上下文)、[HTTP API](#27-本地-http-api)、[演示](#28-运行仓库自带演示)、[测试与构建](#29-测试与构建)、[常见问题](#30-常见问题)、[接入检查表](#31-推荐接入检查表)

## 1. 核心概念

开始接入前，需要理解以下数据层级：

```text
Project
  └─ Session
      ├─ Turn 1 ─ Trace 1
      │   ├─ Agent Span
      │   ├─ Tool Span
      │   └─ LLM Span
      └─ Turn 2 ─ Trace 2
          └─ ...
```

| 概念 | 含义 |
| --- | --- |
| Project | 一个 Agent 项目，使用 `project` 配置隔离数据 |
| Session | 一次多轮会话，由稳定的 `session_id` 关联多个 Turn |
| Turn | 一次用户输入到最终输出，对应一条 Trace |
| Span | 一次真实函数或框架调用实例 |
| Logical Node | Aggregated 视图中的逻辑节点，由 `node_key` 决定是否合并 |
| Expanded | 展示每一次真实调用、父子层级、执行顺序和时间瀑布 |
| Aggregated | 在一个 Turn 内合并相同 `node_key`，展示调用次数、分支和循环 |

AgentTrace 只展示运行时真实发生过的调用，不会通过静态分析生成未执行路径。

## 2. 环境要求

- Python 3.10 或更高版本。
- Windows、macOS 或 Linux。
- 使用 Web 工作台时需要桌面浏览器，推荐宽度不低于 1280px。
- 运行时不需要 Node.js；Node.js 只用于修改前端源码后重新构建。

## 3. 安装

### 3.1 从 wheel 安装

仓库构建产物位于 `dist/`：

```bash
pip install dist/agenttrace-0.1.0-py3-none-any.whl
```

验证安装：

```bash
agenttrace --help
python -c "import agenttrace; print(agenttrace.__version__)"
```

### 3.2 开发模式安装

在仓库根目录执行：

```bash
pip install -e ".[dev]"
```

### 3.3 可选依赖

根据需要安装相应 extra：

```bash
pip install ".[openai]"
pip install ".[anthropic]"
pip install ".[otel]"
pip install ".[all]"
```

当前版本内建 OpenAI 和 Anthropic 的受控 SDK 包装，以及接收已有 OpenTelemetry Span 的 Processor。PostgreSQL、ClickHouse、OTLP 出口和 LangChain/LangGraph 内建回调仍是扩展范围，安装对应驱动不等于已经启用完整 QueryBackend。

## 4. 五分钟快速开始

新建 `quickstart.py`：

```python
from agenttrace import trace


trace.configure(
    project="quickstart-agent",
)


@trace.tool(name="Order lookup", node_key="order-lookup")
def lookup_order(order_id: str) -> dict[str, str]:
    return {"order_id": order_id, "status": "shipped"}


@trace.llm(name="Answer model", node_key="answer-model")
def answer(order: dict[str, str]) -> str:
    return f"Order {order['order_id']} is {order['status']}"


@trace.turn()
@trace.agent(name="Customer service", node_key="customer-service")
def chat(message: str) -> str:
    order = lookup_order("A-1042")
    return answer(order)


with trace.session("quickstart-session"):
    print(chat("Where is my order?"))
    print(chat("Please check it again"))
```

运行采集程序：

```bash
python quickstart.py
```

启动工作台：

```bash
agenttrace ui
```

默认打开 `http://127.0.0.1:4319`。如果 4319 已被占用，CLI 会尝试后续可用端口，实际地址以终端输出为准。

进入 `quickstart-session` 后应看到：

- 两个 Turn。
- 每个 Turn 包含 `chat`、`Customer service`、`Order lookup` 和 `Answer model`。
- Expanded 展示两轮各自的实际调用实例。
- Aggregated 在每个 Turn 内按 `node_key` 聚合。
- 点击任一节点后，Expanded、Aggregated、详情栏和底部导航同步选择。

## 5. 初始化与配置优先级

推荐在应用启动阶段、定义或调用被装饰函数之前执行一次 `trace.configure()`：

```python
from agenttrace import trace

trace.configure(
    project="customer-service-agent",
    storage="sqlite",
    capture_input=True,
    capture_output=True,
    strict_mode=False,
)
```

配置优先级从高到低为：

1. `trace.configure()` 的参数。
2. 环境变量。
3. TOML 配置文件。
4. 内建默认值。

再次调用 `trace.configure()` 会关闭当前 Recorder 和数据库连接，然后按新配置重新初始化。不要在正在执行的 Turn 中切换配置。

## 6. Session 与 Turn

### 6.1 自动创建 Session

没有传入 `session_id`、外层也没有 Session 上下文时，`@trace.turn()` 会自动生成 UUIDv7 Session ID：

```python
@trace.turn()
def chat(message: str) -> str:
    return message.upper()

chat("hello")
```

这种方式适合单轮调用。多轮会话应显式复用 Session ID。

### 6.2 使用 Session 上下文

```python
with trace.session() as session:
    first = chat("first question")
    second = chat("follow-up question")

print(session.id)
```

也可以传入业务已有的会话标识：

```python
with trace.session("conversation-2026-001"):
    chat("first question")
    chat("second question")
```

同一个 Session 上下文中的每次 `@trace.turn()` 调用都会创建独立 Turn 和独立 Trace。

### 6.3 从函数参数解析 Session ID

适合 Web 请求对象或业务 DTO：

```python
from dataclasses import dataclass


@dataclass
class ChatRequest:
    session_id: str
    message: str


@trace.turn(session_id=lambda request: request.session_id)
def chat(request: ChatRequest) -> str:
    return request.message.upper()
```

解析函数会以与原函数相同的 `args` 和 `kwargs` 调用，因此参数签名必须兼容。

### 6.4 装饰器顺序

Turn 必须包在业务节点外层：

```python
@trace.turn()
@trace.agent(name="Support agent")
def chat(message: str) -> str:
    ...
```

Python 装饰器从下向上应用。上面的执行关系是 `Turn -> Agent -> 函数体中的子节点`。

## 7. 节点装饰器

当前公开的节点类型如下：

```python
@trace.agent(...)
@trace.chain(...)
@trace.llm(...)
@trace.tool(...)
@trace.retriever(...)
@trace.handoff(...)
@trace.guardrail(...)
@trace.task(...)
@trace.node(kind="custom", ...)
```

所有装饰器都支持以下通用参数：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `name` | `str` | UI 中显示的节点名称，默认使用函数名 |
| `node_key` | `str` | Aggregated 聚合键；不传时使用模块名和限定函数名 |
| `capture_input` | `bool` | 是否采集调用参数；默认继承全局配置 |
| `capture_output` | `bool` | 是否采集返回值；默认继承全局配置 |
| `tags` | `list[str]` | 写入 `agenttrace.tags` 属性 |
| `attributes` | `dict` | 附加 Span 属性 |

完整示例：

```python
@trace.tool(
    name="Search orders",
    node_key="orders.search",
    capture_input=True,
    capture_output=True,
    tags=["orders", "read-only"],
    attributes={"domain": "commerce", "owner": "fulfillment"},
)
def search_orders(customer_id: str) -> list[dict[str, str]]:
    return []
```

`node_key` 只控制逻辑节点合并，不声明流程边。父子边、顺序前驱、分支和循环全部来自真实运行记录。

### 7.1 如何选择 node_key

建议使用稳定、与代码重构相对解耦的业务标识：

```python
@trace.task(name="Planner", node_key="support.planner")
def plan(...):
    ...
```

同一 Turn 内多次调用上面的 `plan()`：

- Expanded 中保留多个 Planner 实例。
- Aggregated 中合并成 `Planner x N`。
- 节点详情始终展示某个真实实例，不生成虚构的合并输入输出。

不同 Turn 即使使用相同 `node_key`，也不会合并成同一个节点。

### 7.2 关闭敏感节点的输入输出采集

```python
@trace.tool(
    name="Password verification",
    capture_input=False,
    capture_output=False,
)
def verify_password(username: str, password: str) -> bool:
    ...
```

脱敏是最后一道保护。对于明确不需要排查的高敏感数据，优先关闭采集。

## 8. 同步、异步与流式调用

### 8.1 同步函数

```python
@trace.tool(name="Lookup")
def lookup(query: str) -> str:
    return f"result: {query}"
```

Span 在函数进入时开始，在函数返回或抛出异常时结束。

### 8.2 异步函数

```python
import asyncio


@trace.tool(name="Async lookup")
async def lookup(query: str) -> str:
    await asyncio.sleep(0.01)
    return f"result: {query}"
```

AgentTrace 使用 `contextvars` 跨 `await` 传播 Session、Turn 和 Span 上下文。

### 8.3 同步生成器

```python
@trace.llm(name="Streaming model")
def stream_answer(prompt: str):
    yield "first "
    yield "second "
    yield "third"


for chunk in stream_answer("hello"):
    print(chunk, end="")
```

生成器 Span 从第一次迭代开始，而不是创建生成器对象时开始。正常耗尽后：

- 输出保存为合并后的字符串；非字符串 Chunk 保存为列表。
- `agenttrace.stream.chunk_count` 记录 Chunk 数。
- `agenttrace.stream.complete` 为 `true`。

提前结束时建议显式关闭：

```python
stream = stream_answer("hello")
print(next(stream))
stream.close()
```

此时 Span 状态为 `incomplete`，已产生的 Chunk 仍会保存，停止原因记录为 `caller_closed`。

### 8.4 异步生成器

```python
import asyncio


@trace.llm(name="Async streaming model")
async def stream_answer(prompt: str):
    yield "first "
    await asyncio.sleep(0.01)
    yield "second"


async def main():
    async for chunk in stream_answer("hello"):
        print(chunk, end="")


asyncio.run(main())
```

提前停止时调用 `await stream.aclose()`。任务取消会记录为 `cancelled`，其他迭代异常记录为 `error`。

## 9. 串行、分支、并行与循环

### 9.1 串行与循环

```python
@trace.task(name="Planner", node_key="planner")
def planner(attempt: int):
    return attempt


@trace.tool(name="Search", node_key="search")
def search():
    return []


@trace.turn(session_id="loop-demo")
def run():
    planner(1)
    search()
    planner(2)
    search()
    planner(3)
```

Expanded 会显示 5 个独立业务实例；Aggregated 会显示 Planner 和 Search 的实际调用次数，并根据顺序前驱形成往返循环边。

### 9.2 asyncio 并行

`contextvars` 会自动复制到新建的 asyncio Task：

```python
import asyncio


@trace.tool(name="Search orders")
async def search_orders():
    ...


@trace.retriever(name="Search policy")
async def search_policy():
    ...


@trace.turn(session_id="parallel-async")
async def chat():
    orders, policy = await asyncio.gather(
        search_orders(),
        search_policy(),
    )
    return orders, policy
```

两个节点具有相同父节点，时间瀑布中会显示重叠区间。

### 9.3 线程池并行

线程不会自动继承 `contextvars`，需要使用 `copy_context_call()`：

```python
from concurrent.futures import ThreadPoolExecutor

from agenttrace.context import copy_context_call


@trace.turn(session_id="parallel-thread")
def chat():
    with ThreadPoolExecutor(max_workers=2) as executor:
        first = executor.submit(copy_context_call(search_orders))
        second = executor.submit(copy_context_call(search_policy))
        return first.result(), second.result()
```

不要写成 `executor.submit(search_orders)`，否则工作线程中没有活动 AgentTrace 上下文，该调用无法挂到当前 Turn 下。

## 10. 输入输出序列化

默认支持：

- `str`、`int`、`float`、`bool`、`None`。
- `list`、`tuple`、`set`、`dict`。
- dataclass。
- Pydantic Model。
- `Enum`。
- `datetime`、`date`、`time`。
- `UUID`。

不能安全序列化的对象不会阻断业务。AgentTrace 会保存 Python 类型、最长 1000 字符的安全 `repr` 和 `serialization_error` 标志。

二进制数据只记录类型和长度，不保存原始字节：

```python
@trace.tool(name="Binary parser")
def parse_binary(content: bytes):
    ...
```

不要依赖 AgentTrace 保存图片、音频、文件内容或其他二进制 Payload。

## 11. 脱敏

脱敏发生在 Payload、日志和异常进入存储及搜索索引之前。AgentTrace 不保存可逆映射。

### 11.1 默认规则

默认敏感字段包括：

- `authorization`、`proxy-authorization`。
- `api_key`、`apikey`。
- `access_token`、`refresh_token`、`id_token`。
- `password`、`passwd`、`secret`。
- `cookie`、`set-cookie`。
- `private_key`、`client_secret`。

默认内容规则包括 Bearer Token、常见 API Key、JWT、邮箱、中国大陆手机号和身份证号、银行卡号候选以及 URL 中的敏感查询参数。

### 11.2 自定义字段路径和正则

```python
from agenttrace import trace


trace.configure(
    project="secure-agent",
    redaction={
        "enabled": True,
        "field_paths": [
            "$.customer.phone",
            "$.headers.authorization",
        ],
        "patterns": [
            r"internal-ticket-\d+",
        ],
    },
)
```

字段路径使用 `$.` 开头的点路径。当前版本针对精确字段路径匹配，不支持通配符表达式。

### 11.3 自定义脱敏函数

自定义函数只能通过 Python 配置传入：

```python
def redact_customer_data(value):
    if isinstance(value, dict) and "customer_name" in value:
        value = dict(value)
        value["customer_name"] = "[CUSTOMER]"
    return value


trace.configure(
    project="secure-agent",
    redaction={
        "redactors": [redact_customer_data],
    },
)
```

自定义函数接收已完成默认规则处理的字符串或 JSON 兼容对象，并返回替换后的内容。

### 11.4 验证脱敏结果

建议在测试环境使用 `strict_mode=True`，写入包含测试密钥的样例，然后同时检查：

1. 节点输入和输出详情中不存在原值。
2. 日志和异常中不存在原值。
3. 全文搜索无法搜索到原值。
4. Payload 显示“已脱敏 N 处”。

默认规则不能替代业务合规审查。业务专有敏感字段应使用字段路径、自定义正则或直接关闭采集。

## 12. Python 日志接入

只有活动 AgentTrace Span 中产生的日志才会进入节点详情。无 Turn/Span 上下文的启动日志不会被采集。

### 12.1 标准 logging

AgentTrace 添加独立 Handler，不删除或替换现有 Handler。先配置应用日志，再初始化 AgentTrace：

```python
import logging

from agenttrace import trace


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)

trace.configure(
    project="logging-demo",
)


@trace.tool(name="Search")
def search(query: str):
    logging.getLogger("app.search").info("searching for %s", query)
    return []
```

如果先调用 `trace.configure()` 再调用无 `force=True` 的 `logging.basicConfig()`，Python 会发现根 Logger 已有 Handler，从而忽略后续 `basicConfig()`。这不会影响 AgentTrace 采集，但可能导致预期的控制台格式或级别没有生效。

AgentTrace 不修改 Logger 自身级别。某个 Logger 的有效级别高于 `INFO` 时，INFO 日志会在到达 AgentTrace Handler 前被 Python 过滤。

### 12.2 structlog

安装依赖：

```bash
pip install structlog
```

接入 Processor：

```python
import structlog

from agenttrace.logging import structlog_processor


structlog.configure(
    processors=[
        structlog_processor,
        structlog.processors.JSONRenderer(),
    ],
)
```

Processor 会复制事件到 AgentTrace，并原样返回 `event_dict`，不会中断后续 Processor 链。

### 12.3 loguru

```bash
pip install loguru
```

```python
from loguru import logger

from agenttrace.logging import loguru_sink


logger.add(loguru_sink)
```

### 12.4 避免重复日志

如果 structlog 或 loguru 最终又桥接到标准 logging，同一事件可能经过两条采集路径。推荐选择一个主要入口，或在配置中关闭标准 logging 捕获：

```python
trace.configure(
    project="structured-logging-agent",
    stdlib_logging=False,
)
```

也可以在事件中提供稳定的 `agenttrace_event_id`，AgentTrace 会利用事件键避免重复写入。

## 13. 自动识别与 OpenTelemetry

### 13.1 OpenAI

```bash
pip install ".[openai]"
```

```python
trace.configure(
    project="openai-agent",
    auto_instrument=["openai"],
)
```

当前适配器包装 Chat Completions 和 Responses 的同步、异步 `create()` 方法。建议仍使用显式装饰器标记业务 Agent、Turn 和 Tool；自动识别无法可靠推断 Session 或 Turn 边界。

### 13.2 Anthropic

```bash
pip install ".[anthropic]"
```

```python
trace.configure(
    project="anthropic-agent",
    auto_instrument=["anthropic"],
)
```

当前适配器包装 Messages 的同步和异步 `create()` 方法。

### 13.3 OpenTelemetry Processor

```bash
pip install ".[otel]"
```

安装 OpenTelemetry SDK 后，`trace.configure()` 会尝试：

1. 复用现有全局 TracerProvider。
2. 如果 Provider 支持，附加 AgentTrace 自己的 SpanProcessor。
3. 接收活动 Turn 中由其他 Instrumentor 产生的 Span。

AgentTrace 不覆盖已有 Provider。当前版本没有内建 OTLP Exporter；安装 `[otel]` 只启用 Provider/Processor 共存能力。

### 13.4 自动识别的边界

- 装饰器是业务语义和 Session/Turn 边界的权威来源。
- 自动适配器不兼容时，非 strict 模式会记录内部警告并关闭适配，不影响业务。
- `strict_mode=True` 时，适配器初始化错误会显式抛出。
- OpenAI/Anthropic 流对象的完整生命周期应优先使用显式生成器装饰器封装，避免仅记录“返回流对象”的瞬间。

## 14. TOML 配置

AgentTrace 默认查找平台数据目录中的 `config.toml`。也可以通过 `config_path` 或 `AGENTTRACE_CONFIG` 指定。

完整示例：

```toml
[agenttrace]
project = "customer-service-agent"
storage = "sqlite"
storage_url = ""
capture_input = true
capture_output = true
strict_mode = false

[instrumentation]
enabled = ["openai", "anthropic"]

[logging]
stdlib = true
minimum_level = "INFO"

[redaction]
enabled = true
field_paths = ["$.customer.phone", "$.headers.authorization"]
patterns = ["internal-ticket-\\d+"]

[retention]
max_age_days = 30
max_storage = "2GB"
keep_pinned = true
cleanup_target_ratio = 0.8

[ui]
host = "127.0.0.1"
port = 4319
open_browser = true
```

指定配置文件：

```python
trace.configure(config_path="./agenttrace.toml")
```

```bash
agenttrace ui --config ./agenttrace.toml
```

Python 参数可以覆盖 TOML：

```python
trace.configure(
    config_path="./agenttrace.toml",
    project="test-project",
    retention={
        "max_age_days": 7,
        "max_storage": 512 * 1024 * 1024,
    },
)
```

通过 Python 传入 `max_storage` 时使用字节整数；TOML 和环境变量支持 `KB`、`MB`、`GB`、`TB`。

## 15. 环境变量

| 环境变量 | 示例 | 说明 |
| --- | --- | --- |
| `AGENTTRACE_CONFIG` | `/etc/agenttrace.toml` | TOML 配置路径 |
| `AGENTTRACE_PROJECT` | `customer-service-agent` | Project 名称 |
| `AGENTTRACE_STORAGE` | `sqlite` | 存储类型 |
| `AGENTTRACE_STORAGE_URL` | `sqlite:///data/agenttrace.db` | SQLite 文件路径 |
| `AGENTTRACE_CAPTURE_INPUT` | `true` | 全局输入采集 |
| `AGENTTRACE_CAPTURE_OUTPUT` | `true` | 全局输出采集 |
| `AGENTTRACE_AUTO_INSTRUMENT` | `openai,anthropic` | 自动适配器列表 |
| `AGENTTRACE_RETENTION_DAYS` | `30` | 保留天数 |
| `AGENTTRACE_MAX_STORAGE` | `2GB` | 最大存储容量 |
| `AGENTTRACE_UI_PORT` | `4319` | UI 首选端口 |

布尔值支持 `1`、`true`、`yes`、`on`，其他值按 false 处理。

Windows PowerShell 示例：

```powershell
$env:AGENTTRACE_PROJECT = "customer-service-agent"
$env:AGENTTRACE_STORAGE_URL = "H:\data\agenttrace.db"
python app.py
agenttrace ui --no-open
```

Linux/macOS 示例：

```bash
export AGENTTRACE_PROJECT=customer-service-agent
export AGENTTRACE_STORAGE_URL="$HOME/.local/share/agenttrace/custom.db"
python app.py
agenttrace ui --no-open
```

## 16. SQLite 数据位置

未指定 `storage_url` 时，AgentTrace 使用 `platformdirs` 解析系统数据目录，常见位置为：

```text
Windows: %LOCALAPPDATA%\AgentTrace\agenttrace.db
macOS:   ~/Library/Application Support/AgentTrace/agenttrace.db
Linux:   ~/.local/share/AgentTrace/agenttrace.db
```

实际路径以以下命令输出为准：

```bash
agenttrace ui --no-open
```

使用自定义路径：

```python
trace.configure(
    project="my-agent",
    storage_url="sqlite:///H:/agenttrace-data/agenttrace.db",  # Windows
)
```

```python
trace.configure(
    project="my-agent",
    storage_url="sqlite:////var/lib/agenttrace/agenttrace.db",  # Linux absolute path
)
```

也可以直接传递普通文件路径：

```python
trace.configure(storage_url="./local-data/agenttrace.db")
```

采集程序和 Web UI 必须指向同一个数据库文件。

## 17. 启动 Web 工作台

### 17.1 默认启动

```bash
agenttrace ui
```

### 17.2 指定端口

```bash
agenttrace ui --port 4320
```

端口被占用时会继续尝试后续端口。

### 17.3 不打开浏览器

```bash
agenttrace ui --no-open
```

适合无桌面 Linux 或已经打开浏览器的场景。

### 17.4 指定数据库

```bash
agenttrace ui \
  --storage sqlite:///H:/agenttrace-data/agenttrace.db \
  --no-open
```

### 17.5 监听地址限制

当前版本只接受：

- `127.0.0.1`
- `localhost`
- `::1`

传入局域网地址或 `0.0.0.0` 会拒绝启动。这是本地只读排查工具的安全边界。

## 18. 会话列表使用方法

启动后首先进入会话列表。

### 18.1 项目切换

顶部项目选择器对应 `trace.configure(project=...)`。切换项目后，会话、搜索和统计都会切换到对应 Project。

### 18.2 会话字段

| 字段 | 说明 |
| --- | --- |
| 会话 | 第一条字符串输入生成的标题 |
| Session ID | 会话稳定标识，可复制 |
| 开始时间 | 第一轮开始时间 |
| 最近活动 | 最后一轮结束时间 |
| Turn | 会话轮次数 |
| Span | 实际 Span 总数 |
| 状态 | 成功、部分失败、失败或不完整 |
| 错误 | 错误 Span 数量 |
| 耗时 | Session 首尾时间差 |
| 固定 | 固定后自动清理不会删除 |

### 18.3 筛选

当前 UI 支持：

- 标题或 Session ID 搜索。
- 状态筛选。
- 只显示包含错误的会话。
- 只显示固定会话。

筛选不会修改底层数据。

## 19. 全文搜索

点击顶部搜索入口，可以搜索脱敏后的：

- 用户输入和最终输出。
- 节点名称、节点输入和节点输出。
- 日志正文、结构化字段和日志异常。
- Span 异常类型、消息和 Stack Trace。

搜索结果会标记命中类型，例如“用户输入”“节点输出”“日志”或“异常”。点击结果后会进入相应 Session、Turn，并定位真实 Span。

SQLite 优先使用 FTS5 trigram Tokenizer，支持中英文子串。对于少于 3 个字符的搜索词，系统会自动降级为 `LIKE` 查询，因此“订单”等两个汉字也可以命中，但大数据量下会比 trigram 搜索慢。

搜索索引只保存脱敏后的内容，无法通过搜索还原被替换的原值。

## 20. 三栏排查工作台

工作台由 Expanded、Aggregated、节点详情和底部节点导航组成。三栏分隔线可以拖动，宽度保存在浏览器 Local Storage。

### 20.1 Turn 范围

- “全部轮次”按 Turn 分区显示当前 Session。
- 选择具体 Turn 后，只展示该 Turn 的调用链和逻辑图。
- 历史路径对比只在具体 Turn 范围下启用。

### 20.2 Expanded

Expanded 展示每一个真实 Span：

- 节点图标、名称和类型。
- 父子缩进。
- 节点耗时。
- 错误状态。
- 与树行严格对齐的时间瀑布。

可用操作：

- 展开或折叠子树。
- 按节点名称搜索。
- 只显示错误节点。
- 定位当前节点。
- 点击瀑布行切换详情。

列表使用虚拟化；即使 Turn 包含数千个 Span，也只创建可视区域附近的 DOM 行。

### 20.3 Aggregated

Aggregated 只合并当前 Turn 内 `logical_node_key` 相同的 Span：

- 节点标签 `x N` 表示调用次数。
- 边表示真实调用层级或顺序转移。
- 分叉来自相同父节点下的实际分支。
- 返回已出现逻辑节点时形成循环。
- 不会显示没有执行过的 Tool 或 Agent。

操作方式：

- 滚轮缩放。
- 拖动画布平移。
- 点击逻辑节点选择其第一个真实 Span 实例。

### 20.4 四处联动

从 Expanded 选择 Span 后：

1. Expanded 行和瀑布条高亮。
2. Aggregated 高亮对应逻辑节点。
3. 详情栏读取该 Span。
4. 底部导航定位该实例。

从 Aggregated 选择逻辑节点后，底部导航只显示这个逻辑节点在当前 Turn 的全部真实实例。切换实例时，详情和 Expanded 定位同步变化。

## 21. 节点详情

### 21.1 概览

展示：

- 名称、类型、状态和逻辑键。
- Span ID、Trace ID、Turn ID、Session ID。
- 开始、结束和耗时。
- 父节点和前驱节点。
- 日志数量。

关系按钮可以跳转到父节点或前驱节点。

### 21.2 输入与输出

- 文本按原文显示。
- JSON 默认格式化显示。
- 可以切换原始视图和格式化视图。
- 已脱敏内容显示命中数量。
- 输出页额外显示流是否完整、Chunk 数和提前停止原因。

### 21.3 日志

- 按 Level 筛选。
- 在当前节点日志中搜索。
- 查看时间、Logger、正文和结构化字段。

### 21.4 异常

展示异常类型、脱敏后的消息、Stack Trace、发生时间和 Span 结束状态。

### 21.5 元数据

展示 Span Attributes、OpenTelemetry Resource 和 Instrumentation Scope。

## 22. 历史路径对比

历史路径默认关闭。使用步骤：

1. 在工作台选择一个具体 Turn，不要停留在“全部轮次”。
2. 点击“历史路径关闭”。
3. 勾选一个或多个同 Project 的历史 Session。
4. 点击“完成”。

对比结果：

- 当前路径保持正常实线和类型颜色。
- 历史存在、当前不存在的节点和边使用灰色虚线。
- 当前和历史都存在的节点可带历史调用次数摘要。
- 点击纯历史节点不会改变当前 Span 和详情内容。

历史对比只使用用户明确选择的 Session，不会自动混合项目全部历史。

## 23. 保留策略与数据维护

默认策略：

```toml
[retention]
max_age_days = 30
max_storage = "2GB"
keep_pinned = true
cleanup_target_ratio = 0.8
```

规则如下：

1. 超过 30 天或超过 2GB，任一条件触发清理。
2. 按最旧的完整 Session 删除，不拆分 Session 内部数据。
3. 固定 Session 不参与自动清理。
4. 容量触发后清理到上限的 80%。
5. UI 启动和 Turn 批量写入完成后检查，不启动常驻清理线程。

设置页可以查看：

- SQLite 文件路径和占用。
- Project、Session、Turn、Span、Log 数量。
- 最早和最近数据时间。
- FTS Tokenizer。
- 最近一次清理时间与删除数量。

“立即执行清理”应用当前保留规则。“清空全部数据”会删除当前数据库中的全部项目和调用链，无法撤销。

## 24. 异常、取消与完整性状态

| 状态 | 含义 |
| --- | --- |
| `ok` / `success` | 正常完成 |
| `error` | 函数或迭代过程抛出异常 |
| `partial_error` | Session 中部分 Turn 失败、部分成功 |
| `incomplete` | 流提前关闭、采集不完整或 Span 未正常结束 |
| `cancelled` | 异步任务取消 |
| `unset` | Span 已开始但尚未正常结束 |

AgentTrace 捕获异常后会原样重新抛出，不改变业务异常类型和控制流：

```python
@trace.tool(name="Failing tool")
def fail():
    raise ValueError("invalid input")


try:
    fail()
except ValueError:
    # 业务仍按原逻辑处理
    pass
```

## 25. Fail-Open 与 Strict Mode

### 25.1 默认 Fail-Open

`strict_mode=False` 时：

- 普通写入或序列化错误不会替代业务函数返回。
- 存储初始化失败时退化为 No-op 采集。
- 自动适配器不兼容时关闭该适配器。

此时业务仍可运行，但 UI 中可能没有本次数据。应检查 AgentTrace 内部诊断日志。

### 25.2 测试环境使用 Strict Mode

```python
trace.configure(
    project="agent-tests",
    strict_mode=True,
)
```

Strict Mode 会让存储、序列化、flush 或适配器初始化错误显式失败，适合 CI 和接入测试，不建议作为业务默认配置。

## 26. 主动 flush 和当前上下文

Turn 正常完成后会自动 flush。需要在测试或进程边界主动等待写入时：

```python
trace.flush(timeout=5.0)
```

在活动节点中可以读取关联标识：

```python
@trace.tool(name="Inspect context")
def inspect_context():
    context = trace.context()
    print(context)
    # {
    #   "project_id": "...",
    #   "session_id": "...",
    #   "turn_id": "...",
    #   "trace_id": "...",
    #   "span_id": "...",
    # }
```

无活动 Span 时 `trace.context()` 返回空字典。

## 27. 本地 HTTP API

Web UI 使用以下本地接口：

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/projects` | 项目列表 |
| GET | `/api/projects/{project_id}/sessions` | 会话列表与筛选 |
| GET | `/api/sessions/{session_id}` | Session 概览和 Turn |
| PATCH | `/api/sessions/{session_id}/pin` | 固定或取消固定 |
| DELETE | `/api/sessions/{session_id}` | 删除完整 Session |
| GET | `/api/sessions/{session_id}/turns` | Turn 列表 |
| GET | `/api/turns/{turn_id}/expanded` | Expanded 投影 |
| GET | `/api/turns/{turn_id}/aggregated` | Aggregated 投影 |
| POST | `/api/turns/{turn_id}/history-comparison` | 历史路径对比 |
| GET | `/api/spans/{span_id}` | Span 详情和 Payload |
| GET | `/api/spans/{span_id}/logs` | Span 日志 |
| GET | `/api/search` | 全文搜索 |
| GET | `/api/storage/status` | 存储状态 |
| POST | `/api/storage/cleanup` | 执行清理 |
| DELETE | `/api/storage/all` | 清空全部数据 |

示例：

```bash
curl http://127.0.0.1:4319/api/projects
```

错误响应格式：

```json
{
  "code": "NOT_FOUND",
  "message": "会话不存在",
  "detail": {},
  "request_id": "..."
}
```

API 仅设计为本机使用，没有登录、RBAC 或远程访问控制。不要通过反向代理公开到不受信网络。

## 28. 运行仓库自带演示

仓库包含 `examples/demo.py`，演示：

- 两轮 Session。
- Agent、Planner、Tool、Retriever 和 LLM。
- 线程池并行及上下文复制。
- 标准 logging 关联。
- Planner 重复调用和 Aggregated 合并。

执行：

```bash
python examples/demo.py
agenttrace ui
```

指定临时数据库：

```powershell
$env:AGENTTRACE_STORAGE_URL = "H:\code\AgentTrace\.tmp\demo.db"
python examples\demo.py
agenttrace ui --storage sqlite:///H:/code/AgentTrace/.tmp/demo.db
```

## 29. 测试与构建

### 29.1 Python 测试

```bash
python -m pytest -q
```

### 29.2 静态检查

```bash
ruff check agenttrace tests examples
python -m compileall -q agenttrace
```

### 29.3 前端构建

修改 `web/src` 后：

```bash
cd web
npm install
npm run build
```

构建产物会写入 `agenttrace/web/static`，运行时不需要 Node.js。

### 29.4 浏览器测试

先启动包含演示数据的本地服务，再执行：

```bash
cd web
npm run test:e2e
```

Playwright 配置覆盖 1280、1440 和 1920 三种桌面宽度，并检查 Canvas、瀑布、面板溢出和节点联动。

### 29.5 构建分发包

```bash
python -m build
```

产物位于：

```text
dist/agenttrace-0.1.0-py3-none-any.whl
dist/agenttrace-0.1.0.tar.gz
```

## 30. 常见问题

### 30.1 UI 中没有会话

依次检查：

1. 入口函数是否使用了 `@trace.turn()`。
2. 被装饰函数是否真正执行；生成器必须至少迭代一次。
3. 采集程序与 `agenttrace ui` 是否使用相同 SQLite 路径。
4. 顶部是否选择了正确 Project。
5. Turn 是否已经完成；V1 不实时推送进行中链路。
6. 点击顶部刷新按钮。
7. 是否发生 Fail-Open 降级；测试环境可开启 `strict_mode=True` 定位。

### 30.2 多轮调用被拆成多个 Session

每次 Turn 都没有显式 Session 上下文时，会自动生成新的 Session ID。使用：

```python
with trace.session("stable-session-id"):
    chat("first")
    chat("second")
```

或为 `@trace.turn(session_id=...)` 提供固定值或解析函数。

### 30.3 日志没有出现在节点详情

检查：

- 日志是否在被装饰函数的活动 Span 中产生。
- Logger 有效级别是否允许该日志通过。
- 是否已执行 `trace.configure()` 安装标准 Handler。
- structlog Processor 或 loguru Sink 是否已经注册。
- 是否因为同时桥接多种日志框架而被去重。

### 30.4 Aggregated 中没有代码里定义的某条分支

这是预期行为。Aggregated 只显示当前日志中实际执行过的节点和边，不显示潜在或未执行路径。可以手动开启历史 Session 对比查看历史实际路径。

### 30.5 两个同名节点没有合并

Aggregated 使用 `node_key`，不是显示名称。给需要合并的调用设置相同稳定键：

```python
@trace.tool(name="Search", node_key="orders.search")
```

不同 Turn 之间仍不会合并。

### 30.6 不同节点被错误合并

检查是否复用了过于宽泛的 `node_key`。不同业务语义必须使用不同键，例如：

```text
orders.search
policy.search
customer.search
```

### 30.7 流式 Span 一直不完整

- 正常消费完整个生成器。
- 提前停止时显式 `close()` 或 `aclose()`。
- 不要只创建生成器而从不迭代；Span 会从第一次迭代开始。
- 检查是否发生任务取消或超时。

### 30.8 线程池中的节点没有关联到 Turn

使用 `copy_context_call()` 包装提交函数：

```python
executor.submit(copy_context_call(tool, argument))
```

### 30.9 端口不是 4319

首选端口被占用时，CLI 会自动选择后续可用端口。查看终端中的 `AgentTrace: http://...` 输出。

### 30.10 数据库增长过快

- 缩短 `max_age_days`。
- 降低 `max_storage`。
- 对大 Payload 节点关闭 `capture_input` 或 `capture_output`。
- 只固定确实需要长期保留的 Session。
- 在设置页执行清理。

### 30.11 搜索较慢

设置页检查 FTS Tokenizer：

- `trigram`：中英文子串搜索性能最佳。
- `unicode61`：完整词搜索可用，子串能力有限时会降级。
- 少于 3 个字符的查询会使用普通 `LIKE`，数据量大时应尽量增加搜索词长度。

### 30.12 如何安全删除数据

- 删除单个 Session：通过 HTTP API 或会话维护操作，关联 Turn、Span、Payload、日志、图缓存和索引会一起删除。
- 自动清理：按完整 Session 删除，固定 Session 保留。
- 清空全部：设置页二次确认后执行，无法恢复。

不要在 AgentTrace 运行期间直接删除 SQLite 的 `-wal` 或 `-shm` 文件。

## 31. 推荐接入检查表

完成接入后逐项验证：

- [ ] 应用启动时只调用一次 `trace.configure()`。
- [ ] 每个用户入口有 `@trace.turn()`。
- [ ] 多轮会话复用稳定 `session_id`。
- [ ] Agent、Tool、LLM、Retriever 等关键节点有正确装饰器。
- [ ] 重复逻辑节点使用稳定 `node_key`。
- [ ] 高敏节点关闭不必要的输入输出采集。
- [ ] 业务敏感字段配置了自定义脱敏规则。
- [ ] logging/structlog/loguru 只选择必要的采集路径。
- [ ] asyncio 并行链路正确，线程池使用 `copy_context_call()`。
- [ ] 流式调用正常耗尽或显式关闭。
- [ ] 采集程序和 UI 使用同一数据库路径。
- [ ] 测试环境开启 `strict_mode=True` 并验证异常场景。
- [ ] UI 中能看到多轮、循环、并行、日志、异常和脱敏标记。
- [ ] 设置页的保留策略符合本地容量要求。
