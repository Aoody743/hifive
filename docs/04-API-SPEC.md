# 04 · API 接口规范 — HFI AI Platform

HFI Server 分为两个完全隔离的 HTTP 接口平面：
- **Part A — AI 网关数据面（`/v1/*`）**：兼容 OpenAI / Anthropic / Codex 客户端，使用 `Authorization: Bearer sk-hfi-...` 或 `x-api-key: sk-hfi-...` 鉴权。
- **Part B — 控制台管理面（`/api/v1/*`）**：供 Liquid Glass 前端控制台调用，使用 HttpOnly Session Cookie + Access Token 鉴权。

---

## Part A · AI 网关数据面 (`/v1/*`)

### 1. 通用请求头与响应头

| 方向 | Header | 说明 |
| --- | --- | --- |
| Request | `Authorization: Bearer sk-hfi-...` | OpenAI / Codex / 通用客户端鉴权头 |
| Request | `x-api-key: sk-hfi-...` | Anthropic / Claude Code 鉴权头 |
| Request | `X-HFI-Session-Id` / `x-magpie-session` | 可选，用于激活 AWS Quick 三级 Thread 复用与账号粘滞 |
| Request | `X-Magpie-Effort` | 可选，透传思考强度（`off` \| `low` \| `medium` \| `high` \| `max`） |
| Response | `X-HFI-Trace-Id` | 全链路追踪 ID（`trc_01J...`），用于日志精确定位 |
| Response | `X-HFI-Resolved-Model` | （可选开关）实际服务模型 ID（如 `us.anthropic.claude-opus-5-5`） |

### 2. 数据面核心端点

| 方法与路径 | 说明 | 核心协议特性 |
| --- | --- | --- |
| `GET /v1/models` | 列出当前 API Key 有权访问的虚拟模型 | 返回标准 OpenAI `{ object: "list", data: [{ id, object: "model", owned_by, capabilities }] }` |
| `POST /v1/chat/completions` | OpenAI Chat Completions 兼容端点 | 支持 `stream: true/false`、`tools`、`reasoning_effort`、流式返回 `stream_options.include_usage` |
| `POST /v1/responses` | OpenAI Responses API 兼容端点 | 供 Codex CLI / 新版 Agent SDK 使用，支持透传与降级转译 |
| `POST /v1/messages` | Anthropic Messages API 兼容端点 | 供 Claude Code 直接使用（含 `anthropic-version` 头、`thinking` 块、`tool_use` 与 SSE `event: content_block_delta`） |

### 3. 统一错误映射规范

```json
{
  "error": {
    "message": "Rate limit exceeded on API key (60 RPM)",
    "type": "rate_limit_error",
    "code": "hfi_key_rpm_exceeded",
    "trace_id": "trc_01JEX9K2M8..."
  }
}
```

| HTTP 状态码 | 内部 `code` 示例 | 触发场景与网关行为 |
| --- | --- | --- |
| `401` | `hfi_invalid_api_key` | Key 不存在、已撤销、已禁用或过期 |
| `402` | `hfi_insufficient_quota` | 用户余额或单 Key `quota_limit` 不足最低预占门槛 |
| `403` | `hfi_model_not_allowed` | Key 模型白名单或用户分组无权调用该模型 |
| `413` | `hfi_payload_too_large` | 超过上游单帧限制（如 AWS Quick 64KB 帧溢出），不重试直接返回 |
| `429` | `hfi_key_rpm_exceeded` / `hfi_upstream_exhausted` | 触发 Key 限流，或全部候选账号均已 429 冷却（响应附带 `Retry-After`） |
| `502` | `hfi_upstream_bad_gateway` | 上游反代返回非预期协议或连接被重置 |
| `503` | `hfi_no_healthy_upstream` | 路由组内无可用健康账号或均达并发上限 |

---

## Part B · 控制台管理面 (`/api/v1/*`)

### 1. 统一响应包络 (Response Envelope)

- **成功响应**：
  ```json
  {
    "ok": true,
    "data": { ... },
    "meta": { "page": 1, "pageSize": 20, "total": 142 }
  }
  ```
- **错误响应**：
  ```json
  {
    "ok": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Base URL must be a valid http(s) URL",
      "details": { "field": "baseUrl" }
    }
  }
  ```

