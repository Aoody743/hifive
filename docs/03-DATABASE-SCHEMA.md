# 03 · 数据库与缓存设计 — HFI AI Platform

本系统使用 **PostgreSQL 16** 作为主存储（通过 Drizzle ORM 管理 Schema 与迁移），配合 **Redis 7** 处理高频限流、并发信号量、冷却表与 API Key 缓存。所有金额/额度统一使用 `NUMERIC(18, 6)` 高精度小数存储（单位：USD 等价积分），避免浮点误差。

---

## 1. 核心实体关系图 (ER Diagram)

```mermaid
erDiagram
    users ||--o{ user_sessions : "owns"
    users ||--o{ api_keys : "issues"
    users ||--o{ credit_transactions : "has_ledger"
    users ||--o{ request_logs : "generates"
    users ||--o{ audit_logs : "triggers"

    api_keys ||--o{ request_logs : "authenticates"

    upstream_providers ||--o{ upstream_accounts : "contains"
    upstream_providers ||--o{ routing_rules : "targeted_by"
    upstream_accounts ||--o{ request_logs : "serves"

    model_pricing ||--o{ routing_rules : "defines_virtual_model"
    channel_groups ||--o{ routing_rules : "organizes"

    redemption_codes }o--o| users : "redeemed_by"

    users {
        uuid id PK
        citext email UK
        varchar username UK
        varchar role
        varchar status
        numeric credit_balance
        numeric total_consumed
    }

    api_keys {
        uuid id PK
        uuid user_id FK
        varchar key_prefix
        char key_hash UK
        varchar status
        numeric quota_limit
        numeric quota_used
        int rpm_limit
        int tpm_limit
    }

    upstream_providers {
        uuid id PK
        varchar name
        varchar kind
        text base_url
        varchar auth_mode
        bytea secret_encrypted
        jsonb adapter_config
        varchar status
    }

    upstream_accounts {
        uuid id PK
        uuid provider_id FK
        varchar label
        bytea credentials_encrypted
        int weight
        int priority
        int max_concurrency
        varchar health_status
        timestamptz cooldown_until
    }

    model_pricing {
        uuid id PK
        varchar public_model_id UK
        varchar display_name
        jsonb capabilities
        numeric input_price_per_1m
        numeric output_price_per_1m
        numeric cache_read_price_per_1m
        boolean is_active
    }

    routing_rules {
        uuid id PK
        varchar public_model_id FK
        uuid provider_id FK
        uuid account_id FK
        varchar upstream_model_id
        int priority
        int weight
        varchar strategy
    }
```

---

## 2. PostgreSQL 表结构详述

### 2.1 `users`（用户与账户余额）
| 字段名 | 类型 | 约束 / 默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | `PK, DEFAULT gen_random_uuid()` | 用户唯一标识 |
| `email` | `citext` | `UNIQUE, NOT NULL` | 登录邮箱（大小写不敏感） |
| `username` | `varchar(64)` | `UNIQUE, NOT NULL` | 展示用户名 |
| `password_hash` | `text` | `NOT NULL` | Argon2id 密码哈希 |
| `role` | `varchar(20)` | `NOT NULL, DEFAULT 'user'` | `super_admin` \| `admin` \| `user` |
| `status` | `varchar(20)` | `NOT NULL, DEFAULT 'active'` | `active` \| `suspended` \| `deleted` |
| `credit_balance` | `numeric(18,6)` | `NOT NULL, DEFAULT 0` | 当前可用额度（USD 等价） |
| `total_consumed` | `numeric(18,6)` | `NOT NULL, DEFAULT 0` | 历史累计消耗 |
| `allowed_groups` | `jsonb` | `NOT NULL, DEFAULT '["default"]'` | 允许访问的模型分组白名单 |
| `max_api_keys` | `integer` | `NOT NULL, DEFAULT 20` | 最大可创建 API Key 数量 |
| `last_login_at` | `timestamptz` | `NULL` | 最近登录时间 |
| `created_at` | `timestamptz` | `NOT NULL, DEFAULT now()` | 创建时间 |
| `updated_at` | `timestamptz` | `NOT NULL, DEFAULT now()` | 更新时间 |

