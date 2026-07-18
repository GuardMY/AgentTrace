# AgentTrace Agent 调用链日志排查工具设计方案

- **文档类型**：产品设计与技术架构方案
- **产品名称（工作名）**：AgentTrace
- **目标形态**：可安装的 Python pip 包，内置本地 Web 排查界面
- **目标版本**：V1
- **状态**：方案已确认，暂未实现
- **日期**：2026-07-18

## 1. 方案结论

AgentTrace 是一款面向 Agent 开发者的本地日志排查工具。开发者通过 Python 装饰器和可选的框架自动识别接入，工具以 Session 区分多轮会话，以 Turn 区分每次用户输入，以 OpenTelemetry Trace 和 Span 表达实际运行链路。

产品提供两个互补视图：

- **Expanded**：实际运行调用链。每次调用都是独立节点，保留父子层级、串行、并行、分叉、合并、执行顺序和耗时。
- **Aggregated**：已观测流程图。在单个 Turn 内合并相同逻辑节点，恢复实际发生过的循环和分支，并显示调用次数。

AgentTrace 只根据日志呈现实际事实，不通过静态代码分析推测从未执行过的路径。历史 Session 中出现、当前 Session 未出现的路径可以作为可选对比层手动开启，默认隐藏。

V1 是单开发者、本地、离线、只读排查工具。它不提供团队协作、实时监控、节点重跑、会话重放或多模态内容处理。

## 2. 背景与问题

传统日志适合按时间查看文本，但不足以回答以下 Agent 排查问题：

1. 一次用户输入触发了哪些 Agent、LLM、Tool、Retriever 和子 Agent？
2. 节点之间是串行、并行、分叉、合并还是循环关系？
3. 同一个逻辑节点实际执行了多少次，每次输入输出分别是什么？
4. 异常发生在完整调用链的哪个位置，前后节点是什么？
5. 一次会话包含多轮用户输入时，各轮链路如何连续查看？
6. 当前节点在实际调用链和整体流程图中分别位于什么位置？
7. 模型提示词、模型响应、工具参数、工具结果与普通应用日志如何关联？
8. 如何兼容已有 Python 日志框架和 OpenTelemetry 基础设施，又不绑定单一存储？

现有 LLM 可观测平台通常擅长 Trace Tree 或指标统计，部分产品已经提供 Agent Graph，但在以下组合能力上仍存在空间：

- Session 多轮上下文、Expanded 调用链、Aggregated 流程图和节点详情在同一工作台联动。
- pip 包本地安装和离线运行。
- 存储读写接口可替换，而不是只能写入固定 SaaS 或固定后端。
- 自动识别与显式装饰器共存。
- 现有 Python 日志与 Agent 结构化链路统一关联。

## 3. 产品目标

### 3.1 核心目标

1. 使用少量装饰器即可记录完整 Agent 调用链。
2. 自动识别 OpenAI、Anthropic、LangChain 和 LangGraph 的关键调用。
3. 以 Session 组织多轮会话，以 Turn 组织单次用户交互。
4. 同时提供 Expanded 调用链和 Aggregated 已观测流程图。
5. 在三栏工作台中同步定位调用链、流程图和节点日志详情。
6. 默认记录完整文本与可序列化 JSON 输入输出。
7. 在任何数据落盘或通过 AgentTrace OTLP 出口发送前完成脱敏。
8. 兼容 OpenTelemetry 上下文、Trace、Span、Span Link 和 OTLP。
9. 默认使用零配置 SQLite，同时支持 PostgreSQL、ClickHouse 和自定义存储。
10. 在 Windows、macOS 和 Linux 上提供一致的本地 Web 使用体验。

### 3.2 成功标准

- 开发者完成安装和最小配置后，可以通过一条 CLI 命令启动界面。
- 同步、异步、生成器和异步生成器均能形成正确 Span 生命周期。
- 同一 Session 的多轮 Turn 能连续展示，并可聚焦单个 Turn。
- 节点选择在 Expanded、Aggregated、详情面板和底部节点导航器之间保持一致。
- Aggregated 只展示实际观测到的路径，循环和分支与日志事实一致。
- 标准日志、structlog 和 loguru 日志可定位到对应 Span。
- 默认脱敏规则可阻止常见密钥、认证信息和个人敏感信息写入存储。
- 单项目 10 万 Span、单 Session 5000 Span 时，界面仍能完成浏览、筛选和节点定位。

## 4. 非目标

V1 明确不包含：

- Agent 运行过程中的实时推送和实时节点高亮。
- 手机或平板端操作界面。
- 用户登录、多租户、RBAC、团队共享和协作标注。
- 从节点重新执行、断点恢复、修改输入重跑或会话重放。
- Session、Trace 或日志导出功能。
- 图片、音频、视频和文件内容保存与渲染。
- 静态代码分析和从未执行路径推断。
- 自动识别任意自定义 Python 函数的 Agent 或 Tool 业务语义。
- Git 分支、Commit ID、部署环境和应用版本维度。
- 将 OTLP 后端自动转换成 AgentTrace 可查询数据源。
- 替代通用 APM、指标监控或告警平台。

## 5. 已确认决策

| 决策项 | V1 结论 |
| --- | --- |
| 产品形态 | pip 包，内置本地 Web 界面 |
| 工作名 | AgentTrace |
| 用户范围 | 单开发者本地排查 |
| 界面语言 | 中文 |
| 主题 | 浅色 |
| 设备 | 桌面浏览器，最低设计宽度 1280px |
| 运行模式 | Trace 完成并持久化后查看，不实时刷新 |
| Trace 边界 | 一次用户输入到最终输出为一个 Trace |
| Session 边界 | 多个 Turn 通过 session_id 关联 |
| 默认采集 | 完整文本和可序列化 JSON |
| 脱敏 | 必须，写入前执行 |
| 默认存储 | SQLite |
| 完整查询存储 | SQLite、PostgreSQL、ClickHouse |
| OTLP | 只写出口 |
| 日志框架 | logging、structlog、loguru |
| 自动识别 | OpenAI、Anthropic、LangChain、LangGraph |
| 自定义语义 | 通过装饰器标记 Agent、Tool、LLM 和普通节点 |
| 调用形态 | 同步、异步、生成器、异步生成器 |
| 多项目 | 支持，以 service.name 映射项目 |
| 历史路径 | 默认隐藏，手动选择历史 Session 后显示 |
| 历史路径样式 | 当前未出现的节点和边使用灰色虚线 |
| 保留策略 | 30 天或 2 GB，任一条件触发 |
| 全文搜索 | 输入、输出、日志、异常和 JSON |
| Python | 3.10 至 3.14 |
| 操作系统 | Windows、macOS、Linux |
| 离线要求 | 默认无任何外部请求或遥测上报 |

## 6. 核心术语

### 6.1 Project

同一个本地数据目录可以保存多个 Agent 项目。Project 使用 OpenTelemetry Resource 属性 service.name 作为稳定标识。

Project 只负责数据隔离和筛选，不记录 Git、版本或环境维度。

### 6.2 Session

Session 表示一次完整多轮会话，例如用户与客服 Agent 的连续对话。相同 session_id 的 Turn 属于同一 Session。

开发者未提供 session_id 时，SDK 自动生成新的 UUIDv7 Session ID。开发者可以通过入口装饰器或上下文管理器复用该 ID。

### 6.3 Turn

Turn 表示一次用户输入及对应的完整 Agent 处理和最终输出。

每个 Turn 对应一个 OpenTelemetry Trace。Session 与 Trace 不是一一对应关系：

