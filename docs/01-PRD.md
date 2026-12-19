# 01 · 产品需求文档 (PRD) — HFI AI Platform

## 1. 产品愿景与核心目标

**HFI AI Platform** 旨在将个人或团队手中的异构 AI 算力与订阅凭据（尤其是基于 **Magpie + AWS Quick** 的反代账号池，以及 OpenAI / Anthropic / Gemini / New-API / CLI-Proxy / OpenRouter 等主流上游）统一汇聚为一个**安全、可观测、可分发、可限流计费**的企业级 AI API 网关与可视化控制台。

### 核心痛点与解决思路

| 痛点 | HFI AI Platform 的解决方案 |
| --- | --- |
| 原生反代（如 Magpie 本机端）只适合个人使用，缺乏多用户分发、额度隔离与统一 `sk-hfi-*` API Key 体系 | 在 Magpie/上游之上构建独立控制面与数据面，支持 RBAC 用户体系、独立 API Key 签发、额度预算与速率限制 |
| AWS Quick 单账号并发上限低（`maxConcurrency: 2`），额度窗口耗尽易报错（429/伪 200） | 在网关调度层内置多账号连接池、单账号并发信号量、429 `Retry-After` 冷却标记与跨账号自动故障转移（Failover） |
| AI 编程客户端协议割裂（Claude Code 走 Anthropic `/v1/messages`，Codex 走 Responses API，通用客户端走 Chat Completions） | 入口层同时暴露三大标准协议端点，按需透传或协议互转，前端 API Key 页提供一键客户端配置生成 |
| 传统后台管理系统界面沉闷、缺乏现代交互质感 | 基于 `bilalgursen/liquid-glass` WebGL2 光学物理体系与浅色/深色主题，实现桌面级流畅触感体验 |

---

## 2. 用户角色与权限矩阵 (RBAC)

系统内置三种角色，通过最小权限原则隔离数据访问与运维能力：

| 功能域 / 权限 | `super_admin`（超级管理员） | `admin`（运营/运维管理员） | `user`（普通开发者用户） |
| --- | :---: | :---: | :---: |
| 个人仪表盘与用量统计 | ✅ 全部 | ✅ 全部 | ✅ 仅本人 |
| 签发与管理个人 API Key (`sk-hfi-*`) | ✅ | ✅ | ✅（受最大 Key 数量限制） |
| 查看模型列表与费率表 | ✅ | ✅ | ✅（仅可见被授权分组的模型） |
| 在线 Chat Playground 调试 | ✅ | ✅ | ✅（消耗个人额度） |
| 查看请求调用日志与排障详情 | ✅ 全部用户 | ✅ 全部用户 | ✅ 仅本人（脱敏上游信息） |
| 兑换充值码 / 查看个人流水 | ✅ | ✅ | ✅ |
| 用户管理（新建/禁用/调额/重置密码） | ✅ | ✅（不可操作 super_admin） | ❌ |
| 生成与作废兑换码 | ✅ | ✅ | ❌ |
| 上游提供商与账号池管理（含 Magpie / AWS Quick 接入） | ✅ | ✅ | ❌ |
| 虚拟模型映射、路由策略与故障转移配置 | ✅ | ✅ | ❌ |
| 系统全局配置、管理员提升/降级、安全审计日志 | ✅ | ⚠️ 只读审计 | ❌ |

---

## 3. 功能模块详细需求与验收标准

### 模块一：概览仪表盘与可观测遥测（Dashboard & Telemetry）
- **需求描述**：提供直观的实时消耗与系统健康度概览。
- **核心功能**：
  1. **KPI 核心卡片**：今日/本月请求数、总 Token 消耗（Input / Output / Cache Read）、预计消费金额（USD/积分）、平均首字延迟（TTFT）与成功率；数值变化使用 `GlassCounter` 滚轮动效呈现。
  2. **时间维度切换**：通过 `GlassTabs` 切换 `24h` / `7d` / `30d`。
  3. **可视化图表**：请求量与 Token 趋势折线/面积图、模型调用分布柱状图（使用 Recharts，外置普通容器并隔离快照）。
  4. **上游池健康速览（管理员）**：展示当前在线的 Magpie 节点状态、AWS Quick 可用账号数、冷却中账号数与当前并发占用率。
- **验收标准**：
  - 切换时间范围后 500ms 内完成数据刷新；无数据时呈现规范空态引导（如引导创建第一个 API Key）。