**索引**：`idx_users_role_status (role, status)`。

### 2.2 `user_sessions`（登录刷新会话）
| 字段名 | 类型 | 约束 / 默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | `PK` | 会话 ID |
| `user_id` | `uuid` | `FK -> users.id ON DELETE CASCADE` | 所属用户 |
| `refresh_token_hash` | `char(64)` | `UNIQUE, NOT NULL` | Refresh Token SHA-256 |
| `user_agent` | `text` | `NULL` | 客户端标识 |
| `ip_address` | `inet` | `NULL` | 登录 IP |
| `expires_at` | `timestamptz` | `NOT NULL` | 过期时间（默认 14 天） |
| `revoked_at` | `timestamptz` | `NULL` | 主动注销时间 |
| `created_at` | `timestamptz` | `NOT NULL, DEFAULT now()` | 创建时间 |

### 2.3 `api_keys`（对外签发的 `sk-hfi-*` 密钥）
| 字段名 | 类型 | 约束 / 默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | `PK, DEFAULT gen_random_uuid()` | Key ID |
| `user_id` | `uuid` | `FK -> users.id ON DELETE CASCADE` | 所属用户 |
| `name` | `varchar(80)` | `NOT NULL` | 密钥名称（如 `MacBook Claude Code`） |
| `key_prefix` | `varchar(24)` | `NOT NULL` | 可见脱敏前缀（如 `sk-hfi-9a3f...c812`） |
| `key_hash` | `char(64)` | `UNIQUE, NOT NULL` | 完整 Key 的 SHA-256 哈希（不存明文） |
| `status` | `varchar(20)` | `NOT NULL, DEFAULT 'active'` | `active` \| `disabled` \| `revoked` \| `expired` |
| `quota_limit` | `numeric(18,6)` | `NULL` | 单 Key 消费上限（`NULL` 表示不限，共享用户余额） |
| `quota_used` | `numeric(18,6)` | `NOT NULL, DEFAULT 0` | 单 Key 已消费金额 |
| `allowed_models` | `jsonb` | `NULL` | 允许调用的虚拟模型列表（`NULL` 为不限制） |
| `rpm_limit` | `integer` | `NOT NULL, DEFAULT 60` | 每分钟请求数上限 |
| `tpm_limit` | `integer` | `NOT NULL, DEFAULT 200000` | 每分钟 Token 上限 |
| `ip_allowlist` | `jsonb` | `NULL` | 可选 CIDR / IP 白名单数组 |
| `expires_at` | `timestamptz` | `NULL` | 过期时间 |
| `last_used_at` | `timestamptz` | `NULL` | 最近一次数据面调用时间 |
| `created_at` | `timestamptz` | `NOT NULL, DEFAULT now()` | 创建时间 |

**索引**：`UNIQUE (key_hash)`、`idx_api_keys_user_status (user_id, status)`。

### 2.4 `upstream_providers`（上游反代 / 提供商实例）
| 字段名 | 类型 | 约束 / 默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | `PK, DEFAULT gen_random_uuid()` | 提供商 ID |
| `name` | `varchar(80)` | `NOT NULL` | 名称（如 `Linux-Magpie-Primary`） |
| `kind` | `varchar(32)` | `NOT NULL` | `magpie_gateway` \| `aws_quick_bridge` \| `openai_compat` \| `anthropic_compat` \| `gemini_compat` \| `new_api_relay` \| `cli_proxy_api` \| `openrouter` \| `litellm` \| `custom_http` |
| `base_url` | `text` | `NOT NULL` | 上游服务地址（如 `http://magpie:3425/v1`） |
| `admin_url` | `text` | `NULL` | 管理面地址（如 Magpie Web UI `http://magpie:3430`） |
| `auth_mode` | `varchar(24)` | `NOT NULL, DEFAULT 'bearer'` | `bearer` \| `x_api_key` \| `custom_header` \| `none` |
| `auth_header_name` | `varchar(64)` | `NULL` | 自定义认证头名 |
| `secret_encrypted` | `bytea` | `NULL` | AES-256-GCM 加密的网关访问 Token / `MAGPIE_WEB_KEY` |
| `adapter_config` | `jsonb` | `NOT NULL, DEFAULT '{}'` | 适配器配置（如 `stripTemperature`、`passMagpieSession`、`defaultEffort`、`timeoutMs`） |
| `status` | `varchar(20)` | `NOT NULL, DEFAULT 'active'` | `active` \| `disabled` |
| `last_synced_at` | `timestamptz` | `NULL` | 最近一次同步模型/用量时间 |
| `created_at` | `timestamptz` | `NOT NULL, DEFAULT now()` | 创建时间 |