~~~text
Session
  ├─ Turn 1 ─ Trace 1
  ├─ Turn 2 ─ Trace 2
  └─ Turn 3 ─ Trace 3
~~~

### 6.4 Trace

Trace 是一次 Turn 的技术执行边界，使用标准 16 字节 OpenTelemetry Trace ID。

### 6.5 Span

Span 表示一次具体调用实例。V1 使用以下领域类型：

- turn
- agent
- chain
- llm
- tool
- retriever
- handoff
- guardrail
- task
- custom

Span 类型用于图形、筛选和详情展示，不改变 OpenTelemetry 的基础 Span 模型。

### 6.6 Logical Node

Logical Node 是 Aggregated 中的逻辑节点。多次 Span 调用只有在 logical_node_key 相同时才会合并。

logical_node_key 的生成优先级：

1. 开发者在装饰器中显式提供的 node_key。
2. 框架自动识别提供的稳定 Node ID。
3. Python 模块名、限定函数名和调用点组合形成的指纹。
4. 集成适配器定义的稳定操作名称。

开发者可以覆盖节点标识，但不需要声明流程边或潜在路径。

### 6.7 LogRecord

LogRecord 是与 Span 关联的普通应用日志，来源包括 logging、structlog 和 loguru。

只有在活动 AgentTrace 上下文中产生的日志才默认进入节点详情。无 Span 上下文的日志不作为 V1 核心展示对象。

## 7. 用户使用流程

### 7.1 安装

基础包包含 SQLite、CLI、本地服务和前端静态资源：

~~~bash
pip install agenttrace
~~~

可选集成使用 extras 安装：

~~~bash
pip install "agenttrace[openai,anthropic,langchain]"
pip install "agenttrace[postgres]"
pip install "agenttrace[clickhouse]"
pip install "agenttrace[otlp]"
pip install "agenttrace[all]"
~~~

用户不需要安装 Node.js。前端构建产物随 wheel 分发。

### 7.2 初始化

建议 API：

~~~python
from agenttrace import trace

trace.configure(
    project="customer-service-agent",
    storage="sqlite",
    auto_instrument=[
        "openai",
        "anthropic",
        "langchain",
        "langgraph",
    ],
)
~~~

### 7.3 定义 Turn 和自定义节点

~~~python
from agenttrace import trace


@trace.turn(session_id=lambda request: request.session_id)
@trace.agent(name="customer-service")
async def chat(request):
    plan = await build_plan(request.message)
    result = await execute_plan(plan)
    return result


@trace.tool(name="search-orders")
async def search_orders(customer_id: str) -> list[dict]:
    ...
~~~

入口没有 session_id 时，由 Session 上下文生成并返回可复用 ID：

~~~python
@trace.turn()
async def chat(message: str):
    ...


with trace.session() as session:
    result = await chat("查询订单")

session_id = session.id
~~~

持续复用 Session：

~~~python
with trace.session("session-123"):
    first = await chat("查询订单")
    second = await chat("继续查询物流")
~~~

### 7.4 启动界面

~~~bash
agenttrace ui
~~~

默认行为：

- 绑定 127.0.0.1。
- 默认端口被占用时尝试后续可用端口。
- 使用 Python webbrowser 打开默认浏览器。
- 读取当前 AgentTrace 配置的数据源。
- 不请求 CDN、字体服务、统计服务或错误上报服务。

可选参数：

~~~bash
agenttrace ui --port 4319
agenttrace ui --storage sqlite:///path/to/agenttrace.db
agenttrace ui --no-open
~~~

## 8. 信息架构

V1 包含三个主要页面：

1. 会话列表。
2. 会话排查工作台。
3. 本地设置与存储状态。

不提供营销首页或功能介绍页。启动后进入上次选择项目的会话列表。

### 8.1 全局导航

全局顶部栏包含：

- AgentTrace 产品名。
- 项目选择器。
- 全局全文搜索入口。
- 手动刷新按钮；V1 不进行后台轮询。
- 当前存储类型和占用量。
- 设置入口。

项目切换后，会话、搜索、历史对比候选项和统计全部切换到对应 service.name。

### 8.2 会话列表

会话列表用于发现需要排查的 Session。

建议列：

| 列 | 内容 |
| --- | --- |
| 会话 | 第一条用户输入生成的标题，允许固定 |
| Session ID | 截断显示，支持复制 |
| 开始时间 | 第一轮开始时间 |
| 最近活动 | 最后一轮结束时间 |
| Turn | Turn 数量 |
| Span | Span 总数 |
| 状态 | 成功、部分失败、失败、不完整 |
| 错误 | 错误 Span 数 |
| 耗时 | 所有 Turn 总耗时 |
| 固定 | 是否不参与自动清理 |

筛选条件：

- 时间范围。
- 成功、失败、不完整状态。
- Span 类型。
- 模型或工具名称。
- 是否包含错误。
- 是否固定。

全文搜索命中后显示命中位置类型，例如用户输入、LLM 输出、工具结果、日志或异常，并可直接进入对应节点。

### 8.3 会话排查工作台

工作台是产品核心页面。

~~~text
┌──────────────────────────────────────────────────────────────────────────────┐
│ AgentTrace │ 项目选择 │ 全文搜索 │ 存储占用 │ 设置                           │
├──────────────────────────────────────────────────────────────────────────────┤
│ ← 会话列表 │ Session 标题 │ 状态 │ Turn 数 │ Span 数 │ 固定                   │
│ 轮次：全部轮次 │ Turn 1 │ Turn 2 │ Turn 3     历史路径对比：关闭           │
├───────────────────────┬────────────────────────┬─────────────────────────────┤
│ Expanded              │ Aggregated             │ 当前选中节点                │
│ 调用树 + 时间瀑布     │ 已观测流程图           │ 概览 输入 输出 日志 异常    │
│                       │ 按 Turn 分区            │ 元数据                      │
│ 串行 / 并行 / 分叉    │ 分支 / 循环 / 次数     │                             │
│ 可折叠、筛选、定位     │ 缩放、平移、适应视口   │ JSON 折叠、搜索、格式切换   │
├───────────────────────┴────────────────────────┴─────────────────────────────┤
│ 节点导航：←  [节点 18] [节点 19] [节点 20] [节点 21] [节点 22]  →          │
└──────────────────────────────────────────────────────────────────────────────┘
~~~

三栏使用可拖动分隔条。建议初始比例：

- Expanded：36%。
- Aggregated：38%。
- 节点详情：26%。

每栏设置最小宽度，避免标题、图标和内容重叠。详情栏可以折叠，Expanded 与 Aggregated 不使用卡片嵌套。

## 9. 视觉设计

### 9.1 设计方向

界面定位为安静、紧凑、工作导向的开发工具：

- 浅灰页面背景，白色工具表面。
- 深色正文，弱化辅助文本。
- 蓝色仅用于当前选择和可操作链接。
- 成功、警告、失败分别使用绿色、琥珀色和红色。
- 历史路径使用中性灰色虚线，不与失败状态混淆。
- 面板边界使用 1px 结构线，不将页面区域全部设计为浮动卡片。
- 圆角不超过 6px。
- 字号固定，不随视口宽度缩放。
- 图标使用 Lucide，陌生图标提供悬浮说明。

### 9.2 建议色彩 Token

| Token | 建议值 | 用途 |
| --- | --- | --- |
| page-bg | #F5F7FA | 页面背景 |
| surface | #FFFFFF | 工具表面 |
| border | #D9DEE7 | 结构线 |
| text-primary | #20242C | 主文本 |
| text-secondary | #667085 | 次文本 |
| selected | #2563EB | 选中节点和主要操作 |
| success | #16835A | 成功状态 |
| warning | #B56A00 | 警告和不完整状态 |
| danger | #C9363E | 错误状态 |
| history | #98A2B3 | 历史路径 |

