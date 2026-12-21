# 生产数据库与存储切换记录

本项目已完成从 Supabase 到自有服务器的切换。生产站点 `https://www.macvlsc.cn` 的文章、分类、标签、游戏排行榜、管理员认证和图片上传授权均运行在腾讯云上海轻量应用服务器上，读写服务器本机 PostgreSQL 16 的 `blog` 库；文章图片存放在 Vercel Blob。前端代码已不再依赖 `@supabase/supabase-js`，也不再读取 Supabase 环境变量。

## 当前线上架构

```
浏览器 ──HTTPS──> Vercel 静态托管（www.macvlsc.cn）
                         │  Vercel Edge rewrite /api/:path* -> https://1.15.238.15/api/:path*
                         ▼
              腾讯云上海 1.15.238.15:443 nginx（Let's Encrypt IP 证书）
                         │  proxy_pass http://127.0.0.1:8080
                         ▼
              Node.js 24.16 systemd 服务 new-blog-api.service
                         │  Unix 套接字 peer 认证（系统用户 blogauth）
                         ▼
              PostgreSQL 16：blog / blog_preview
```

- Vercel 只托管静态前端，`vercel.json` 保留 `/api/:path*` 到自有服务器的 Edge 重写和 SPA 回退；仓库中不再有 `api/` Serverless Functions，Hobby 的 12 个函数限制不再涉及本项目。
- 自有服务器上的 Node 后端入口为 `server/standalone.ts`，使用 `npm run build:api`（esbuild）打包成单文件 `/opt/new-blog-api/server.cjs`，由 systemd 服务 `new-blog-api.service` 以系统用户 `blogauth` 运行，监听 `127.0.0.1:8080`。
- 服务环境文件 `/etc/new-blog-api.env`（root 所有，权限 600）包含 `NODE_ENV`、`HOST`、`PORT`、`BLOG_DB_MODE=local`、`BLOG_DB_NAME=blog`、`BLOG_DB_PREVIEW_NAME=blog_preview` 和 `BLOB_READ_WRITE_TOKEN`。数据库不使用密码或 SSH 隧道，Node 进程通过 `/var/run/postgresql` 套接字以 OS 用户 `blogauth` 做 peer 认证。
- 后端根据 Vercel 传入的 `X-Forwarded-Host` 选择数据库：`*.vercel.app`（且不是 `git-main`）或 localhost 使用 `blog_preview`，其余域名（包括 `www.macvlsc.cn` 和服务器 IP）使用生产库 `blog`。同时用该原始 Host 做同源 CSRF 校验；Vercel Edge 已验证会转发 Cookie、`X-Blog-Admin`、`X-Blog-Game` 等请求头。
- nginx 站点 `/etc/nginx/sites-available/new-blog-api` 监听 443，只把 `/api/` 反向代理到 `127.0.0.1:8080`，其他路径返回 404；HTTP 80 上的原有静态站点配置保留，并增加 ACME webroot 路径。腾讯云轻量防火墙放行 TCP 22、80、443、14393 和 ICMP（全部 IPv4）。
- TLS 使用 Let's Encrypt 的 IP 地址短期证书（SAN `IP:1.15.238.15`，profile `shortlived`，有效期约 6 天），由 `/opt/certbot-venv` 中的 certbot 5.12 通过 HTTP-01 webroot 签发。`certbot.timer` 启用了覆盖配置，实际执行 `/usr/local/bin/new-blog-certbot-renew`（`certbot -q renew --no-random-sleep-on-renew --deploy-hook "systemctl reload nginx"`）；手动验证命令为 `/opt/certbot-venv/bin/certbot renew --dry-run --no-random-sleep-on-renew`。
- 最初尝试过 Vercel Functions（`hkg1`/`sin1`）经 SSH 22 转发 PostgreSQL 套接字，但部分 Lambda 出口实例到 `1.15.238.15` 的 TCP 连接超时，导致生产接口间歇性 503。切换为 Vercel Edge 回源到自有服务器后，12 次连续探测和 40 个并发 API 请求全部成功。`server/database.ts` 中保留的原 SSH 传输实现仅作为历史代码，线上不再使用；Vercel 项目中的 `BLOG_DB_*` 环境变量也仅保留用于旧部署回滚，当前站点不读取。

## 数据库与权限

