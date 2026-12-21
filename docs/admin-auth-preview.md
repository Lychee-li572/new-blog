> 本文是认证预览阶段的历史记录；其中“生产仍使用 Supabase”“经 SSH 调用 Functions”等描述已过时。当前生产架构、配置与回滚见[生产数据库与存储切换记录](production-migration.md)。

# 博客管理员认证预览

本文记录登录页和三个认证接口。后续新增的文章、分类和标签接口见[内容预览说明](content-preview.md)。生产博客、文章、图片、游戏和原管理页继续使用 Supabase。新旧账号互相独立，不同步密码或会话。不要把认证预览包提升到生产，它只包含管理预览页和后端接口。

## 运行方式

- 用户先通过 Vercel 的预览访问验证，再用独立的管理员邮箱和密码登录。新页面位于预览的根路径。
- Node.js 24.16 在香港运行 Vercel Functions。服务端经 SSH 22 连接上海实例，校验 Ed25519 主机指纹。PostgreSQL 16 只接受 Unix 套接字连接。
- 系统用户和数据库角色都叫 `blogauth`。系统用户没有管理权限。由 root 管理的公钥使用 `restrict` 和强制命令 `/usr/bin/timeout 360 /usr/bin/nc -U /var/run/postgresql/.s.PGSQL.5432`，不给交互 Shell、端口转发或任意命令。pg_hba.conf 先匹配 `local blog_preview blogauth peer`，再匹配 `local all blogauth reject`。
- 数据库由 postgres 持有。应用角色只能连接预览库，在认证 schema 中可读取管理员、增删和读取会话、维护限流记录。应用连接池每实例最多 2 条连接，数据库角色上限 12。初始化后的管理员表禁止应用写入。
- 仅当 `VERCEL_ENV=preview` 且配置了密钥时启用接口。未启用时返回 404。缺少连接配置或数据库异常时返回 503，客户端不接收底层异常详情。

## 接口

| 路径 | 请求 | 结果 |
| --- | --- | --- |
| `/api/auth/login` | POST，JSON 包含 email 和 password | 200 返回 user 并写入 Cookie，错误凭据 401，超限 429 |
| `/api/auth/session` | GET | 200 返回 user，未登录或已过期 401 |
| `/api/auth/logout` | POST，JSON 空对象 | 删除服务器会话并清除 Cookie，返回 204 |

写请求要求同源 HTTPS、`Content-Type: application/json` 和 `X-Blog-Admin: 1`。会话 Cookie 使用 Secure、HttpOnly、SameSite=Strict，固定 8 小时过期。只在数据库保存令牌的 SHA-256 摘要。密码由 Node 原生 Argon2id 加盐处理。10 分钟内每个账号允许尝试 8 次，登录成功重置账号计数，每个 IP 允许 20 次。未开放注册和密码重置。

## 构建与验证

使用支持原生 Argon2 的 Node.js 24.16 或更新的 24.x。

```sh
npm ci
npm run check:server
npm test
npm run build:auth-preview
```

最后一条命令打印独立打包目录，内含编译后的函数、登录预览和部署配置。默认测试跳过 PostgreSQL 集成用例。运行集成用例时，在独立本地 PostgreSQL 上创建登录角色 blogauth 和空数据库 blog_auth_test，使用所有者依次运行 database/migrations/001_admin.sql 和 database/migrations/002_content.sql。将环境变量 BLOG_TEST_SOCKET、BLOG_TEST_PORT、BLOG_TEST_OWNER 设为本地 Unix 套接字目录、端口和库所有者，再运行 npm test。

## 重新部署与撤销

1. 确认目标为承载博客域名的 Vercel 项目 new-blog，检查预览访问保护。不要依赖工作区原有的 .vercel 关联。
2. 在受控的 Preview 环境配置敏感变量 BLOG_DB_HOST、BLOG_DB_FINGERPRINT 和 BLOG_DB_KEY。后两者分别是 SSH Ed25519 主机公钥的 SHA-256 摘要（标准 Base64，含末尾填充，不含 SHA256 前缀）和整份 OpenSSH 私钥的 Base64 单行值。不要使用 VITE_ 前缀。主机指纹须通过腾讯云控制台独立核对。
3. 将上述打包目录仅部署到 Preview。优先使用独立分支限定变量。本次使用已有项目手动部署，配置私钥期间确认无其他预览同时部署。部署创建后已把项目级 BLOG_DB_KEY 改为 disabled，现有部署保留当时的配置。后续部署须重新注入，勿直接重新部署旧包。
4. 核验登录、刷新、退出、旧会话失效，以及生产域名仍指向原部署。修改项目变量不会撤销旧部署持有的密钥。要立即撤销访问，在上海服务器移除专用授权公钥并终止 blogauth 的现有数据库会话，保留其他用户和原登录配置。
5. 本机凭据和专用密钥保存在 ~/.config/new-blog 下，分别是 preview-admin.txt 和 preview-db-ed25519，权限 600。请勿把这些文件加入 Git 或打包目录。

## 数据维护

- 以数据库所有者在 blog_preview 运行 database/migrations/001_admin.sql。初始空表建好后以独立管理权限写入邮箱和 server/password.ts 生成的密码哈希。更换密码或停用账号时，在同一事务内删除该账号的全部 admin_sessions。
- database/maintenance.sql 可清理过期会话及限流记录。判断是否过期不依赖清理任务。
- 服务器上的 /var/backups/new-blog/auth-initial.dump 是初始化后的一次性 pg_dump 备份。当前没有启用定时或异地备份。正式迁移博客数据前另行配置并做恢复演练。