### 9.3 节点视觉

每种节点使用图标和短标签区分，不仅依赖颜色：

| 类型 | 图标语义 | 主色建议 |
| --- | --- | --- |
| User Input | message-square | 青色 |
| Agent | bot | 蓝色 |
| LLM | sparkles | 紫红辅助色 |
| Tool | wrench | 琥珀色 |
| Retriever | search | 绿色 |
| Handoff | arrow-right-left | 靛青色 |
| Guardrail | shield-check | 青绿色 |
| Output | message-circle-reply | 深绿色 |
| Error | circle-alert | 红色 |

颜色只作为扫描辅助，节点文本、图标和状态标记必须能独立表达含义。

## 10. Expanded 调用链设计

### 10.1 定义

Expanded 是实际调用链，不进行逻辑节点合并。每次执行对应一个独立节点，例如：

~~~text
User Input
  └─ Planner #1
      └─ Search Tool #1
  └─ Planner #2
      └─ LLM Call #2
  └─ Output
~~~

### 10.2 树形列表

树形列表展示：

- 节点类型图标。
- 节点名称。
- 状态。
- 调用序号。
- 自身耗时。
- 子树耗时。
- Token 数或工具结果条数等关键摘要。
- 日志数量。
- 错误标记。

支持：

- 展开和折叠子树。
- 只显示错误节点。
- 按节点类型筛选。
- 搜索节点名称。
- 定位当前选中节点。
- 大树虚拟滚动。

### 10.3 时间瀑布

时间瀑布与树形行严格对齐，展示：

- 相对 Turn 开始时间。
- Span 持续时间。
- 并行重叠。
- 等待或排队时间。
- 异常结束位置。

时间轴缩放不改变行高。悬浮条形显示开始时间、结束时间、耗时和状态。

### 10.4 分叉与合并

- 父子关系由 parent_span_id 表达。
- 并行分支使用相同父节点和重叠时间表达。
- 跨任务因果关系使用 Span Link 表达。
- 合并节点可以拥有多个 predecessor_span_id。
- UI 不通过视觉顺序伪造不存在的父子关系。

## 11. Aggregated 已观测流程图设计

### 11.1 定义

Aggregated 是从实际日志生成的流程图。同一 Turn 内 logical_node_key 相同的 Span 合并为一个逻辑节点。

实际调用：

~~~text
Entry → Planner #1 → Search #1 → Planner #2 → Answer
~~~

聚合后：

~~~text
Entry → Planner ×2 ⇄ Search
             │
             └→ Answer
~~~

### 11.2 聚合规则

1. 聚合范围默认是当前 Turn。
2. 同一 Session 的不同 Turn 不合并同名节点。
3. 相同 logical_node_key 的 Span 合并。
4. 节点显示本 Turn 调用次数。
5. 边显示实际转移次数。
6. 重复返回同一逻辑节点形成循环边。
7. 当前 Turn 未发生的路径默认不展示。
8. 从未在任何日志中出现的路径永远不展示。

### 11.3 Session 模式

查看全部轮次时，每个 Turn 是独立流程分区：

~~~text
Turn 1
User Input → Planner ×2 ⇄ Tool → Output
                                      │
                                      v
Turn 2
User Input → Planner → LLM → Output
~~~

Turn 之间只通过上一轮 Output 和下一轮 User Input 连接。相同 Planner 在不同 Turn 中保持为不同逻辑节点。

### 11.4 历史路径对比

历史路径对比默认关闭。手动开启后：

1. 用户选择一个或多个历史 Session。
2. 系统按 Project、Turn 内 logical_node_key 和实际边关系建立对比层。
3. 当前 Session 路径使用正常样式。
4. 历史存在、当前不存在的节点和边使用灰色虚线。
5. 当前与历史都存在的节点可以显示历史调用次数摘要。
6. 历史层不改变当前节点选择和详情内容。

由于 V1 不记录版本，历史对比以用户选择的 Session 为事实边界，不自动把项目全部历史混合成一个流程图。

### 11.5 图布局

建议使用 Cytoscape.js 负责 Canvas 图渲染，ELK 负责确定性布局。

布局要求：

- 相同数据重复打开时节点位置保持稳定。
- 支持循环边和多分支。
- Turn 使用分区或复合节点。
- 支持缩放、平移、适应视口和定位选中节点。
- 节点数量过大时优先折叠未选 Turn。
- 详情文本不直接铺满节点，只显示名称、类型、状态和次数。

## 12. 三栏联动规则

全局选择状态使用 selected_span_id 和 selected_logical_node_key 表达。

### 12.1 从 Expanded 选择

点击具体 Span 后：

- Expanded 高亮对应行和瀑布条。
- Aggregated 高亮该 Span 所属 Logical Node。
- 详情栏加载该 Span。
- 底部节点导航器滚动到该 Span。

### 12.2 从 Aggregated 选择

点击 Logical Node 后：

- Aggregated 高亮节点。
- Expanded 展开包含该 Logical Node 实例的父路径。
- 底部导航器切换为该节点的所有实际实例。
- 默认选择时间最早的实例，或保留上次选择实例。
- 详情栏展示所选具体 Span，而不是合并后的虚构输入输出。

### 12.3 从节点导航器选择

点击导航器节点后：

- Expanded 定位实际 Span。
- Aggregated 定位所属 Logical Node。
- 详情栏切换内容。

导航器按实际执行开始顺序排列，支持拖动浏览窗口和前后移动。节点数量较多时使用虚拟化，不一次创建全部 DOM 节点。

### 12.4 切换范围

- 从全部轮次切换到具体 Turn 时，若当前 Span 属于该 Turn，保持选择。
- 若当前 Span 不属于新范围，选择该 Turn 的 User Input。
- 切回全部轮次时保持最近一次有效选择。
- 开关历史路径对比时保持当前 Span 和视口中心。

## 13. 节点详情设计

详情栏包含六个标签页。

### 13.1 概览

- 节点名称和类型。
- Span ID、Trace ID、Turn ID、Session ID。
- 状态和错误摘要。
- 开始时间、结束时间、总耗时。
- 父节点、前驱节点和链接节点。
- 模型、供应商、Token、成本等可用指标。
- 自动识别来源或装饰器来源。

### 13.2 输入

- 原始文本或格式化 JSON。
- 原始视图与格式化视图切换。
- JSON 节点折叠。
- 当前内容内搜索。
- 已脱敏字段标记。

### 13.3 输出

与输入标签一致，并额外展示：

- 流式输出是否完整。
- Chunk 数量。
- 是否由多个 Chunk 合并。
- 提前停止或取消原因。

### 13.4 日志

- 日志时间。
- Level。
- Logger 名称。
- 正文。
- 结构化字段。
- 异常关联。

支持按 Level 筛选和正文搜索。

### 13.5 异常

- 异常类型。
- 异常消息。
- Stack Trace。
- 发生时间。
- Span 结束状态。
- 是否由生成器取消、超时或调用方提前停止导致。

### 13.6 元数据

- OpenTelemetry Resource。
- Span Attributes。
- Baggage 的允许字段。
- AgentTrace 扩展字段。
- Instrumentation Scope。
- Schema 版本。

## 14. SDK 设计

### 14.1 设计原则

- 装饰器是业务语义的权威来源。
- 自动识别是减少接入成本的增强能力。
- 日志采集失败默认不能影响 Agent 主业务。
- 不覆盖用户已有 OpenTelemetry TracerProvider。
- 不接管用户已有日志 Handler、Formatter 或输出目标。
- 输入输出默认完整采集，但允许节点级关闭或替换序列化器。

