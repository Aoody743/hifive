# 06 · 研发里程碑与 Linux 部署计划 — HFI AI Platform

## 1. 研发里程碑路线图 (M0 – M5)

### M0：Monorepo 初始化与基础设施搭建
- **任务清单**：
  1. 初始化 **npm Workspace**（兼容 `pnpm`、`apps/web`、`apps/server`、`packages/shared`、`deploy`），配置根 `tsconfig.base.json`。
  2. 初始化 `apps/web`（Vite + React 19 + Tailwind CSS v4 + TanStack Router + TanStack Query + Zustand + `@hugeicons/react` + `@tanstack/react-table` + `recharts`）。
  3. 精确安装 `@ui-sdk/core@0.1.0-beta.13` 与 `@ui-sdk/react@0.1.0-beta.13`；将 [liquid-glass/src/components/liquid-glass/](../liquid-glass/src/components/liquid-glass) 原样拷贝至 `apps/web/src/components/liquid-glass/`。
  4. 配置 `apps/web/src/styles.css`（浅/深双主题变量 + `--glass-surface` Hex 变量 + `@custom-variant dark`）。
  5. 初始化 `apps/server`（Node 22 + Hono + Drizzle ORM + PostgreSQL + Redis 客户端与内存降级适配器）。
- **验收标准**：前后端 dev 服务正常启动；前端展示一个包含 `GlassButton`、`GlassTabs`、`Switch`、`GlassDialog` 的浅/深主题切换验证页，WebGL2 物理折射与降级均正常。

### M1：数据层、安全底座与认证系统
- **任务清单**：
  1. 在 `packages/shared` 编写 Zod Schema 与统一错误码枚举。
  2. 在 `apps/server/src/db/` 实现全部 Drizzle Schema（含 `request_logs` 月度分区初始化脚本）及默认 Seed（创建初始 `super_admin`、默认分组、预设 AWS Quick 虚拟模型定价）。
  3. 实现安全工具库：Argon2id 密码哈希、JWT + HttpOnly Refresh Session、AES-256-GCM 凭据 Vault。
  4. 实现认证与个人接口（`/api/v1/auth/*`、`/api/v1/me`）以及管理员用户管理接口。
  5. 完成前端登录页（`GlassInput` + `GlassInputError` + `GlassActionButton`）、App Shell 与认证路由守卫。
- **验收标准**：完成注册/登录/刷新/退出全流程；未认证与越权访问返回标准 401/403。

### M2：UpstreamAdapter SPI 与 Magpie + AWS Quick 适配核心
- **任务清单**：
  1. 定义并实现 `UpstreamAdapter` SPI 注册表。
  2. 实现 **`magpie_gateway`** 与 **`aws_quick_bridge`** 适配器：
     - 支持 `x-magpie-session` 透传与账号粘滞缓存；
     - 支持 `X-Magpie-Effort` / `reasoning_effort` 透传；
     - 支持可选 `stripTemperature` 清洗；
     - 实现 429 `Retry-After` / `resetsAt` 解析与 Redis `cooldown` 标记；
     - 实现 `/v1/models` 模型同步与 Magpie 用量快照抓取。
  3. 实现 **`openai_compat`**、**`anthropic_compat`**、**`gemini_compat`**、**`new_api_relay`**、**`cli_proxy_api`**、**`openrouter`**、**`litellm`**、**`custom_http`** 适配器。
  4. 实现 Provider 与账号池 CRUD、一键同步模型、单账号连通性探针接口及对应前端页面。
- **验收标准**：通过本地 Mock Magpie 服务与用户 Mac 本机运行中的 Magpie (`127.0.0.1:3425`) 实测连通 `aws-quick` 模型的同步与探针检测。

### M3：AI 网关数据面（三协议 + 调度 + 限流 + 计费）
- **任务清单**：
  1. 实现 API Key (`sk-hfi-*`) 签发/管理接口及 Redis 热缓存校验中间件。
  2. 实现 Redis Lua 滑窗限流（RPM/TPM）、余额原子预占、单账号并发信号量（严格保障 AWS Quick `max_concurrency = 2`）。
  3. 实现多账号路由调度器（`least_inflight` / `priority` / `weighted_rr`）与首字前故障转移（Failover + Fallback 链）。
  4. 实现 `/v1/models`、`/v1/chat/completions`、`/v1/responses`、`/v1/messages` 三协议入口及 SSE 零缓冲透传/协议互转 + `AbortController` 断流穿透。
  5. 实现请求结束后的异步日志落库与 PostgreSQL 事务精确结算（`credit_transactions`）。