- 服务器：腾讯云上海轻量应用服务器 `1.15.238.15`（`lhins-946sqxvy`），PostgreSQL 16.16，仅监听 Unix 套接字，数据库所有者 `postgres`。
- 生产库 `blog`；预览库 `blog_preview`。`pg_hba.conf` 在 `local all blogauth reject` 前配置了 `local blog blogauth peer` 和 `local blog_preview blogauth peer`；改动前备份为 `/etc/postgresql/16/main/pg_hba.conf.before-blog-20261221073640`。
- 应用角色 `blogauth`：连接数限制 12，`statement_timeout=5000`；只能按授权访问 `blog_content`、`blog_auth`、`blog_games` 等 schema。管理员表禁止应用写入，密码使用 Node `crypto` 的 argon2id 加盐哈希。
- 接口路由全部由 Node 后端处理：
  - `/api/posts`、`/api/categories`、`/api/tags`（公开 GET；`/api/posts?slug=...` 返回单篇详情）。
  - `/api/admin/posts`、`/api/admin/categories`、`/api/admin/tags`（管理员会话 + 同源 + JSON + `X-Blog-Admin: 1`；DELETE 请求需带空 JSON 对象 `{}`）。
  - `/api/admin/images`（管理员会话校验后，调用 `@vercel/blob/client` 签发图片上传令牌）。
  - `/api/auth/login`、`/api/auth/logout`、`/api/auth/session`。
  - `/api/games`：`GET` 返回 `{ scores }`，`GET ?slug=snake` 返回 `{ rows }`，`POST` 提交 `{ gameSlug, username, score }`（需 JSON、同源和 `X-Blog-Game: 1`，返回更新后的 `{ rows }`）。
- 排行榜保持原 Supabase RPC 语义：slug 为 `2048`/`tetris`/`snake`；无记录使用 `("-", 0)` 占位；按分数降序、同分用户名升序；事务和 `pg_advisory_xact_lock(918633,2)` 串行化提交；只有实际变化的行才更新 `updated_at`；昵称长度 1–16，分数为非负 32 位整数。
- 仓库中的 `docs/supabase-game-leaderboard.sql` 是 Supabase 时代的历史参考，不再用于线上；该文件原有的本地修改保持未提交状态。

## 数据迁移结果

- 文章、分类、标签通过 `scripts/import-content.mjs` 从 Supabase 导出 CSV（4 篇）加本地 `src/content/blog/hello-world.md` 导入生产库。
- 生产库基线：5 篇文章（3 篇已发布、1 篇推荐）、0 个分类、5 个标签、9 条游戏排行榜记录、1 个管理员账号、0 条会话。
- 管理员沿用预览阶段账号，账号文件在本机 `~/.config/new-blog/preview-admin.txt`（权限 600，不提交到 Git）；未迁移 Supabase Auth 用户和会话。
- 旧图片 `articles/2026-07-02/ryc6hf9l_image.png`（170,236 字节）已上传到 Vercel Blob 公共存储桶 `new-blog-images`（HKG1，`store_ccHWrCl85vdUc2ub`），新地址为
  `https://cchwrcl85vduc2ub.public.blob.vercel-storage.com/articles/2026-12-21/py4jwiea_ryc6hf9l_image.png`，
  内容与原图一致（旧 ETag `c88aadddb00110ff90b7956d1c5350ba`）。文章 `222` 的正文已替换为该地址（`cover_image` 原本为空）；生产库文章/封面中的 `supabase.co` 引用为 0。
- 图片上传流程：前端压缩后调用 `@vercel/blob/client` 的 `upload()`，将 `blob.generate-client-token` 事件 POST 到同源 `/api/admin/images`；后端验证管理员会话、同源、JSON、`X-Blog-Admin: 1` 和路径格式后签发有效期 10 分钟的客户端令牌，限制类型为 JPEG/PNG/WebP/GIF、大小 10MB；浏览器直接上传到 Blob，不需要服务端上传回调。

## 备份与恢复演练

服务器 `/var/backups/new-blog`（root 所有，权限 600）：

- `pre-cutover-20261221073640.dump`：改动前的 `blog_preview` 全库备份。
- `blog-initial-20261221073702.dump`：生产库初始化、导入文章和排行榜后的备份。
- `blog-before-cutover-20261221074513.dump`：图片地址更新后的生产库最终切换前备份。
- `blog-post-migration-20261221162614.dump`：线上验证完成后的生产库备份（42,565 字节）。

`blog-post-migration-20261221162614.dump` 已恢复到临时库 `blog_restore_test_final` 核验，再删除临时库：文章 5（已发布 3、推荐 1）、分类 0、标签 5、排行榜 9、管理员 1、会话 0、Supabase 引用 0。恢复命令示例（在服务器上以 root 执行）：

