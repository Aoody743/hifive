# 02 · 系统架构与反代接入方案 — HFI AI Platform

## 1. 最优技术栈选型与论证

结合“**必须完美承载 React 19 + Tailwind v4 的 Liquid Glass WebGL2 引擎**”与“**高并发流式 AI API 网关低延迟、高开发效率**”两大核心约束，选定以下全栈 TypeScript 技术方案：

| 层次 | 选型方案 | 选型依据 |
| --- | --- | --- |
| **工程结构** | **pnpm Workspace Monorepo** (`apps/web`, `apps/server`, `packages/shared`, `deploy/`) | 前后端共享 Zod Schema、TypeScript 类型、错误码与模型能力定义，消除接口漂移；单仓一次拉起。 |
| **前端框架** | **Vite 6+ + React 19 + TypeScript** | 控制台属重交互登录态应用，无需 SSR 首屏开销；直接原生匹配 `liquid-glass` 的 React 19 + Vite + Tailwind v4 编译管线，开发热更新最快、零 RSC 边界摩擦。 |
| **前端样式与动效** | **Tailwind CSS v4 + Liquid Glass UI + TanStack Router / Query v5 + Zustand** | 原样拷贝 [liquid-glass](../liquid-glass/src/components/liquid-glass)（锁定 `@ui-sdk/core@0.1.0-beta.13` 与 `@ui-sdk/react@0.1.0-beta.13`）；数据表格用 `@tanstack/react-table`，图表用 `Recharts`，图标用 `@hugeicons/react`。 |
| **后端运行时与框架** | **Node.js 22 LTS + Hono (`@hono/node-server`)** | 原生支持 Web Standard `Request` / `Response` / `ReadableStream`，SSE 流式转发零缓冲、内存占用低；原生支持 `fetch` + `AbortSignal` 级联断流；生态成熟、Linux 容器镜像稳定（且与 `magpie-aws-quick` 的 Node ≥ 22 要求完全对齐）。 |
| **数据库与 ORM** | **PostgreSQL 16 + Drizzle ORM** | `request_logs`、`credit_transactions` 需要强 ACID 事务与外键约束；Drizzle 类型安全、SQL 可控、迁移轻量、无重型运行时开销。 |
| **缓存与实时协调** | **Redis 7**（提供单机内存降级适配层） | 承担滑动窗口限流（RPM/TPM）、AWS Quick 单账号并发信号量（Semaphore）、429 冷却状态（TTL）、API Key 热缓存与实时失效。 |
| **安全与加密** | **Argon2id + Jose (JWT) + Node `crypto` AES-256-GCM** | Argon2id 存储用户密码；上游 API Key / OAuth 凭据经 `MASTER_ENCRYPTION_KEY` AES-256-GCM 密文落库；对外 `sk-hfi-*` 仅存 SHA-256 哈希。 |

---

## 2. Monorepo 目录结构规划

```text
HFI API/
├── docs/                           # 本套设计与开发文档
├── liquid-glass/                   # 上游 Liquid Glass UI 只读参考仓库
├── apps/
│   ├── web/                        # React 19 + Vite + Tailwind v4 控制台前端
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── liquid-glass/   # 从 reference 原样拷贝的组件（禁止魔改）
│   │   │   │   ├── ui/             # 极简纯 Tailwind 表格/表单/布局骨架
│   │   │   │   └── business/       # 业务复合组件（Key 生成弹窗、客户端代码片段器等）
│   │   │   ├── routes/             # TanStack Router 路由页面
│   │   │   ├── hooks/              # TanStack Query hooks & theme/SSE hooks
│   │   │   └── stores/             # Zustand 状态（Auth / 主题 / 全局搜索）
│   └── server/                     # Hono + Drizzle AI 网关与控制面后端
│       ├── src/
│       │   ├── adapters/           # 可插拔上游适配器（Magpie/AWS Quick/OpenAI/Anthropic/NewAPI...）
│       │   ├── gateway/            # 数据面：鉴权、限流、协议标准化、路由调度、SSE转发、计费结算
│       │   ├── console/            # 控制面：/api/v1/* 业务接口
│       │   ├── db/                 # Drizzle schema、migrations、seed
│       │   ├── redis/              # Redis 客户端、信号量、滑动窗口限流、冷却表
│       │   └── security/           # Argon2id、AES-256-GCM Vault、SHA-256 Key 工具
├── packages/
│   └── shared/                     # 前后端共享 Zod Schema、错误码、模型/渠道枚举类型
└── deploy/
    ├── docker-compose.yml          # Postgres + Redis + Magpie + HFI Server + Caddy
    ├── Caddyfile                   # HTTPS 反向代理（显式关闭 SSE 缓冲）
    └── .env.example                # 环境变量模板
```