### 2.5 `upstream_accounts`（上游账号池与并发/健康状态）
| 字段名 | 类型 | 约束 / 默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | `PK, DEFAULT gen_random_uuid()` | 账号 ID |
| `provider_id` | `uuid` | `FK -> upstream_providers.id ON DELETE CASCADE` | 所属提供商 |
| `label` | `varchar(80)` | `NOT NULL` | 账号备注（如 `AWS-Quick-Social-01`） |
| `external_account_id` | `varchar(128)` | `NULL` | 上游账号/槽位标识（供 Magpie 关联） |
| `credentials_encrypted` | `bytea` | `NULL` | AES-256-GCM 加密的独立凭据 JSON（独立 API Key / OAuth 上下文 / 路由 Header） |
| `weight` | `integer` | `NOT NULL, DEFAULT 100` | 调度权重 |
| `priority` | `integer` | `NOT NULL, DEFAULT 10` | 优先级（数字越小越优先） |
| `max_concurrency` | `integer` | `NOT NULL, DEFAULT 2` | 最大并发（AWS Quick 强制默认为 2） |
| `rpm_limit` | `integer` | `NULL` | 单账号每分钟上限 |
| `health_status` | `varchar(20)` | `NOT NULL, DEFAULT 'healthy'` | `healthy` \| `cooldown` \| `exhausted` \| `disabled` |
| `cooldown_until` | `timestamptz` | `NULL` | 429/异常冷却截止时间 |
| `consecutive_failures` | `integer` | `NOT NULL, DEFAULT 0` | 连续失败计数（熔断触发依据） |
| `quota_snapshot` | `jsonb` | `NULL` | 最近用量快照（如 AWS Quick `{ usedMins, totalMins, planName, resetsAt }`） |
| `last_error` | `text` | `NULL` | 最近一次失败原因摘要（已脱敏 PII） |
| `last_used_at` | `timestamptz` | `NULL` | 最近一次调度命中时间 |
| `created_at` | `timestamptz` | `NOT NULL, DEFAULT now()` | 创建时间 |

**索引**：`idx_up_accounts_sched (provider_id, health_status, priority)`。

### 2.6 `model_pricing` & `channel_groups` & `routing_rules`
- **`channel_groups`**：`id (uuid PK)`, `slug (varchar UK)`, `name`, `description`。
- **`model_pricing`**（虚拟模型目录与费率）：
  - `id (uuid PK)`, `public_model_id (varchar(128) UK)`, `display_name`, `group_slug (varchar)`, `capabilities (jsonb: { toolCalling, vision, reasoningEffort, streaming })`, `context_window (int)`, `input_price_per_1m (numeric(12,6))`, `output_price_per_1m (numeric(12,6))`, `cache_read_price_per_1m (numeric(12,6))`, `cache_write_price_per_1m (numeric(12,6))`, `is_active (boolean)`, `sort_order (int)`。
- **`routing_rules`**（虚拟模型到上游账号/模型的绑定）：
  - `id (uuid PK)`, `public_model_id (FK -> model_pricing.public_model_id)`, `provider_id (FK -> upstream_providers.id)`, `account_id (uuid NULL, NULL 表示可使用该 Provider 下全部健康账号)`, `upstream_model_id (varchar(128))`, `priority (int)`, `weight (int)`, `strategy (varchar(24): 'least_inflight' | 'priority' | 'weighted_rr')`, `param_overrides (jsonb)`, `is_enabled (boolean)`。

