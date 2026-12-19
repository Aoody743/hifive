# Linux 部署：HFI AI Platform

**默认入口是 Caddy，不是 Vite。** Caddy 将 `/api/*`、`/v1/*`、`/healthz` 直接送到 `hfi-server:8787`，其余请求由 `hfi-web:80` 上的 Nginx 提供静态页面。Nginx 也支持单独接收 API 与健康检查。两条 API 路径都保留 URI、Host 和认证头，不对 SSE 压缩或攒包，响应等待和读取超时为 300 秒。边缘代理和上游仍有独立限制。

## 部署前

在项目根目录执行 `git submodule update --init -- course-library`，按主程序提交锁定课程版本。前后端镜像都需要同一份 `course-library/courses/`。升级时先拉取主程序，再同步子模块，最后一起重建两个镜像。

1. 在本目录创建权限为 600 的 `.env`，不要把仓库根目录的开发环境配置直接用于生产。已有实例先备份数据库、密钥和卷，保留原 Compose 项目名与原密码；更改 PostgreSQL 容器变量不会重置已有数据库密码。
2. 为新实例分别设置 `POSTGRES_PASSWORD`、`REDIS_PASSWORD`、`JWT_SECRET`、`MASTER_ENCRYPTION_KEY`、`MAGPIE_WEB_KEY`，各自用一次 `openssl rand -hex 32`。数据库与 Redis 密码直接拼入 URL，使用 URL 安全字符。丢失主加密密钥将无法解密快照。首次启动另设 `HFI_ADMIN_EMAIL` 和至少 12 位的 `HFI_ADMIN_PASSWORD`，管理账号落库后移除这两个引导变量。
3. 公网直连时设 `DOMAIN=ai.example.org`（换成自己的域名）及同源的 `PUBLIC_URL`、`WEB_ORIGIN`（如 `https://ai.example.org`，不带尾斜杠）。未设 DOMAIN 时 Caddy 仅提供 HTTP。默认发布主机 80、443；不要把这份配置当作仅本机可见的隧道源站，隧道专用入口应只绑定回环地址。Magpie 管理端口保留本机访问。开启邮件验证前配置并测试 SMTP。
4. 保持 `STORAGE_DRIVER=postgres`（默认），或用 `file` 将加密快照保存到 `hfi_state` 卷的 `/var/lib/hfi`。若旧容器使用 file，重建前先从旧容器的 `/app/.hfi-data` 备份并迁移原快照到该卷，保留同一主密钥。生产健康检查不接受 memory。

在本目录用 Docker Compose v2 执行：

```sh
docker compose config -q
docker compose up -d --build --wait
docker compose ps
curl -fsS https://ai.example.org/healthz
```

健康响应须是 JSON，`service=hfi-server`、`ok=true`，且 `storageDriver` 正确；这并不表示外部模型已经可用。生产不会自动载入开发演示账号、供应商或路由。

## 入站代理与出站供应商不同

若供应商是既有 HTTPS Tunnel，在管理台配置对应适配器、密钥、账号和模型路由，不要把 Caddy 或 Nginx 的入口改指它。仅支持 Anthropic Messages 的供应商用 Anthropic 兼容适配器，基础 URL 如 `https://provider.example.org/v1`；适配器再拼接 `/messages`，不要重复写路径。按供应商要求选择 x-api-key 或 Bearer。客户端持有的是 HFI 密钥，不是上游密钥。开发用 `DEFAULT_MAGPIE_URL` 不能替代生产接入配置。

## 更新和恢复

运行时状态由 Redis 管理；控制台和账本使用一份加密快照。**同一份数据只运行一个 hfi-server**。Compose 默认一副本，更新先停旧实例再启动新实例；这不是跨主机锁，禁止手工扩容或让第二套服务同时写同一数据库/卷。更新前先排空正在生成的请求，备份 PostgreSQL 或文件快照，并另行保管密钥。停止可用 `docker compose stop`；不要用 `down -v` 删除数据卷。