### 14.2 装饰器

建议公开：

~~~python
@trace.turn(...)
@trace.agent(...)
@trace.llm(...)
@trace.tool(...)
@trace.retriever(...)
@trace.handoff(...)
@trace.guardrail(...)
@trace.task(...)
@trace.node(kind="custom", ...)
~~~

通用参数：

~~~python
@trace.tool(
    name="search-orders",
    node_key="order-search",
    capture_input=True,
    capture_output=True,
    tags=["customer", "read-only"],
    attributes={"domain": "orders"},
)
async def search_orders(...):
    ...
~~~

node_key 只用于稳定识别逻辑节点，不声明路径。

### 14.3 同步函数

调用函数时创建 Span，返回或抛出异常时结束。

### 14.4 异步函数

通过 contextvars 传播当前 Session、Turn 和 Span 上下文。await 期间 Span 保持活动。

### 14.5 生成器

装饰器返回代理生成器。Span 生命周期从第一次迭代开始，到以下任一情况结束：

- 正常耗尽。
- close。
- 调用方提前停止。
- 生成器抛出异常。

### 14.6 异步生成器

装饰器返回异步代理生成器，并处理：

- async for 正常耗尽。
- aclose。
- asyncio.CancelledError。
- 超时。
- 调用方提前停止。
- 迭代过程异常。

Chunk 在内存中按顺序收集，结束后生成合并输出。提前停止时状态标记为 incomplete 或 cancelled，已获取 Chunk 仍保存。

### 14.7 序列化

默认支持：

- str、int、float、bool、None。
- list、tuple、dict。
- dataclass。
- Pydantic Model。
- Enum。
- datetime、date、time。
- UUID。

不能安全序列化的对象记录：

- Python 类型。
- 受长度限制的安全文本表示。
- serialization_error 标记。

V1 不读取二进制文件内容，不展开图片、音频或文件对象。

## 15. 自动识别设计

### 15.1 可行性边界

| 对象 | 可行性 | 实现方式 |
| --- | --- | --- |
| OpenAI | 高 | OpenTelemetry Instrumentor 或受控 SDK 包装 |
| Anthropic | 高 | OpenTelemetry Instrumentor 或受控 SDK 包装 |
| LangChain | 高 | 官方 Callback 和 Tracer |
| LangGraph | 高 | 官方节点和运行回调 |
| 框架注册 Tool | 较高 | 框架事件映射 |
| 自定义 Agent 类 | 低 | 要求装饰器 |
| 任意 Python 函数语义 | 不可靠 | 不自动猜测 |
| Session 和 Turn 边界 | 不可靠 | 要求入口装饰器或上下文 |

### 15.2 集成插件

建议使用 Python Entry Point 注册：

~~~text
agenttrace.integrations
  openai
  anthropic
  langchain
  langgraph
~~~

每个集成实现：

- is_available。
- supported_versions。
- instrument。
- uninstrument。
- map_span。
- capture_payload。

### 15.3 重复 Span 去重

典型重复场景：

~~~text
LangChain ChatModel Span
  └─ OpenAI SDK Span
~~~

这两个 Span 语义不同，默认保留父子关系。以下情况才判定为重复：

- 同一 instrumentation scope 被重复注册。
- 相同 SDK 方法被两个等价 Instrumentor 包装。
- trace_id、父 Span、操作类型、请求开始时间和请求标识一致。

去重不能简单按节点名称执行，否则会误删合法的多次模型调用。

### 15.4 版本兼容

- 每个适配器维护支持版本范围。
- 未支持版本只关闭该适配器，不阻止应用启动。
- UI 在 Session 或 Span 上显示 integration_warning。
- 适配器测试覆盖最低、当前和最新兼容版本。
- Instrumentor 必须幂等，重复初始化不重复注册。

## 16. Python 日志框架兼容

### 16.1 logging

AgentTrace 添加独立的捕获 Handler，不移除或修改现有 Handler。

Handler 从 contextvars 读取：

- project。
- session_id。
- turn_id。
- trace_id。
- span_id。

原 LogRecord 可以通过 Filter 获得同名关联字段，便于用户现有 Formatter 输出，但该行为应可配置。

### 16.2 structlog

提供 Processor：

~~~python
from agenttrace.logging import structlog_processor

structlog.configure(
    processors=[
        structlog_processor,
        ...,
    ]
)
~~~

Processor 注入上下文并将结构化事件复制到 AgentTrace，不改变后续 Processor 链。

### 16.3 loguru

提供独立 Sink：

~~~python
from agenttrace.logging import loguru_sink

logger.add(loguru_sink)
~~~

Sink 读取当前上下文并写入 LogRecord 队列，不替换用户现有 Sink。

### 16.4 防重复

同一日志可能经过 root logging Handler 和框架桥接器。SDK 使用内部事件 ID和捕获来源避免重复写入。

## 17. OpenTelemetry 兼容方案

### 17.1 兼容层级

AgentTrace 的 OpenTelemetry 兼容包括：

1. 使用标准 Trace ID、Span ID 和父子关系。
2. 支持 W3C traceparent、tracestate 和受控 Baggage。
3. 复用已有 TracerProvider。
4. 使用 SpanProcessor 接收已有 Instrumentor 的 Span。
5. 支持 Span Link 表达异步因果和合并。
6. 优先映射 OpenTelemetry GenAI Semantic Conventions。
7. 支持 OTLP HTTP 和 gRPC 只写出口。
8. 与已有 OpenTelemetry Exporter 共存。

### 17.2 Provider 共存

初始化规则：

1. 应用已有 TracerProvider 时，AgentTrace 注册自己的 SpanProcessor。
2. 应用没有 Provider 时，AgentTrace 创建默认 Provider。
3. 不覆盖全局 Provider。
4. 不重复注册同一 AgentTrace Processor。
5. uninstrument 只移除 AgentTrace 自己安装的组件。

如果现有 Provider 使用采样，AgentTrace 尊重现有采样决策，并在 UI 提示链路可能不完整。AgentTrace 自己创建 Provider 时，本地模式默认 AlwaysOn。

### 17.3 Trace 和 Session 映射

| AgentTrace | OpenTelemetry |
| --- | --- |
| Project | Resource service.name |
| Turn | 一个 Trace |
| Trace ID | 标准 trace_id |
| Span | 标准 Span |
| 调用父子关系 | parent span context |
| 异步合并 | Span Link |
| Session ID | gen_ai conversation 语义或 agenttrace.session.id |
| Turn ID | agenttrace.turn.id |
| Logical Node Key | agenttrace.logical_node.key |
| 节点类型 | GenAI 属性或 agenttrace.span.kind |

OpenTelemetry GenAI 语义仍在演进。AgentTrace 不把内部查询模型直接绑定到某一版属性名，而是维护版本化映射层。

### 17.4 属性命名

优先使用当前固定版本支持的标准属性，例如：

- gen_ai.operation.name。
- gen_ai.provider.name。
- gen_ai.request.model。
- gen_ai.response.model。
- gen_ai.usage.input_tokens。
- gen_ai.usage.output_tokens。
- gen_ai conversation 相关属性。

AgentTrace 扩展属性统一使用 agenttrace 前缀：

- agenttrace.schema.version。
- agenttrace.session.id。
- agenttrace.turn.id。
- agenttrace.span.kind。
- agenttrace.logical_node.key。
- agenttrace.sequence。
- agenttrace.payload.ref。
- agenttrace.capture.source。

### 17.5 大 Payload

完整 Prompt、响应和工具 JSON 不适合作为大量 Span Attribute：