### 模块二：账号管理、额度与兑换码（Users, Credits & Redemption）
- **需求描述**：完整的用户注册/后台开户、余额与额度账本、以及兑换码分发体系。
- **核心功能**：
  1. **认证与邮箱注册**：支持“邮箱 + 6 位数字验证码 + 密码”自助注册与登录（scrypt/Argon2id 哈希）、通过邮箱验证码重置密码、HttpOnly Cookie 刷新令牌 + Access Token；支持后台配置是否开启注册与是否强制邮箱验证。
  2. **SMTP 邮件服务与模板引擎**：内置 Nodemailer SMTP 驱动与 5 套响应式 HTML/纯文本双语邮件模板（注册验证码、密码重置、密钥安全告警、额度与冷却预警、SMTP 连通测试）；未配置 SMTP 时自动降级为控制台 `dev_preview` 模式，便于开发调试。
  3. **额度账户体系**：每个用户拥有独立可用额度（Credits / USD 等价单位）、已用额度、过期时间与硬性/软性配额预警。
  4. **不可变交易流水（Ledger）**：所有充值、管理员手动调额、兑换码核销、API 消费结算均写入 `credit_transactions`，支持按时间与类型筛选对账。
  5. **兑换码系统**：管理员批量生成指定面值、有效期、可核销次数的兑换码（`HFI-XXXX-XXXX-XXXX`）；用户在个人额度页输入即可核销入账。
- **验收标准**：
  - 并发请求下使用“预占-流式-结算”账本事务，绝不出现余额扣成负数的超卖竞态；每次余额变动均有唯一可追溯的 `transaction_id`。

### 模块三：API Key 生命周期与客户端一键接入（API Keys & Client Snippets）
- **需求描述**：允许用户自主创建多个面向不同用途的 API Key，并实现精细化管控。
- **核心功能**：
  1. **Key 签发与安全存储**：生成格式为 `sk-hfi-<random>` 的密钥；**完整明文仅在创建成功弹窗中展示一次**，服务端仅存 SHA-256 哈希与脱敏前缀（如 `sk-hfi-9a3f...c812`）。
  2. **精细化约束**：可为单个 Key 配置别名、总额度上限（Quota Cap）、过期时间、允许调用的模型白名单、每分钟请求数（RPM）与每分钟 Token 数（TPM）限流、IP 白名单（可选）。
  3. **状态控制与撤销**：一键启用/禁用（`Switch`）、编辑配额、删除撤销（需二次确认 `GlassDialog`）。
  4. **一键客户端接入生成器**：选中任意 Key 后，通过 `GlassTabs` + `GlassSelect` 一键复制开箱即用的环境变量/配置文件：
     - **Claude Code**（`ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN`）
     - **Codex CLI / OpenCode**（`OPENAI_BASE_URL` + `OPENAI_API_KEY`）
     - **Cursor / 通用 OpenAI SDK**（`baseURL` + `apiKey` + `curl` 测试命令）
- **验收标准**：
  - 禁用或超过限额的 Key 在 1 秒内（Redis 缓存失效）于网关侧拦截并返回标准 `401` / `402` / `429` JSON 错误。

### 模块四：上游提供商与反代账号池管理（Upstream Providers & Account Pool）
- **需求描述**：系统的核心后端能力——以 **Magpie + AWS Quick** 为核心样板，同时兼容主流 AI 反代与官方直连渠道。
- **核心功能**：
  1. **提供商（Provider）管理**：
     - 预设类型模板：`magpie_gateway`（Magpie 网关）、`aws_quick_bridge`（`magpie-aws-quick` 独立代理或桥接）、`openai_compat`、`anthropic_compat`、`gemini_compat`、`new_api_relay`、`cli_proxy_api`、`openrouter`、`litellm`、`custom_http`。
     - 配置 Base URL、鉴权类型（Bearer / Custom Header / mTLS 预留）、加密存储的管理秘钥（如 Magpie `MAGPIE_WEB_KEY` 或 `PROXY_TOKEN`）、自定义请求头模板与超时策略。
     - **模型自动同步（Sync）**：对 Magpie 等支持 `/v1/models` 的提供商，一键拉取可用模型列表（如 `fast`、`balanced`、`smart`、`advanced` 或自定义模型）。
  2. **多账号池（Upstream Account Pool）**：
     - 一个 Provider 下可挂载多个上游账号/凭据实例（例如多个 AWS Quick 账号分别映射到独立端口/Magpie 账号槽位，或挂载在同一个 Magpie 网关由其内部池化+外部协同调度）。
     - 每账号属性：别名、加密凭据、权重（Weight）、优先级（Priority）、最大并发上限（AWS Quick 默认 `2`）、RPM 上限、健康状态（`healthy` / `cooldown` / `exhausted` / `disabled`）、冷却截止时间（`cooldown_until`）。
     - **AWS Quick 专属运维辅助**：
       - 在新增/编辑 AWS Quick 渠道时展示内置引导与限制提醒（无痕窗口 OAuth 防串号提示、64KB 帧提示、4 档 `agent_mode` 映射说明）。
       - 支持通过 Magpie Web UI / API 同步账号用量窗口（已用分钟数 / 剩余分钟数 / 下月重置时间，或显示最近一次 `turn_usage` 与 429 `resetsAt` 状态）。
     - **一键连通性探针（Test Connection）**：实时发送轻量探测请求，显示端到端延迟、返回模型 ID（如 `resolved_model_id`）及错误诊断。