---

## 3. 整体架构图

```mermaid
flowchart TB
    subgraph Clients["客户端生态"]
        CC["Claude Code<br/>(/v1/messages)"]
        CDX["Codex / OpenCode / Cursor<br/>(/v1/responses · /v1/chat/completions)"]
        WEB["HFI AI Platform<br/>(React 19 + Liquid Glass)"]
    end

    subgraph Edge["Linux 入口层"]
        CADDY["Caddy / Nginx<br/>HTTPS + flush_interval -1 (SSE零缓冲)"]
    end

    subgraph HFI["HFI Server (Node 22 + Hono)"]
        CP["Control Plane (/api/v1/*)<br/>用户 · Key · 渠道 · 路由 · 日志 · 账本"]
        DP["Data Plane (/v1/*)<br/>协议解析 → Key鉴权/限流 → 额度预占 → 路由调度 → SSE转发 & 结算"]
        VAULT["Credential Vault (AES-256-GCM)"]
        ADAPT["UpstreamAdapter Registry (SPI)"]
    end

    subgraph State["状态与存储"]
        PG["PostgreSQL 16<br/>业务表 + 分区日志"]
        REDIS["Redis 7<br/>并发信号量 · RPM/TPM限流 · 429冷却 · Key缓存"]
    end

    subgraph Upstreams["Linux 同机 / 远程反代与上游"]
        MAGPIE["Magpie Headless Docker<br/>Gateway :3425 · WebUI :3430"]
        QUICK_PLUG["magpie-aws-quick 插件 / bin/serve.mjs<br/>OAuth PKCE → AWS Quick WS"]
        OTHER["主流反代 / 官方渠道<br/>New-API · CLIProxyAPI · OpenRouter · Anthropic · OpenAI · Gemini"]
    end

    CC & CDX --> CADDY
    WEB --> CADDY
    CADDY --> CP & DP
    CP <--> PG
    CP <--> VAULT
    DP <--> REDIS
    DP --> PG
    DP --> ADAPT
    ADAPT --> MAGPIE
    MAGPIE --> QUICK_PLUG
    ADAPT --> QUICK_PLUG
    ADAPT --> OTHER
```

---

## 4. 数据面核心请求生命周期（时序图）

```mermaid
sequenceDiagram
    autonumber
    actor Client as AI 客户端 / 浏览器
    participant GW as HFI Data Plane (/v1/*)
    participant Redis as Redis (缓存/限流/信号量)
    participant DB as PostgreSQL (账本/日志)
    participant Sched as 路由调度器
    participant Up as Magpie / AWS Quick / 其他上游

    Client->>GW: POST /v1/chat/completions (Bearer sk-hfi-..., stream: true)
    GW->>Redis: 1. 校验 API Key 哈希 + 归属用户状态 + 模型白名单
    GW->>Redis: 2. 滑动窗口检查 RPM / TPM + 检查余额 >= 最低预占门槛
    GW->>Redis: 3. 原子预占信用额度 (reserve_id, TTL=120s)
    GW->>Sched: 4. 匹配虚拟模型路由规则，过滤掉 cooldown/满并发账号
    Sched->>Redis: 5. 获取选定账号并发锁 (INCR inflight <= max_concurrency)
    Sched->>Up: 6. 通过 UpstreamAdapter 转发请求 (附带 x-magpie-session 等上下文头)
    alt 首个字节前返回 429 / 503 / 额度耗尽
        Up-->>Sched: 429 + Retry-After / resetsAt
        Sched->>Redis: 释放当前账号锁 + 标记该账号 cooldown_until
        Sched->>Up: 自动 Failover 至同组下一可用账号或备用 Fallback 渠道
    end
    Up-->>GW: 7. 返回 SSE 流 (边读边吐，监听 client AbortController)
    GW-->>Client: 实时透传 / 协议转译 SSE Chunk
    Up-->>GW: 8. 流结束 (含 usage: input/output/cache_read tokens)
    GW->>Redis: 释放账号并发锁 + 释放预占额度
    GW->>DB: 9. 事务结算实际扣费 (credit_transactions) + 异步写入 request_logs
```