- Attribute 有类型和大小限制。
- 大文本会增加 Collector 和后端成本。
- 内容可能包含敏感信息。

因此 AgentTrace 将链路元数据映射到标准 Span，将完整脱敏 Payload 存入 Payload 表，并通过 agenttrace.payload.ref 关联。

AgentTrace OTLP 出口默认发送标准元数据和可配置的内容摘要。是否发送完整脱敏内容由独立配置控制。

### 17.6 上下文传播

- 同步嵌套：标准 Context。
- asyncio：contextvars。
- 线程任务：提供包装器复制 Context。
- 跨进程和跨服务：W3C traceparent 和 tracestate。
- Baggage 只放置小型、非敏感、需要传播的标识。
- Prompt、响应、Token、认证头和个人信息禁止进入 Baggage。

## 18. 运行时关系记录

仅有 parent_span_id 不足以完整表达流程转移。例如同一父 Agent 依次调用两个 Tool 时，两个 Tool 都是子节点，但流程上存在先后关系。

AgentTrace 同时记录两类关系：

1. **调用层级**：parent_span_id。
2. **流程前驱**：predecessor_span_ids。

关系来源：

- runtime：SDK 根据当前执行上下文自动记录。
- framework：LangChain 或 LangGraph 回调提供。
- link：OpenTelemetry Span Link 提供。
- derived：缺少显式运行关系时，根据同父节点和非重叠时间保守推导。

任何 derived 边都必须有日志事实支持。系统不推测未执行路径。

## 19. 数据模型

### 19.1 总体关系

~~~text
Project 1─N Session
Session 1─N Turn
Turn    1─1 Trace
Trace   1─N Span
Span    1─N Payload
Span    1─N LogRecord
Span    N─N SpanLink
Turn    1─N GraphProjectionCache
~~~

### 19.2 projects

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | UUID | 内部主键 |
| service_name | string | 项目稳定标识，唯一 |
| display_name | string | 展示名称 |
| created_at | timestamp | 首次观测时间 |
| last_seen_at | timestamp | 最近观测时间 |

### 19.3 sessions

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | string | session_id |
| project_id | UUID | 所属项目 |
| title | string | 默认取第一条用户输入摘要 |
| status | enum | success、partial_error、error、incomplete |
| turn_count | int | Turn 数 |
| span_count | int | Span 数 |
| error_count | int | 错误 Span 数 |
| pinned | bool | 是否跳过自动清理 |
| started_at | timestamp | 第一轮开始时间 |
| ended_at | timestamp | 最后一轮结束时间 |
| created_at | timestamp | 创建时间 |
| updated_at | timestamp | 更新时间 |

### 19.4 turns

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | UUIDv7 | Turn ID |
| session_id | string | 所属 Session |
| sequence | int | Session 内轮次 |
| trace_id | bytes/string | OTel Trace ID |
| status | enum | success、error、incomplete、cancelled |
| input_payload_id | UUID | 用户输入 |
| output_payload_id | UUID | 最终输出 |
| started_at | timestamp | 开始时间 |
| ended_at | timestamp | 结束时间 |
| duration_ns | int64 | 总耗时 |

### 19.5 traces

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| trace_id | bytes/string | 标准 Trace ID |
| turn_id | UUID | 所属 Turn |
| root_span_id | bytes/string | 根 Span |
| span_count | int | Span 数 |
| error_count | int | 错误数 |
| started_at | timestamp | 开始时间 |
| ended_at | timestamp | 结束时间 |
| completed | bool | 是否完成 |

### 19.6 spans

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| span_id | bytes/string | 标准 Span ID |
| trace_id | bytes/string | Trace ID |
| parent_span_id | bytes/string/null | 父 Span |
| logical_node_key | string | 聚合键 |
| name | string | 节点名 |
| kind | enum | AgentTrace 节点类型 |
| status | enum | ok、error、incomplete、cancelled、unset |
| start_sequence | int64 | Trace 内开始顺序 |
| end_sequence | int64 | Trace 内结束顺序 |
| started_at | timestamp | 开始时间 |
| ended_at | timestamp | 结束时间 |
| duration_ns | int64 | 耗时 |
| input_payload_id | UUID/null | 输入 |
| output_payload_id | UUID/null | 输出 |
| attributes | JSON | 标准与扩展属性 |
| resource | JSON | OTel Resource |
| instrumentation_scope | JSON | 采集来源 |
| error_type | string/null | 异常类型 |
| error_message | string/null | 异常摘要 |

### 19.7 span_predecessors

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| span_id | bytes/string | 当前 Span |
| predecessor_span_id | bytes/string | 前驱 Span |
| relation | enum | runtime、framework、link、derived |
| confidence | enum | authoritative、observed、derived |

### 19.8 payloads

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | UUID | Payload ID |
| media_type | string | text/plain 或 application/json |
| encoding | string | utf-8 |
| compression | string | none 或 zstd |
| content | bytes/text | 脱敏后内容 |
| content_hash | string | 去重和完整性校验 |
| original_size | int64 | 脱敏序列化后原始大小 |
| stored_size | int64 | 实际存储大小 |
| truncated | bool | 是否因显式限制截断 |
| redaction_count | int | 脱敏命中数 |
| created_at | timestamp | 创建时间 |

### 19.9 log_records

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | UUIDv7 | 日志 ID |
| project_id | UUID | 项目 |
| session_id | string | Session |
| turn_id | UUID | Turn |
| trace_id | bytes/string | Trace |
| span_id | bytes/string | Span |
| timestamp | timestamp | 日志时间 |
| level | string | 日志级别 |
| logger_name | string | Logger |
| message | text | 脱敏正文 |
| fields | JSON | 脱敏结构化字段 |
| exception | text/null | 异常文本 |
| source | string | logging、structlog、loguru |

### 19.10 graph_projection_cache

缓存 Trace 完成后的图投影：

- turn_id。
- projection_type：expanded 或 aggregated。
- source_revision。
- node_count。
- edge_count。
- projection_json。
- generated_at。

缓存只用于加速，可以从基础 Span 数据重建。

## 20. 采集流水线

~~~text
调用进入
  → 建立 Session / Turn / Span Context
  → 捕获输入
  → 序列化
  → 脱敏
  → 函数执行或流迭代
  → 捕获输出、异常和日志
  → 序列化
  → 脱敏
  → Span 结束
  → 写入有界批量队列
  → Storage Writer
  → Turn 完成时 flush
  → 构建并缓存图投影
~~~

### 20.1 队列

- 使用进程内有界队列。
- 批量写入减少 SQLite 和网络开销。
- Turn 结束后请求 flush，保证随后启动 UI 可以看到完整数据。
- 进程正常退出时执行 force_flush。
- 队列满时默认短暂背压，超过超时后记录 dropped_record_count。
- 采集失败默认不向业务函数抛出异常。
- strict_mode 可用于测试环境，使采集失败显式失败。

### 20.2 完整性状态

以下情况标记为 incomplete：

- 进程异常退出导致 Span 没有结束事件。
- 生成器未耗尽且未正常关闭。
- 队列丢弃了关联记录。
- 上游 OpenTelemetry 采样导致缺少子 Span。
- 自动识别适配器捕获到不完整事件。

UI 必须展示不完整状态，不把缺失链路伪装为完整链路。

## 21. 脱敏与安全

### 21.1 脱敏时机

脱敏必须发生在：

- 写入内存批量队列之前。
- 写入任何存储之前。
- 进入 AgentTrace OTLP Exporter 之前。
- 进入全文搜索索引之前。

AgentTrace 不保存可逆脱敏映射。