- **验收标准**：
  - 所有上游秘钥与 Token 在数据库中使用 AES-256-GCM 加密存储，任何列表/详情接口永不返回明文凭据；
  - 模拟某 AWS Quick 账号返回 HTTP 429（或 `Retry-After`）时，调度器立即将其置为 `cooldown` 状态并在同一请求内无缝切换至备用账号重试（首字输出前）。

### 模块五：虚拟模型、路由策略与计费定价（Models, Routing & Pricing）
- **需求描述**：将底层的异构模型ID（如 AWS Quick 的 `smart`、`fast`）包装为对用户友好的统一模型名（如 `claude-opus-4.5`、`hfi-smart`、`gpt-5` 等），并控制调度策略与价格。
- **核心功能**：
  1. **虚拟模型定义**：设置对外暴露的 `public_model_id`、显示名称、所属分组、支持的协议能力标签（Tool Calling / Vision / Reasoning Effort / Streaming）、上下文窗口大小。
  2. **路由与故障转移链（Routing Rules）**：为每个虚拟模型绑定多条上游路由目标（指定 Provider + 账号池 + 上游实际 `upstream_model_id`），配置：
     - 负载均衡策略：优先级优先（Priority）、加权轮询（Weighted RR）、最少并发优先（Least Inflight，**AWS Quick 强烈推荐**）。
     - 参数改写/注入：如强制注入 `X-Magpie-Effort`、`custom_prompt` 兼容开关、或丢弃 AWS Quick 不支持的 `temperature`。
     - Fallback 链：主通道（如 AWS Quick 账号池）全数冷却或超限时，自动回退至备用通道（如 Anthropic 直连 / OpenRouter / New-API）。
  3. **Token 费率配置**：按每百万 Token 单独配置 `input_price`、`output_price`、`cache_read_price`、`cache_write_price` 与渠道倍率。
- **验收标准**：
  - 用户请求虚拟模型 `hfi-smart` 时，网关能按策略路由至 `aws-quick` 的 `smart` 模型，并在日志中同时记录对外模型名与实际命中上游账号及 `resolved_model_id`。

### 模块六：请求日志、链路追踪与在线调试台（Logs & Playground）
- **需求描述**：提供全链路审计排查能力与交互式测试环境。
- **核心功能**：
  1. **请求日志（Request Logs）**：记录 `trace_id`、用户、API Key 前缀、请求协议（OpenAI Chat / Responses / Anthropic）、对外模型、命中的上游提供商与账号、状态码、TTFT、总耗时、Token 明细（含缓存命中）、计费金额、错误信息。支持按时间、状态码、模型、Key、Trace ID 多维检索与抽屉详情查看。
  2. **隐私脱敏开关**：系统设置可配置是否记录 Prompt/Completion 摘要（默认仅存元数据不存正文，保障隐私与存储体积）。
  3. **在线 Playground**：内置精简多轮对话调试台，支持切换用户自有 API Key（或管理员直接测指定渠道/账号）、选择虚拟模型、调节 `reasoning_effort`（思考深度）、开启流式输出并实时查看该次请求的 Trace 耗时与 Token 消耗。
- **验收标准**：
  - 支持在 Playground 中选择 `aws-quick / smart` 并发送流式对话，实时渲染打字机流及推理折叠块（`reasoning_content` / `thinking`），且断开浏览器连接能触发后端中断上游。

### 模块七：系统设置与安全审计（Settings & Audit）
- **核心功能**：平台名称/公告配置、注册与邮箱验证策略开关、**SMTP 服务器配置与模板预览/测试发信**、全局限流阈值、日志保留天数、数据隐私策略、关键管理动作审计日志（谁在何时新建/修改/删除了提供商、调了谁的余额、作废了哪些 Key）。

---

## 4. 版本边界规划 (MVP vs 演进阶段)

| 阶段 | 包含范围 | 明确延后（不在当期实现） |
| --- | --- | --- |
| **MVP (v1.0)** | 用户登录/RBAC、个人/管理员仪表盘、API Key 全生命周期+客户端配置生成、Magpie Gateway + `magpie-aws-quick` + OpenAI/Anthropic/New-API 兼容适配器、多账号并发/冷却调度、虚拟模型路由与 Fallback、OpenAI Chat + Anthropic Messages + Responses 三协议入口、流式转发与计费账本、基础请求日志、Playground、Liquid Glass 浅/深双主题控制台、Linux Docker Compose 一键部署 | 自助在线支付网关（Stripe/支付宝等，MVP 用管理员调额+兑换码代替）、多租户企业组织与 SSO/SAML、自定义 JS 路由脚本引擎 |
| **Phase 2** | 图像附件上传适配（AWS Quick 云端附件上传 / Vision 透传）、兑换码自助商城/Webhook 充值回调、Prometheus `/metrics` 导出与告警通知（Webhook/Telegram/飞书）、日志按月自动归档冷备 | 语音实时 WebRTC 代理、向量/Embedding 计费专有优化 |
| **Phase 3** | 多区域边缘网关节点协同、团队/组织子账户与分摊账单、精细化审计导出（CSV/Parquet） | — |