- **验收标准**：使用真实 **Claude Code**（配置 `/v1/messages`）与 `curl` OpenAI Chat 流式请求通过 HFI 网关调用 Magpie -> AWS Quick 成功返回推理与正文内容，并在控制台日志中准确记录 `TTFT`、`resolved_model_id` 与扣费流水。

### M4：控制台业务闭环与体验打磨
- **任务清单**：
  1. 完成概览仪表盘（KPI `GlassCounter` + Recharts 趋势图 + 上游池实时健康）。
  2. 完成 API Key 页面的一键客户端接入配置生成器（Claude Code / Codex / OpenCode / Cursor）。
  3. 完成虚拟模型与路由规则编排页面、兑换码生成与核销流程。
  4. 完成请求日志多维检索与 Trace 详情抽屉、以及内置流式 Playground（支持思考过程折叠）。
  5. 完成系统设置与管理员操作审计日志页面。
- **验收标准**：全部 PRD MVP 功能闭环；遵循 [05-DESIGN-SPEC.md](./05-DESIGN-SPEC.md) 完成浅色/深色模式、手机/桌面响应式与玻璃性能审计。

### M5：集成测试与 Linux 生产级部署
- **任务清单**：
  1. 编写网关核心单测与集成测试（并发锁、429 冷却切换、协议互转、预占/结算事务一致性）。
  2. 编写 `apps/server/Dockerfile` 与 `apps/web/Dockerfile`（或由 Caddy 托管静态产物）。
  3. 编写 `deploy/docker-compose.yml` 与 `deploy/Caddyfile`，在 Linux 服务器验证完整容器组启动与 SSE 流式零缓冲。

---

## 2. 测试与质量保障策略

| 测试层级 | 工具与范围 | 核心验证点 |
| --- | --- | --- |
| **后端单元测试** | Vitest | AES-256-GCM 加解密、API Key SHA-256 校验、计费精度计算（`NUMERIC(18,6)`）、Anthropic <-> OpenAI 消息格式转译 |
| **网关仿真集成测试** | Vitest + 本地 Mock HTTP/SSE Server | 模拟 AWS Quick `maxConcurrency=2` 第 3 个并发排队/分流；模拟伪 200 转 429 触发无缝 Failover；模拟客户端中断请求验证上游 `AbortSignal` 立即触发；并发扣费不透支 |
| **前端构建与类型检查** | `tsc --noEmit` + `vite build` | 严格 TypeScript 无报错、Tailwind v4 样式产物体积正常 |
| **UI 与光学渲染 QA** | Playwright / 人工多设备核验 | 浅色/深色切换、`controls/` hex 渲染、无 WebGL2/减弱动画降级表现、弹窗滚动不越界、按钮间距不发生误熔合 |

---

## 3. Linux 服务器生产部署蓝图

### 3.1 推荐拓扑 (`deploy/docker-compose.yml`)

将 **PostgreSQL + Redis + Magpie Headless + HFI Server + Caddy** 部署在同一台 Linux 主机（2C4G 起步即可轻松承载）；**强烈建议将 Magpie 的 `3425` 与 `3430` 端口仅绑定到 `127.0.0.1` 或 Docker 内部网络，不直接对公网暴露**。