### 2. 认证与个人信息 (`/api/v1/auth/*`, `/api/v1/me`)

| 端点 | 方法 | 权限 | 说明 |
| --- | --- | --- | --- |
| `/api/v1/auth/login` | `POST` | Public | 邮箱/用户名 + 密码登录，下发 HttpOnly Refresh Cookie 与 Access Token |
| `/api/v1/auth/send-code` | `POST` | Public | 发送邮箱 6 位数字验证码（支持 `register` / `reset_password`，受 60s 冷却限制） |
| `/api/v1/auth/register` | `POST` | Public | 邮箱 + 验证码 + 密码自助注册（受 `allowRegistration` 与 `requireEmailVerification` 控制） |
| `/api/v1/auth/forgot-password` | `POST` | Public | 发送密码重置验证码至绑定邮箱 |
| `/api/v1/auth/reset-password` | `POST` | Public | 凭邮箱 + 6 位验证码重置登录密码 |
| `/api/v1/auth/refresh` | `POST` | Cookie | 轮换 Refresh Token 并签发新 Access Token |
| `/api/v1/auth/logout` | `POST` | Auth | 吊销当前 Session 并清除 Cookie |
| `/api/v1/me` | `GET` | Auth | 获取当前用户信息、角色、余额、`allowed_groups` |
| `/api/v1/me/password` | `PATCH` | Auth | 修改个人密码（校验旧密码） |

### 3. 仪表盘与可观测 (`/api/v1/stats/*`)

| 端点 | 方法 | 权限 | 说明 |
| --- | --- | --- | --- |
| `/api/v1/stats/overview?range=24h\|7d\|30d` | `GET` | Auth | 用户本人（或管理员全局）KPI 汇总、趋势序列与模型分布；管理员额外返回上游健康摘要 |

### 4. API Key 管理 (`/api/v1/keys/*`)

| 端点 | 方法 | 权限 | 说明 |
| --- | --- | --- | --- |
| `/api/v1/keys` | `GET` | Auth | 分页查询个人 API Key 列表（仅返回 `key_prefix`，绝不返回明文与哈希） |
| `/api/v1/keys` | `POST` | Auth | 创建新 Key；**响应中唯一一次返回完整 `rawKey`** |
| `/api/v1/keys/:id` | `PATCH` | Auth | 更新别名、启用状态、限流（`rpmLimit`/`tpmLimit`）、`quotaLimit`、白名单 |
| `/api/v1/keys/:id` | `DELETE` | Auth | 撤销删除 Key，并立即删除 Redis 缓存 `hfi:key:{hash}` |

**`POST /api/v1/keys` 请求/响应示例**：
```json
// Request
{
  "name": "Linux Claude Code",
  "quotaLimit": 50.0,
  "rpmLimit": 60,
  "tpmLimit": 300000,
  "allowedModels": ["hfi-smart", "hfi-fast"],
  "expiresAt": null
}

// Response (201)
{
  "ok": true,
  "data": {
    "id": "8c1e...",
    "name": "Linux Claude Code",
    "keyPrefix": "<example-prefix>",
    "rawKey": "<one-time-example-key>",
    "status": "active",
    "createdAt": "2026-12-12T08:50:00Z"
  }
}
```

### 5. 账本、充值码与管理员用户管理 (`/api/v1/billing/*`, `/api/v1/admin/users/*`)

| 端点 | 方法 | 权限 | 说明 |
| --- | --- | --- | --- |
| `/api/v1/billing/transactions` | `GET` | Auth | 查询个人消费/充值/兑换流水 |
| `/api/v1/billing/redeem` | `POST` | Auth | 核销兑换码 `{ code: "HFI-..." }`，事务入账 |
| `/api/v1/admin/users` | `GET` | Admin | 分页搜索全平台用户列表 |
| `/api/v1/admin/users` | `POST` | Admin | 管理员开户 |
| `/api/v1/admin/users/:id` | `PATCH` | Admin | 修改状态、角色（仅 `super_admin` 可改角色）、允许分组 |
| `/api/v1/admin/users/:id/credit` | `POST` | Admin | 手动调额 `{ amount: 100.0, note: "测试额度" }` |
| `/api/v1/admin/redemption-codes` | `GET/POST` | Admin | 查询/批量生成兑换码 |