### 21.2 默认字段规则

默认按字段名匹配：

- authorization。
- proxy-authorization。
- api_key、apikey。
- access_token、refresh_token、id_token。
- password、passwd、secret。
- cookie、set-cookie。
- private_key。
- client_secret。

### 21.3 默认内容规则

内置识别：

- Bearer Token。
- 常见供应商 API Key 格式。
- JWT。
- 邮箱。
- 中国大陆手机号。
- 中国大陆身份证号码。
- 常见银行卡号候选。
- URL 查询参数中的敏感键。

敏感规则应保守配置，避免把普通长文本全部误判为 Token。

### 21.4 扩展规则

~~~python
trace.configure(
    redaction={
        "field_paths": [
            "$.customer.phone",
            "$.headers.authorization",
        ],
        "patterns": [
            r"internal-ticket-\d+",
        ],
        "redactors": [
            redact_customer_data,
        ],
    }
)
~~~

执行顺序：

1. 字段路径。
2. 默认字段名。
3. 默认内容模式。
4. 用户正则。
5. 用户自定义函数。

### 21.5 本地服务安全

- 默认只监听 127.0.0.1。
- 不默认允许局域网访问。
- 不开放通配 CORS。
- 静态资源全部来自本地 wheel。
- 不加载远程字体、脚本和图标。
- 无使用统计、崩溃上报或自动上传。
- PostgreSQL 和 ClickHouse 凭据不写入界面日志。

## 22. 存储抽象

### 22.1 接口

~~~python
from typing import Protocol


class TraceWriter(Protocol):
    def write_batch(self, records: list[object]) -> None:
        ...

    def flush(self, timeout: float | None = None) -> None:
        ...

    def close(self) -> None:
        ...


class TraceQueryBackend(Protocol):
    def list_projects(self) -> list[dict]:
        ...

    def list_sessions(self, query: object) -> object:
        ...

    def get_session(self, session_id: str) -> dict:
        ...

    def get_turn_graph(self, turn_id: str, projection: str) -> dict:
        ...

    def get_span(self, span_id: str) -> dict:
        ...

    def search(self, query: object) -> object:
        ...
~~~

只有实现 Writer 的插件可以接收数据，但不能作为本地 UI 数据源。完整 UI 数据源必须同时实现 QueryBackend。

### 22.2 插件发现

建议使用 Entry Point：

~~~text
agenttrace.storage_writers
agenttrace.query_backends
~~~

插件声明：

- name。
- schema_version。
- capabilities。
- create_writer。
- create_query_backend。
- migrate。
- health_check。

### 22.3 SQLite

SQLite 是默认零配置方案：

- 单文件数据库。
- 启用 WAL。
- 设置 busy_timeout。
- 单写入线程批量提交。
- UI 查询使用独立只读连接。
- JSON Payload 单独压缩。
- 使用 FTS5 trigram Tokenizer 建立适合中英文子串查询的全文索引；运行环境不支持时降级为普通条件查询并显示性能提示。
- Windows 清理数据库前显式关闭连接。

建议默认路径通过 platformdirs 获取，不写入当前业务仓库：

~~~text
Windows: %LOCALAPPDATA%/AgentTrace/
macOS:   ~/Library/Application Support/AgentTrace/
Linux:   ~/.local/share/agenttrace/
~~~

### 22.4 PostgreSQL

- Payload 和 Attributes 使用 JSONB 或压缩二进制字段。
- Session、Turn、Trace 和 Span 使用普通关系表。
- 使用 GIN 和 pg_trgm 支持 JSON 和中英文子串搜索。
- 批量 COPY 或批量 INSERT。
- 使用同一 schema_version 迁移体系。
- 适合多个本地进程向同一开发数据库写入。

### 22.5 ClickHouse

- Span 和 LogRecord 使用 MergeTree。
- 按月和 Project 分区。
- trace_id、session_id、turn_id、started_at 作为主要排序维度。
- JSON Payload 使用 String 或原生 JSON 能力，按部署版本适配。
- 使用 ngram/token Bloom Filter 跳数索引支持文本搜索。
- 批量异步写入。
- 查询结果最终一致，UI 显示最近 flush 时间。

### 22.6 OTLP

OTLP 是只写出口：

- 支持 HTTP/protobuf。
- 支持 gRPC。
- 支持 Header 和 TLS 配置。
- 发送标准 OTel Span 和 AgentTrace 扩展属性。
- 默认不发送未配置的完整 Payload。
- 不承诺从 Jaeger、Tempo、Datadog 等任意后端反向查询到 AgentTrace UI。

## 23. 全文搜索

搜索范围：

- Session 标题。
- 用户输入。
- 最终输出。
- Span 名称。
- LLM Prompt 和响应。
- Tool 输入和输出。
- LogRecord 正文和结构化字段。
- 异常类型、消息和 Stack Trace。

搜索结果至少包含：

- Project。
- Session。
- Turn。
- Span。
- 命中类型。
- 命中摘要。
- 时间。
- 节点类型。
- 状态。

点击结果后进入工作台并完成四处同步定位。

为保护安全，搜索索引只包含脱敏后的文本。删除 Session 时必须同步删除索引文档。

## 24. 保留与清理

默认配置：

~~~toml
[retention]
max_age_days = 30
max_storage = "2GB"
keep_pinned = true
cleanup_target_ratio = 0.8
~~~

规则：

1. 超过 30 天或超过 2 GB，任一条件触发清理。
2. 按最旧的完整 Session 删除。
3. 不拆分删除 Session 内的 Turn 或 Span。
4. 固定 Session 永不自动清理。
5. 容量触发时清理到上限的 80%。
6. 启动 UI 和完成一轮批量写入后检查。
7. 不运行长期驻留的清理线程。
8. 清理 Graph Cache、全文索引、Payload 和日志。

设置页展示：

- 当前存储占用。
- Session、Turn、Span 数量。
- 最早和最近数据时间。
- 当前保留配置。
- 最近一次清理时间和删除数量。
- 手动清理和全部清空操作。

手动删除属于本地数据维护，不属于导出或会话重放。

## 25. 本地查询服务

建议使用 FastAPI 和 Uvicorn。

### 25.1 API

~~~text
GET    /api/projects
GET    /api/projects/{project_id}/sessions
GET    /api/sessions/{session_id}
PATCH  /api/sessions/{session_id}/pin
DELETE /api/sessions/{session_id}
GET    /api/sessions/{session_id}/turns
GET    /api/turns/{turn_id}/expanded
GET    /api/turns/{turn_id}/aggregated
POST   /api/turns/{turn_id}/history-comparison
GET    /api/spans/{span_id}
GET    /api/spans/{span_id}/logs
GET    /api/search
GET    /api/storage/status
POST   /api/storage/cleanup
DELETE /api/storage/all
~~~

V1 不提供 WebSocket、SSE 或实时轮询接口。

### 25.2 分页

- Session 列表使用基于时间和 ID 的 Cursor Pagination。
- 搜索使用稳定 Cursor。
- 日志按时间分页。
- Payload 按需加载，不随 Session 概览返回。
- 5000 Span 的 Expanded 骨架可以一次返回紧凑结构，详情按需请求。

### 25.3 错误响应

统一错误结构：

~~~json
{
  "code": "STORAGE_UNAVAILABLE",
  "message": "无法读取当前日志存储",
  "detail": {},
  "request_id": "..."
}
~~~

界面提供可操作的错误信息，但不展示数据库密码、认证 Header 或原始敏感 Payload。

## 26. 前端技术设计

### 26.1 技术选型