```sh
sudo -u postgres createdb -O postgres blog_restore_test
sudo -u postgres pg_restore -d blog_restore_test < /var/backups/new-blog/blog-post-migration-20261221162614.dump
```

不要直接覆盖线上 `blog` 库；恢复验证应先恢复到隔离库。

## 验证结果

- 本地：`npm run check:server` 通过；本地 PostgreSQL 下 `npm test` 共 20 个测试文件、94 项测试全部通过。
- 生产 API 自动化检查 23/23 通过：文章列表/详情、`222` 正文 Blob 图片可公开访问（170,236 字节）、生产库选择（`updated_at` 为 7 月而非预览库）、标签、游戏最高分、贪吃蛇 Top 3、`X-Blog-Admin` 与 `X-Blog-Game` 请求头转发、缺失 `X-Blog-Game` 的 CSRF 拒绝、低分提交不改变排行榜、管理员登录/会话/退出、图片上传令牌签发、标签创建与删除、管理员文章列表、退出后会话失效。
- 生产图片上传实测：通过 `@vercel/blob/client` 经线上 `/api/admin/images` 签发令牌并实际上传到 Blob，公开读取 200 后删除测试文件并确认 404。
- 生产并发验证：40 个并发 API 请求全部成功（约 435ms 完成），验证 Edge 回源链路稳定。
- 浏览器实测：首页、文章 `/blog/222`（Blob 图片 `naturalWidth=936`）、游戏中心最高分（4,440 / 40,210 / 150）、从游戏中心进入贪吃蛇详情页的 Top 3 排行榜（Charlie 150、Alice 100、Eve 100）、后台登录、分类与标签页、文章管理页、退出登录；资源和 DOM 中均无 Supabase 请求或引用。
- 生产数据库最终状态：标签 5、排行榜 9、管理员 1、会话 0；临时验证标签和测试 Blob 已清理。

## 运维命令

```sh
# 重新构建并部署后端（在本地仓库）
npm run check:server
npm run build:api
scp -i ~/.ssh/id_ed25519 dist-api/server.cjs root@1.15.238.15:/opt/new-blog-api/server.cjs
ssh -i ~/.ssh/id_ed25519 root@1.15.238.15 'systemctl restart new-blog-api && systemctl status new-blog-api --no-pager'

# 服务器排查
systemctl status new-blog-api
journalctl -u new-blog-api -n 100 --no-pager
nginx -t && systemctl reload nginx
curl -fsS https://1.15.238.15/api/health
/opt/certbot-venv/bin/certbot certificates
systemctl list-timers certbot.timer --no-pager
```

- 上述 `scp`/`ssh` 命令假设 root SSH 已通过控制台或其他方式授权；迁移期间临时使用的 root 公钥和 `blogauth` SSH 隧道公钥已在收尾时移除，日常维护可通过腾讯云控制台 OrcaTerm 或重新授权后的 SSH 操作。
- 证书为 6 天短期证书，依赖 `certbot.timer` 自动续期；若 Edge 回源出现 TLS 错误，先在服务器检查证书有效期并手动执行 `/usr/local/bin/new-blog-certbot-renew`。
- 更新 `BLOB_READ_WRITE_TOKEN` 时修改 `/etc/new-blog-api.env` 并重启 `new-blog-api`，不要把令牌写进仓库或前端环境变量。

## 回滚

- 应用回滚：在 Vercel 将 Production 部署回退到切换前部署（`main` 提交 `6854548`，部署 `dpl_GJj6AGvBRWJifK1rNLvTmnevXSwA`）可恢复旧 Supabase 前端和 Functions；旧部署仍保留原环境变量。也可以回滚 Git 提交后重新部署静态前端，并把 `vercel.json` 恢复为函数模式（需要重新部署旧函数代码）。
- 数据回滚：使用 `/var/backups/new-blog/blog-post-migration-20261221162614.dump` 或切换前备份恢复；先恢复到临时库验证，不要直接覆盖生产 `blog`。
- 服务器自身的 Node 服务、nginx 配置和 PostgreSQL 数据不随 Vercel 回滚删除。

## 收尾清理

- 已删除临时诊断接口 `api/netdiag.ts` 及其它 Vercel `api/` 函数，移除 SSH/socket 调试日志和错误日志中的临时诊断字段。
- 已移除迁移期间临时加入的 root SSH 公钥、`/etc/ssh/sshd_config.d/99-blog-migration.conf`（恢复默认 `MaxStartups`）以及 `blogauth` 的 SSH 隧道公钥。
- 已删除服务器 `/tmp` 与本地构建/验证临时文件；本地 `docs/supabase-game-leaderboard.sql` 保持原有未提交修改。