---

## 5. Linux 服务器部署与 Magpie + AWS Quick 深度适配方案

经对本地 magpie-aws-quick（v0.1.20）与 Magpie 官方容器文档的深度核实，**在 Linux 服务器上部署 Magpie + AWS Quick 并作为 HFI 后端上游完全可行**。

### 5.1 两种已验证的 Linux 运行拓扑

| 方案 | 运行形态 | 适用场景 | 优缺点 |
| --- | --- | --- | --- |
| **方案 A（推荐）：官方 Headless Docker + 插件体系** | 运行 `ghcr.io/yetone/magpie:latest` 容器，启动命令 `web --addr 0.0.0.0:3430 --no-open`，映射内部端口 `:3425`（API 网关）与 `:3430`（Web 管理台，受 `MAGPIE_WEB_KEY` 保护），挂载 `/config` 持久化目录（宿主机目录属主设为 `uid 65532`）。 | 需要复用 Magpie 原生多平台插件生态（`aws-quick`、以及你本机已装的 `doubao-work`、`workbuddy`、`zcode`、`dia`、`croli` 等）、使用 Magpie 内置用量面板和自动路由。 | **功能最全**；容器自带无头浏览器/远程 OAuth 复制回调机制；HFI 通过 `magpie_gateway` 适配器直连内网 `http://magpie:3425/v1`。 |
| **方案 B（极简轻量）：独立运行 `magpie-aws-quick` 桥接器** | Linux 宿主机或轻量 Node 22 容器直接拉取 `magpie-aws-quick` 包，执行 `PORT=3426 PROXY_TOKEN=xxx node bin/serve.mjs`。 | 仅需反代 AWS Quick 账号、希望用 HFI 自身完全接管每一个独立账号的调度与隔离（每账号可起一个进程或隔离配置目录）。 | **资源占用极低**（无需运行完整 Magpie），HFI 通过 `aws_quick_bridge` 适配器直连 `http://127.0.0.1:3426/v1`。 |

### 5.2 Linux 无头环境下 AWS Quick OAuth 登录机制

在没有桌面环境和显示器的 Linux 服务器上，**不需要安装 Amazon Quick 桌面端**，也不需要拉起 `quickwork-agent --outpost-only`：
1. `magpie-aws-quick` 内置了完整的 **OIDC + PKCE 浏览器重放登录**（针对 consumer / social 账号）。
2. 在 Magpie Web UI（通过 SSH 隧道或受保护内网访问 `:3430/?k=<MAGPIE_WEB_KEY>`）中选择“复制登录地址（不自动打开浏览器）”。
3. 在你本地 Mac/PC 的浏览器打开该 URL 完成 AWS Quick 登录；由于服务器 `127.0.0.1` 回调在本地不可达，浏览器地址栏会停在回调 URL，将其完整复制回 Magpie 输入框（按插件文档：首次粘贴记录账号信息、第二次粘贴完成授权交换，15 分钟内有效）。
4. 成功后凭证保存在 `/config` 或 `oauth-sessions.json`（权限 `0600`），约 1 小时有效的 `id_token` 过期时自动用轮换的 `refresh_token` 静默续期。

> [!WARNING]
> **必须规避的两项上游限制**：
> 1. **多账号登录防串号**：添加第 2 个 AWS Quick 账号时，**绝不能在同一个浏览器会话中点击“退出登录”再登新号**（退出会吊销第 1 个账号的 refresh token），必须使用**浏览器无痕窗口或独立 Profile**。
> 2. **企业 IdP 租户限制**：若账号属于非 Amazon 社交 IdP 的企业 SSO 租户，无头 OAuth 通道无法完成签发，这类账号只能通过桌面端本地凭据方式运行，不适合无头 Linux 直连。

### 5.3 HFI 网关针对 AWS Quick 协议特性的专项工程适配

基于 PROTOCOL.zh-CN.md 的实测事实，HFI 后端在调度和适配器层面专门做出如下适配：