- React。
- TypeScript。
- Vite。
- Cytoscape.js。
- ELK。
- TanStack Virtual。
- TanStack Query。
- react-resizable-panels。
- Lucide Icons。

前端不在运行时访问 npm、CDN 或远程字体。

### 26.2 状态划分

URL 状态：

- project。
- session。
- turn 或 all。
- selected_span。
- detail_tab。

本地界面状态：

- 三栏宽度。
- Expanded 折叠状态。
- 图缩放和视口。
- 当前筛选。
- 历史对比开关和已选 Session。
- JSON 展开状态。

跨 Session 不保留 selected_span。三栏宽度和用户偏好保存在浏览器 Local Storage。

### 26.3 性能策略

- Expanded 列表和底部节点导航使用虚拟化。
- 节点详情懒加载。
- Aggregated 投影在后端生成并缓存。
- Whole Session 模式默认只展开当前 Turn，其余 Turn 保留流程摘要。
- 图形使用 Canvas 渲染。
- 搜索、筛选和 JSON 解析放在可取消任务中。
- 大 JSON 默认折叠深层节点。

### 26.4 稳定尺寸

- 顶部栏固定高度。
- Session 工具栏固定高度。
- 底部节点导航固定高度。
- 树形行和瀑布行共享固定行高。
- 图节点设置最小和最大尺寸。
- 详情标签不允许内容改变标签栏高度。
- 所有面板设置 min-width 和 overflow 策略。

## 27. 包结构建议

~~~text
agenttrace/
  __init__.py
  api.py
  cli.py
  config.py
  context.py
  decorators.py
  models.py
  serialization.py
  redaction.py
  runtime/
    recorder.py
    queue.py
    lifecycle.py
    graph_builder.py
  otel/
    provider.py
    processor.py
    mapping.py
    exporter.py
  integrations/
    base.py
    openai.py
    anthropic.py
    langchain.py
    langgraph.py
  logging/
    stdlib.py
    structlog.py
    loguru.py
  storage/
    contracts.py
    migrations.py
    sqlite.py
    postgres.py
    clickhouse.py
  server/
    app.py
    api/
    schemas.py
  web/
    static/
  resources/
    default-config.toml
~~~

建议分发：

- agenttrace：核心、SQLite、CLI、Web UI。
- agenttrace[postgres]：PostgreSQL 驱动。
- agenttrace[clickhouse]：ClickHouse 驱动。
- agenttrace[otlp]：OTLP Exporter。
- agenttrace[openai]：OpenAI 自动识别。
- agenttrace[anthropic]：Anthropic 自动识别。
- agenttrace[langchain]：LangChain 和 LangGraph。
- agenttrace[all]：全部官方可选能力。

## 28. 配置设计

配置优先级：

1. Python trace.configure 参数。
2. 环境变量。
3. AgentTrace TOML。
4. 默认值。

建议环境变量：

~~~dotenv
AGENTTRACE_PROJECT=customer-service-agent
AGENTTRACE_STORAGE=sqlite
AGENTTRACE_STORAGE_URL=
AGENTTRACE_CAPTURE_INPUT=true
AGENTTRACE_CAPTURE_OUTPUT=true
AGENTTRACE_AUTO_INSTRUMENT=openai,anthropic,langchain,langgraph
AGENTTRACE_RETENTION_DAYS=30
AGENTTRACE_MAX_STORAGE=2GB
AGENTTRACE_UI_PORT=4319
AGENTTRACE_OTLP_ENDPOINT=
~~~

完整配置示例：

~~~toml
[agenttrace]
project = "customer-service-agent"
storage = "sqlite"
capture_input = true
capture_output = true
strict_mode = false

[instrumentation]
enabled = ["openai", "anthropic", "langchain", "langgraph"]

[logging]
stdlib = true
structlog = false
loguru = false
minimum_level = "INFO"

[redaction]
enabled = true

[retention]
max_age_days = 30
max_storage = "2GB"
keep_pinned = true
cleanup_target_ratio = 0.8

[ui]
host = "127.0.0.1"
port = 4319
open_browser = true
language = "zh-CN"
theme = "light"
~~~

## 29. Schema 与兼容性

### 29.1 内部 Schema

每条记录包含：

- agenttrace_schema_version。
- record_type。
- record_id。
- created_at。

读取端至少兼容当前版本和前一个主要版本。存储升级使用显式 migration，不在查询期间隐式重写全部数据。

### 29.2 OpenTelemetry Schema

OpenTelemetry GenAI 属性通过独立 mapping 模块维护：

~~~text
Internal Canonical Model
        ├─ OTel SemConv Version A
        ├─ OTel SemConv Version B
        └─ AgentTrace Extension
~~~

内部字段不因上游语义属性改名而直接迁移。升级映射时增加兼容测试和固定样例。

### 29.3 插件兼容

存储和集成插件声明：

- agenttrace_api_version。
- minimum_agenttrace_version。
- maximum_agenttrace_version。
- capabilities。

不兼容插件在启动时给出清晰错误，不尝试继续写入未知 Schema。

## 30. 跨平台要求

### 30.1 Windows

- 使用 platformdirs 解析数据目录。
- 兼容盘符和反斜杠。
- 处理 SQLite 文件占用。
- 使用 spawn 进程模型测试上下文。
- 使用标准 webbrowser 打开页面。
- 确保 UTF-8 中文日志正确显示。

### 30.2 macOS

- 使用 Application Support 数据目录。
- 支持 ARM64 和 x86_64 wheel。
- 不依赖 open 命令。

### 30.3 Linux

- 使用 XDG 数据目录。
- 无桌面环境时 agenttrace ui --no-open 正常启动。
- 不依赖 systemd 或 xdg-open。

### 30.4 通用

- 不引入需要本地编译的前端依赖。
- 尽量使用有预构建 wheel 的 Python 依赖。
- 进程退出时统一 flush。
- 文件路径全部使用 pathlib。

## 31. 性能与容量

确认容量边界：

- 单 Project 最多 10 万 Span。
- 单 Session 最多 5000 Span。

设计措施：

- Span 和日志批量写入。
- Session 列表 Cursor 分页。
- Project、session_id、turn_id、trace_id、span_id 建索引。
- start_sequence 和 started_at 建组合索引。
- Payload 延迟加载和压缩。
- 全文索引与结构化表分离。
- Graph Projection 缓存。
- Expanded 和节点导航虚拟化。
- Aggregated 按 Turn 构建。
- 历史对比只查询用户选择的 Session。

达到或超过边界时不应崩溃。UI 可以提示缩小范围、选择 Turn 或关闭历史对比。

## 32. 失败处理

### 32.1 SDK Fail-Open

默认情况下，以下错误不影响 Agent 业务返回：

- 存储短暂不可用。
- 序列化失败。
- 自动识别适配器版本不兼容。
- 日志队列写入失败。
- OTLP 出口不可用。

错误进入 AgentTrace 内部诊断日志，并在下一次可用 Session 上显示采集警告。

### 32.2 Strict Mode

测试环境可以开启 strict_mode：

- 序列化失败抛出。
- 写入失败抛出。
- 无法 flush 抛出。
- 集成版本不支持时启动失败。

Strict Mode 不建议生产 Agent 默认开启。

### 32.3 数据库故障

- SQLite 损坏：停止写入并提示数据库路径，不自动删除。
- PostgreSQL 断连：有限重试，队列受上限保护。
- ClickHouse 写入失败：批次重试并记录失败计数。
- Migration 失败：禁止继续写入，保留原数据。

## 33. 测试策略

### 33.1 单元测试

- Session 和 Turn 上下文。
- 装饰器嵌套。
- logical_node_key。
- Expanded 和 Aggregated 构建。
- 循环、分支、并行和合并。
- 脱敏规则。
- 序列化。
- 保留策略。