### 2.7 `request_logs`（请求流水日志 — 按月范围分区）
> 生产环境建议按 `created_at` 做 PostgreSQL 原生 `PARTITION BY RANGE (created_at)` 月度分区，便于一键 `DROP` 过期月份释放磁盘。

| 字段名 | 类型 | 约束 / 默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | `bigserial` | `NOT NULL` | 自增序号（与 `created_at` 构成复合 PK） |
| `trace_id` | `varchar(48)` | `NOT NULL` | 全链路追踪 ID（`trc_...`） |
| `user_id` | `uuid` | `NOT NULL` | 调用用户 |
| `api_key_id` | `uuid` | `NOT NULL` | 使用的 API Key |
| `provider_id` | `uuid` | `NULL` | 最终命中上游 Provider |
| `account_id` | `uuid` | `NULL` | 最终命中上游账号 |
| `ingress_protocol` | `varchar(24)` | `NOT NULL` | `openai_chat` \| `openai_responses` \| `anthropic_messages` |
| `public_model_id` | `varchar(128)` | `NOT NULL` | 请求的虚拟模型 |
| `upstream_model_id` | `varchar(128)` | `NULL` | 实际发往上游的模型（如 `smart`） |
| `resolved_model_id` | `varchar(128)` | `NULL` | 上游返回真实模型（如 `us.anthropic.claude-opus-5-5`） |
| `is_stream` | `boolean` | `NOT NULL` | 是否流式 |
| `http_status` | `smallint` | `NOT NULL` | 最终返回状态码 |
| `ttft_ms` | `integer` | `NULL` | 首字延迟（ms） |
| `duration_ms` | `integer` | `NOT NULL` | 总耗时（ms） |
| `retry_count` | `smallint` | `NOT NULL, DEFAULT 0` | 故障转移重试次数 |
| `input_tokens` | `integer` | `NOT NULL, DEFAULT 0` | 输入 Token |
| `output_tokens` | `integer` | `NOT NULL, DEFAULT 0` | 输出 Token |
| `cache_read_tokens` | `integer` | `NOT NULL, DEFAULT 0` | 缓存命中读取 Token |
| `cache_write_tokens` | `integer` | `NOT NULL, DEFAULT 0` | 缓存写入 Token |
| `cost_usd` | `numeric(18,6)` | `NOT NULL, DEFAULT 0` | 实际扣费金额 |
| `error_code` | `varchar(64)` | `NULL` | 标准化错误码 |
| `error_message` | `text` | `NULL` | 脱敏错误详情 |
| `client_ip` | `inet` | `NULL` | 来源 IP |
| `created_at` | `timestamptz` | `NOT NULL, DEFAULT now()` | 分区键与请求时间 |

**索引**：`(user_id, created_at DESC)`、`(api_key_id, created_at DESC)`、`(trace_id)`、`(public_model_id, created_at DESC)`。