### 6. 上游提供商与 Magpie / AWS Quick 账号池 (`/api/v1/admin/providers/*`, `/api/v1/admin/accounts/*`)

| 端点 | 方法 | 权限 | 说明 |
| --- | --- | --- | --- |
| `/api/v1/admin/providers` | `GET/POST` | Admin | 列表/新增上游提供商（支持指定 `kind` 与适配器参数，秘钥自动加密） |
| `/api/v1/admin/providers/:id` | `PATCH/DELETE` | Admin | 更新配置或删除提供商 |
| `/api/v1/admin/providers/:id/sync` | `POST` | Admin | 调用适配器 `listModels` + `fetchQuota`，自动同步可用模型（如 Magpie `fast/balanced/smart/advanced`）及账号额度快照 |
| `/api/v1/admin/providers/:id/test` | `POST` | Admin | 发起实时探测请求，返回延迟与 `resolvedModelId` |
| `/api/v1/admin/accounts` | `GET/POST` | Admin | 查询/新增上游账号槽位（绑定到 `providerId`，设置 `maxConcurrency`、`weight`、`priority`） |
| `/api/v1/admin/accounts/:id` | `PATCH/DELETE` | Admin | 修改权重/并发上限/禁用，或手动解除冷却 |
| `/api/v1/admin/accounts/:id/test` | `POST` | Admin | 对单个上游账号执行精准健康检查 |
| `/api/v1/admin/accounts/:id/reset-cooldown` | `POST` | Admin | 手动清除 Redis `hfi:acct:cooldown:{id}` 并重置状态为 `healthy` |

**`POST /api/v1/admin/providers`（接入 Linux Magpie 示例）**：
```json
{
  "name": "Linux-Magpie-Main",
  "kind": "magpie_gateway",
  "baseUrl": "http://magpie:3425/v1",
  "adminUrl": "http://magpie:3430",
  "authMode": "bearer",
  "secret": "<MAGPIE_GATEWAY_OR_WEB_KEY>",
  "adapterConfig": {
    "passMagpieSession": true,
    "stripTemperature": true,
    "defaultEffort": "medium",
    "timeoutMs": 120000
  }
}
```

### 7. 虚拟模型、路由规则、日志、调试台与系统设置

| 端点 | 方法 | 权限 | 说明 |
| --- | --- | --- | --- |
| `/api/v1/models/catalog` | `GET` | Auth | 用户可见的模型目录与费率卡 |
| `/api/v1/admin/models` | `GET/POST/PATCH/DELETE` | Admin | 维护 `model_pricing` 虚拟模型与计费单价 |
| `/api/v1/admin/routing-rules` | `GET/POST/PATCH/DELETE` | Admin | 绑定虚拟模型到上游 Provider/账号池，配置优先级、策略与 Fallback 链 |
| `/api/v1/logs` | `GET` | Auth | 分页筛选请求日志（管理员看全部，普通用户仅看本人；支持 `traceId`/`model`/`status`/`from`/`to`） |
| `/api/v1/logs/:id` | `GET` | Auth | 单条请求详情抽屉数据 |
| `/api/v1/playground/chat` | `POST` | Auth | 控制台内置流式对话调试代理（SSE 返回，支持 `reasoningEffort` 与指定测试 Key/Model） |
| `/api/v1/admin/settings` | `GET/PATCH` | SuperAdmin | 读写全局系统设置（注册开关、邮箱验证强制开关、默认新用户额度、日志保留天数） |
| `/api/v1/admin/settings/smtp` | `GET/PATCH` | SuperAdmin | 读取（密码脱敏）或更新 SMTP 服务器配置（密码 AES-256-GCM 加密存储） |
| `/api/v1/admin/settings/smtp/test` | `POST` | SuperAdmin | 向指定收件邮箱发送 SMTP 测试邮件并校验连接 |
| `/api/v1/admin/settings/email-templates` | `GET` | Admin | 获取 5 套系统邮件模板的实时 HTML + 纯文本预览 |
| `/api/v1/admin/settings/email-logs` | `GET` | Admin | 分页查看邮件投递与开发预览审计记录 |
| `/api/v1/admin/audit-logs` | `GET` | Admin | 分页查询管理员关键操作审计记录 |