### 33.2 调用形态测试

- 同步正常返回和异常。
- 异步正常返回、异常、取消和超时。
- 生成器正常耗尽、close、提前停止和异常。
- 异步生成器正常耗尽、aclose、取消、提前停止和异常。

### 33.3 集成测试

- OpenAI 支持版本矩阵。
- Anthropic 支持版本矩阵。
- LangChain 回调。
- LangGraph 节点和循环。
- 已有 OTel Provider 共存。
- 多 Instrumentor 去重。
- logging、structlog、loguru。

外部模型请求使用可控 Mock Server，不要求测试访问公网。

### 33.4 存储契约测试

同一套 QueryBackend 契约测试运行于：

- SQLite。
- PostgreSQL。
- ClickHouse。

验证分页、搜索、Graph、删除、固定和清理语义一致。

### 33.5 前端测试

- 会话列表与筛选。
- 全文搜索定位。
- 三栏联动。
- Turn 范围切换。
- 历史路径开关。
- 5000 节点导航虚拟化。
- JSON 大内容。
- 面板拖动和最小宽度。
- 1280、1440、1920 桌面视口截图。

### 33.6 跨平台测试

CI 覆盖：

- Windows。
- macOS。
- Linux。
- Python 3.10、3.11、3.12、3.13、3.14。

至少验证安装、SQLite、CLI 启动、基础装饰器和前端静态资源加载。

## 34. 验收场景

### 34.1 多轮会话

同一 session_id 连续执行三次 Turn。界面应显示三个 Turn，并在 Whole Session 模式连接每轮 Output 与下一轮 User Input。

### 34.2 循环

Planner、Tool、Planner、Tool、Planner 实际执行：

- Expanded 显示五个独立实例。
- Aggregated 显示 Planner 和 Tool 两个逻辑节点。
- Planner 和 Tool 之间存在实际循环边。
- 节点显示正确调用次数。

### 34.3 分支并行

Agent 并行调用两个 Tool：

- Expanded 树和瀑布显示并行重叠。
- Aggregated 显示两个实际分支。
- 不生成未调用的第三个 Tool。

### 34.4 节点联动

从 Aggregated 选择调用三次的 Tool：

- Expanded 展开三次实例。
- 底部导航器只显示这三次。
- 选择第二次后详情显示第二次输入输出。

### 34.5 历史对比

当前 Session 未调用 Retriever，选中的历史 Session 调用过：

- 默认不显示 Retriever。
- 开启历史路径后以灰色虚线显示。
- 关闭后恢复当前实际路径。

### 34.6 流式输出

异步生成器返回多个 Chunk：

- Span 在流结束后完成。
- 输出标签展示合并文本和 Chunk 数。
- 调用方提前停止时标记 incomplete。

### 34.7 脱敏

Prompt、Tool 参数和日志包含 API Key、Bearer Token、手机号和身份证：

- 存储内容已脱敏。
- 全文索引中不存在原文。
- AgentTrace OTLP 默认不发送原文。
- UI 显示脱敏标记。

### 34.8 存储替换

相同采集样例分别写入 SQLite、PostgreSQL 和 ClickHouse，三种 QueryBackend 返回相同 Session、Turn、Expanded、Aggregated 和详情语义。

## 35. 风险与取舍

### 35.1 自动识别维护成本

LLM 和 Agent SDK 更新频繁，内部方法包装容易失效。

措施：

- 优先使用官方 Callback 和 OpenTelemetry Instrumentor。
- 适配器独立版本和测试矩阵。
- 不兼容时降级，不影响业务。
- 装饰器始终作为可靠兜底。

### 35.2 流程关系不是纯调用树

parent_span_id 只能表达嵌套，不能完整表达串行前驱和合并。

措施：

- 额外记录 predecessor_span_ids。
- 优先使用框架事件和 Span Link。
- 时间推导只做保守补充。

### 35.3 完整 Payload 成本

完整输入输出会快速增加本地存储。

措施：

- Payload 压缩。
- 30 天或 2 GB 保留策略。
- 固定 Session 例外。
- 按需加载。

### 35.4 脱敏误判和漏判

通用正则无法保证识别所有业务敏感数据。

措施：

- 写入前多层脱敏。
- 支持字段路径和自定义函数。
- 提供脱敏测试工具。
- 文档明确默认规则不是合规承诺。

### 35.5 历史流程跨版本混淆

V1 不记录 Agent 版本，同一 Project 的历史流程可能来自不同代码。

措施：

- 历史对比必须手动选择 Session。
- 不默认聚合项目全部历史。
- UI 清楚展示对比 Session ID 和时间。

### 35.6 OpenTelemetry 采样

已有 Provider 可能丢弃 Span，导致 AgentTrace 链路不完整。

措施：

- 本地自建 Provider 默认 AlwaysOn。
- 尊重已有 Provider。
- 检测缺失关系并标记 incomplete。
- 文档说明本地排查推荐采样配置。

## 36. 建议实施阶段

本节只定义未来实施顺序，当前不执行。

### 阶段 1：核心采集与 SQLite

- Canonical Model。
- Session、Turn、Trace、Span 上下文。
- 全部装饰器形态。
- 脱敏和序列化。
- SQLite Writer 和 QueryBackend。
- Expanded 与 Aggregated 构建。

### 阶段 2：本地 Web 工作台

- FastAPI 查询 API。
- 会话列表。
- 三栏联动。
- 节点导航器。
- 全文搜索。
- 保留和设置页。

### 阶段 3：日志与自动识别

- logging、structlog、loguru。
- OpenAI、Anthropic。
- LangChain、LangGraph。
- 去重和版本矩阵。

### 阶段 4：扩展存储与 OTel

- PostgreSQL。
- ClickHouse。
- OTLP。
- 自定义插件契约。
- Schema Migration。

### 阶段 5：质量与发布

- 三平台 CI。
- Python 3.10 至 3.14。
- 性能和容量验证。
- Playwright 桌面截图与交互验证。
- wheel 构建和安装验证。

## 37. 最终范围摘要

AgentTrace V1 将提供：

- pip 安装和本地 Web UI。
- 多项目和 Session 多轮会话。
- 一 Turn 一 Trace。
- Expanded 实际调用链。
- Aggregated 已观测流程图。
- 手动历史路径对比。
- 三栏与节点导航器联动。
- 完整文本和 JSON 输入输出。
- 写入前脱敏。
- logging、structlog、loguru。
- OpenAI、Anthropic、LangChain、LangGraph 自动识别。
- SQLite、PostgreSQL、ClickHouse 完整读写。
- OTLP 只写。
- OpenTelemetry 兼容。
- 全文搜索和本地保留策略。

AgentTrace V1 不会提供：

- 实时监控。
- 团队协作。
- 移动端。
- 导出。
- 重放和重跑。
- 多模态。
- 未执行路径推断。

## 38. 参考资料

- Langfuse Agent Graphs：<https://langfuse.com/docs/observability/features/agent-graphs>
- Langfuse Sessions：<https://langfuse.com/docs/observability/features/sessions>
- LangSmith Studio：<https://docs.langchain.com/langsmith/studio>
- OpenTelemetry W3C Trace Context：<https://www.w3.org/TR/trace-context/>
- OpenTelemetry GenAI Semantic Conventions：<https://github.com/open-telemetry/semantic-conventions-genai>
- OpenLLMetry：<https://github.com/traceloop/openllmetry>
- AgentOps：<https://github.com/AgentOps-AI/agentops>
- Opik：<https://github.com/comet-ml/opik>