### 2.8 `credit_transactions`、`redemption_codes`、`audit_logs`、`system_settings`、`email_verification_codes`、`email_logs`
- **`credit_transactions`**：`id (uuid PK)`, `user_id (FK)`, `type ('consume' | 'admin_adjust' | 'redeem' | 'refund')`, `amount (numeric(18,6))`, `balance_after (numeric(18,6))`, `ref_trace_id (varchar)`, `note (text)`, `operator_id (uuid NULL)`, `created_at`。
- **`redemption_codes`**：`id (uuid PK)`, `code_hash (char(64) UK)`, `code_prefix (varchar(16))`, `credit_amount (numeric(18,6))`, `max_uses (int DEFAULT 1)`, `used_count (int DEFAULT 0)`, `expires_at (timestamptz NULL)`, `created_by (uuid)`, `redeemed_by (uuid NULL)`, `redeemed_at (timestamptz NULL)`, `created_at`。
- **`email_verification_codes`**：`id (uuid PK)`, `email (citext NOT NULL)`, `purpose ('register' | 'reset_password' | 'change_email')`, `code_hash (char(64) NOT NULL)`, `expires_at (timestamptz NOT NULL)`, `attempts (smallint DEFAULT 0)`, `consumed_at (timestamptz NULL)`, `ip_address (inet NULL)`, `created_at`。
- **`email_logs`**：`id (uuid PK)`, `to_email (citext NOT NULL)`, `template_key (varchar(32) NOT NULL)`, `subject (varchar(255) NOT NULL)`, `status ('sent' | 'dev_preview' | 'failed')`, `provider_message_id (varchar(128) NULL)`, `error_message (text NULL)`, `created_at`。
- **`audit_logs`**：`id (bigserial PK)`, `actor_id (uuid)`, `action (varchar(64))`, `target_type (varchar(32))`, `target_id (varchar(64))`, `diff_summary (jsonb)`, `ip_address (inet)`, `created_at`。
- **`system_settings`**：`key (varchar(64) PK)`, `value (jsonb)`, `updated_by (uuid)`, `updated_at (timestamptz)`。其中 `smtp_config` 中的 SMTP 密码使用 AES-256-GCM 密文存储。

---

## 3. 凭据加密与密钥安全策略

1. **API Key 不可逆哈希**：
   - 生成规则：`sk-hfi-` + 32 字节 CSPRNG Base62/Hex 随机串。
   - 落库前仅计算 `SHA-256(rawKey)` 存入 `api_keys.key_hash`，同时保留前 10 位与后 4 位组成 `key_prefix` 供前端列表展示。
2. **上游秘钥信封加密（AES-256-GCM）**：
   - 从环境变量读取 32 字节 `MASTER_ENCRYPTION_KEY`。
   - 写入 `upstream_providers.secret_encrypted` 与 `upstream_accounts.credentials_encrypted` 前，生成 12 字节随机 IV，使用 `AES-256-GCM` 加密并按 `[version(1B) | iv(12B) | authTag(16B) | ciphertext]` 打包为 `bytea`。
   - **PII 防护**：绝不将 AWS Quick `connected.payload.user` 中的邮箱、真实姓名或完整 `id_token` 写入 `request_logs` 或控制台应用日志。

---

## 4. Redis 键空间设计 (Key Schema)

| Redis Key 模式 | 数据类型 | TTL | 用途 |
| --- | --- | --- | --- |
| `hfi:key:{sha256}` | Hash / JSON String | `300s` | API Key 鉴权元数据与所属用户余额快照（后台修改/禁用时立即 `DEL` 主动失效） |
| `hfi:rl:rpm:{keyId}:{minute}` | Integer (INCR) | `120s` | 单 Key 每分钟请求次数滑窗/固定窗计数 |
| `hfi:rl:tpm:{keyId}:{minute}` | Integer (INCRBY) | `120s` | 单 Key 每分钟 Token 消耗计数 |
| `hfi:reserve:{userId}:{traceId}` | String (Float) | `120s` | 流式请求进行中的余额预占锁（配合 Lua 脚本原子校验 `balance - sum(reserves) >= minReserve`） |
| `hfi:acct:inflight:{accountId}` | Integer (INCR/DECR) | `300s` | 单上游账号实时并发计数（**用于严格执行 AWS Quick `max_concurrency = 2`**；Lua 原子获取与兜底防泄漏） |
| `hfi:acct:cooldown:{accountId}` | JSON `{ reason, resetsAt }` | 动态 (`Retry-After`) | 上游账号 429/503 冷却锁，TTL 到期自动恢复调度 |
| `hfi:sess:affinity:{sessionKey}` | String (`accountId`) | `1800s` | AWS Quick `x-magpie-session` 会话粘滞槽位，提升 Prompt Cache 与 Thread 复用命中率 |
| `hfi:mail:cooldown:{email}` | String (`1`) | `60s` | 单邮箱验证码发送冷却锁，防止恶意高频刷邮件 |
| `hfi:mail:ip:{ip}` | Integer (`INCR`) | `3600s` | 单来源 IP 每小时发送验证码次数限制 |