1. **严格并发控制（`maxConcurrency: 2`）**：
   - `magpie-aws-quick` 声明每个账号最大并发为 `2`，且同一 `thread_id` 不允许并发请求。HFI 的 `UpstreamAccount` 表显式记录 `max_concurrency`（对 AWS Quick 默认初始化为 `2`），调度器通过 Redis 信号量保证绝不超发。
2. **模型档位与能力元数据适配**：
   - AWS Quick 上游不接受任意模型 ID，而是 4 个路由档位：`fast`、`balanced`、`smart`、`advanced`。HFI 虚拟模型允许将对外名称（如 `claude-opus-4.5`、`hfi-smart`）映射至 `smart`，并记录上游回传的实际 `resolved_model_id`（如 `us.anthropic.claude-opus-5-5`）。
   - **参数清洗**：AWS Quick 服务端忽略 `temperature` 等采样参数（`capabilities.temperature: false`），但支持 `thinking_effort`（`off|low|medium|high|max`）。适配器支持按渠道配置透传 `X-Magpie-Effort` 头或 `reasoning_effort` 字段。
3. **三级 Thread 复用与会话亲和传递**：
   - 正常对话中，客户端会重发完整历史，而 `magpie-aws-quick` 依赖 `x-magpie-session` 会话亲和头进行“增量哈希链 -> 模糊锚点 -> 网关会话键”三级续接（命中服务端 prompt cache，显著降低 67k 内置系统提示词与 ~64KB 单帧限制的压力）。
   - HFI 数据面若检测到客户端传入 `X-HFI-Session-Id` / `x-magpie-session` 或 Anthropic `metadata.user_id`，自动在单次会话生命周期内稳定透传亲和头，并尽量保持对同一上游账号的粘滞（Sticky Affinity），仅当该账号进入冷却时才故障转移。
4. **“伪 200”限流与快速熔断冷却**：
   - AWS Quick 额度耗尽时可能返回内容为 `"You've reached your usage limit…"` 的文本，插件会将其转为 HTTP 429 并附带 `Retry-After` / `resetsAt`。HFI 调度器一旦在流开始前收到 429 或 503，**立即解析 `Retry-After`（默认 60s~300s）写入 Redis 冷却键并无感切换至同组另一账号**，避免用户端报错。
5. **64KB 单帧上限保护（413 处理）**：
   - 当超长上下文或工具定义在插件侧压缩后仍触发 HTTP 413 时，HFI 记录清晰错误码而不触发无意义的跨账号盲目重试（避免污染其他账号并发）。

---

## 6. 可插拔通用反代适配器架构 (`UpstreamAdapter` SPI)

为了让平台不仅服务于 Magpie/AWS Quick，还能随时接入各种主流反代（New-API / One-API / CLIProxyAPI / Litellm / OpenRouter / 官方 API / 自研 HTTP 桥接），所有上游通信都必须经过统一的 TypeScript SPI 接口：

```typescript
export type IngressProtocol = 'openai_chat' | 'openai_responses' | 'anthropic_messages'

export interface NormalizedRequest {
  traceId: string
  protocol: IngressProtocol
  virtualModel: string
  upstreamModel: string
  stream: boolean
  sessionAffinityKey?: string
  reasoningEffort?: 'off' | 'low' | 'medium' | 'high' | 'max'
  rawBody: Record<string, unknown>
  headers: Record<string, string>
}

export interface UpstreamExecutionContext {
  provider: UpstreamProviderConfig
  account: DecryptedUpstreamAccount
  signal: AbortSignal
  timeoutMs: number
}

export interface UpstreamUsage {
  inputTokens: number
  outputTokens: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  resolvedModelId?: string
}

export interface UpstreamAdapter {
  readonly kind: ProviderKind

  /** 校验上游配置/秘钥格式 */
  validateConfig(config: unknown): void

  /** 执行对话请求（返回标准 Web Response，流式为 SSE ReadableStream + 提取器回调） */
  invoke(req: NormalizedRequest, ctx: UpstreamExecutionContext): Promise<{
    response: Response
    usagePromise: Promise<UpstreamUsage | null>
  }>

  /** 拉取可用模型清单（不支持则返回静态预设列表） */
  listModels(ctx: UpstreamExecutionContext): Promise<DiscoveredModel[]>

  /** 连通性探测 */
  healthCheck(ctx: UpstreamExecutionContext): Promise<{ ok: boolean; latencyMs: number; message?: string }>

  /** 可选：读取上游账号额度/分钟窗口（如 Magpie/AWS Quick 用量接口） */
  fetchQuota?(ctx: UpstreamExecutionContext): Promise<UpstreamQuotaSnapshot | null>
}
```