```yaml
services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: hfi_platform
      POSTGRES_USER: hfi
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - pg_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U hfi -d hfi_platform"]
      interval: 10s
      retries: 5

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes", "--requirepass", "${REDIS_PASSWORD}"]
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "-a", "${REDIS_PASSWORD}", "ping"]
      interval: 10s
      retries: 5

  magpie:
    image: ghcr.io/yetone/magpie:latest
    restart: unless-stopped
    # 注意：宿主机挂载目录若不用 named volume，必须先执行 chown -R 65532:65532
    ports:
      - "127.0.0.1:3425:3425"   # 仅本机/SSH隧道调试可见，容器内通过 http://magpie:3425 互通
      - "127.0.0.1:3430:3430"   # Magpie Web UI（通过 SSH 端口转发访问登录 AWS Quick）
    environment:
      - MAGPIE_WEB_KEY=${MAGPIE_WEB_KEY}
    volumes:
      - magpie_config:/config
    command: ["web", "--addr", "0.0.0.0:3430", "--no-open"]

  hfi-server:
    build:
      context: ..
      dockerfile: deploy/Dockerfile.server
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    environment:
      NODE_ENV: production
      PORT: 3000
      DATABASE_URL: postgresql://hfi:${POSTGRES_PASSWORD}@postgres:5432/hfi_platform
      REDIS_URL: redis://:${REDIS_PASSWORD}@redis:6379
      MASTER_ENCRYPTION_KEY: ${MASTER_ENCRYPTION_KEY}
      JWT_SECRET: ${JWT_SECRET}
      PUBLIC_URL: ${PUBLIC_URL}
      SMTP_ENABLED: ${SMTP_ENABLED:-false}
      SMTP_HOST: ${SMTP_HOST:-}
      SMTP_PORT: ${SMTP_PORT:-465}
      SMTP_SECURE: ${SMTP_SECURE:-true}
      SMTP_USER: ${SMTP_USER:-}
      SMTP_PASS: ${SMTP_PASS:-}
      SMTP_FROM_NAME: ${SMTP_FROM_NAME:-HFI AI Platform}
      SMTP_FROM_EMAIL: ${SMTP_FROM_EMAIL:-noreply@hfi.local}
      REQUIRE_EMAIL_VERIFICATION: ${REQUIRE_EMAIL_VERIFICATION:-true}
    expose:
      - "3000"

  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    depends_on:
      - hfi-server
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - web_dist:/srv/web:ro
      - caddy_data:/data
      - caddy_config:/config

volumes:
  pg_data:
  redis_data:
  magpie_config:
  web_dist:
  caddy_data:
  caddy_config:
```

### 3.2 `Caddyfile` 关键配置（确保流式 SSE 不被缓冲）

```caddyfile
{$DOMAIN} {
    encode gzip zstd

    @api path /v1/* /api/*
    handle @api {
        reverse_proxy hfi-server:3000 {
            flush_interval -1
        }
    }

    handle {
        root * /srv/web
        try_files {path} /index.html
        file_server
    }
}
```

### 3.3 Linux 上为 Magpie 添加/轮换 AWS Quick 账号标准运维流程 (SOP)

1. **安全打开 Magpie Web UI**：
   在本地 Mac 终端建立 SSH 端口转发（避免把 `3430` 暴露到公网）：
   ```bash
   ssh -L 3430:127.0.0.1:3430 user@your-linux-server
   ```
   本地浏览器打开 `http://127.0.0.1:3430/?k=<MAGPIE_WEB_KEY>`。
2. **安装插件**：在 Magpie Web UI 插件页安装 `magpie-aws-quick`（如需其他反代插件也可在此一并安装）。
3. **无头远程 OAuth 登录 AWS Quick（social/consumer 账号）**：
   - 在 **添加账号** 中选择 **"复制登录地址（不自动打开浏览器）"**。
   - **打开本地浏览器的无痕/隐私窗口**（**切勿在已有登录态的窗口退出旧账号，否则会吊销旧号 Token**），粘贴该登录 URL 完成 AWS Quick 登录。
   - 页面最终停在无法访问的 `127.0.0.1` 回调地址，复制浏览器地址栏中的**完整回调 URL**，粘贴回 Magpie Web UI 输入框完成绑定（按提示若要求再次粘贴即再确认一次）。
4. **接入 HFI AI Platform**：
   - 登录 HFI 控制台 -> **上游与账号池** -> 新建 Provider：类型选 `magpie_gateway`，Base URL 填 `http://magpie:3425/v1`（同 Compose 网络）或 `http://127.0.0.1:3425/v1`，Admin URL 填 `http://magpie:3430`。
   - 点击 **同步模型** 自动拉取 `fast` / `balanced` / `smart` / `advanced`，并在 **虚拟模型与路由** 中将其映射到对外模型名后即可对外分发 `sk-hfi-*` API Key。