### 6.1 预留适配器清单

| `provider_kind` | 说明 | 核心协议 / 特性 |
| --- | --- | --- |
| `magpie_gateway` | Magpie Headless 网关 (`:3425`) | OpenAI Chat / Responses / Anthropic Messages 原生多端点，支持 `x-magpie-session`、`X-Magpie-Effort`、Web UI 用量同步接口 |
| `aws_quick_bridge` | `magpie-aws-quick` 独立服务 (`bin/serve.mjs` `:3426`) | OpenAI Chat Completions 透传，`maxConcurrency: 2`，429 `resetsAt` 解析，`fast/balanced/smart/advanced` 预设 |
| `openai_compat` | 标准 OpenAI 兼容端点（官方 / vLLM / SGLang / DeepSeek / Groq） | `/v1/chat/completions` + `/v1/responses` + `/v1/models` |
| `anthropic_compat` | 标准 Anthropic Claude 兼容端点 | `/v1/messages` 原生透传 + OpenAI Chat 双向转换 |
| `gemini_compat` | Google Gemini REST / OpenAI 兼容模式 | 支持 Gemini `generateContent` 或兼容端点转换 |
| `new_api_relay` | New-API / One-API / Veloera 等聚合反代 | OpenAI 兼容 + 支持额度查询接口扩展 |
| `cli_proxy_api` | CLIProxyAPI 等本地 OAuth 代理网关 | OpenAI / Claude Code 兼容格式，多账号池状态读取 |
| `openrouter` | OpenRouter 聚合网关 | 附带 `HTTP-Referer`、`X-Title` 与原生 `usage.cost` 透传 |
| `litellm` | LiteLLM Proxy | 标准 OpenAI 兼容 + `x-litellm-*` 响应头解析 |
| `custom_http` | 自定义 HTTP 规则模板 | 允许配置自定义路径、鉴权头名称、参数映射与响应提取规则 |

---

## 7. 入口协议转换与计费一致性设计

### 7.1 三协议统一转换矩阵

- **OpenAI Chat (`POST /v1/chat/completions`)**：作为内部规范化核心，直通 `openai_compat` / `magpie_gateway` / `aws_quick_bridge`；对 `anthropic_compat` 自动转换为 Anthropic Messages 格式并转译流式事件（`content_block_delta` <-> `choices[0].delta`）。
- **Anthropic Messages (`POST /v1/messages`)**：供 **Claude Code** 直接接入；若目标上游本身支持 Anthropic 端点（如 `magpie_gateway`、直连 Anthropic），**优先原样零损耗透传**；若目标仅支持 OpenAI Chat（如 `aws_quick_bridge` 独立进程），则在 HFI 内部完成 Messages -> Chat Completions 请求转换及 SSE 事件块反向合成（`message_start` / `content_block_delta` / `thinking_delta` / `message_delta` / `message_stop`）。
- **OpenAI Responses (`POST /v1/responses`)**：供新版 Codex / Agent SDK 接入；支持透传至支持 Responses 的上游或降级转译至 Chat Completions。

### 7.2 预占-流式-结算（Reserve-Stream-Settle）账本模型

为防止大并发请求穿透用户余额：
1. **预占（Reserve）**：在放行上游请求前，按“基础最低预留额（如 `$0.01` 或估算 `max_tokens` 成本）”在 Redis 执行原子扣减检查；若不足直接 `402 Insufficient Quota`。
2. **流式监听与断流保护**：透传 SSE chunk 时，边解析 `usage` / `turn_usage` 数据块，边通过 `TransformStream` 实时输出；若客户端主动断开（`req.raw.signal.aborted`），立即触发 `AbortController.abort()` 中止上游连接，节省上游额度（尤其避免 AWS Quick 后台空跑），并按已输出估算 Token 结算。
3. **最终结算（Settle）**：请求结束后释放 Redis 预占，在 PostgreSQL 单个事务内依据 `model_pricing` 精确扣减用户 `credit_balance` 并插入 `credit_transactions` 负向消费流水。
