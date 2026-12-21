# 生产数据库与存储切换记录

本项目已完成从 Supabase 到自有服务器的切换。生产站点 `https://www.macvlsc.cn` 的文章、分类、标签、接口游戏排行榜和后台登录均使用腾讯云上海轻量应用服务器上的 PostgreSQL；文章图片使用 Vercel Blob。前端代码已不再依赖 `@supabase/supabase-js`，也不再读取 Supabase 环境变量。

## 当前架构

- Vercel Production Functions（`hkg1`）通过 SSH 22 的受限 `blogauth` 公钥连接服务器，只转发 PostgreSQL Unix 套接字。
- 服务器：腾讯云上海轻量应用服务器 `1.15.238.15`（`lhins-946sqxvy`），PostgreSQL 16.16。
- 数据库：
  - 生产：`blog`，所有权 `postgres`，应用角色 `blogauth`。
  - 预览：`blog_preview`，仅用于 Vercel Preview。预览与生产不共享数据。
- `pg_hba.conf` 在 `local all blogauth reject` 之前增加 `local blog blogauth peer`，原文件备份为 `/etc/postgresql/16/main/pg_hba.conf.before-blog-20261221073640`。
- 后端启用条件：`VERCEL_ENV` 为 `preview` 或 `production`，且 `BLOG_DB_KEY` 存在且不是 `disabled`；未启用时接口返回 404。
- Vercel Production 环境变量新增：`BLOG_DB_HOST=1.15.238.15`、`BLOG_DB_FINGERPRINT`、`BLOG_DB_KEY`、`BLOG_DB_NAME=blog`。Preview 继续使用 `blog_preview`，项目级 Preview 的 `BLOG_DB_KEY` 在验证后恢复为 `disabled`；已创建的部署保留当时的配置。
- 旧的 `SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY` 仍保留在 Vercel Production 设置中作为历史配置，但当前代码不再读取它们，也不会把它们打进前端产物。

## 数据迁移结果

- 文章、分类、标签使用 `scripts/import-content.mjs` 从 `~/.config/new-blog/posts-20261221-1439.csv`（4 篇 Supabase 记录）加本地 `src/content/blog/hello-world.md` 导入生产库。
- 生产库核验：5 篇文章（3 篇已发布、1 篇推荐）、0 个分类、5 个标签、9 条游戏排行榜记录、1 个管理员账号；预览库保持相同的文章和排行榜基线。
- 管理员沿用预览阶段账号，账号信息保存在本机 `~/.config/new-blog/preview-admin.txt`（权限 600，不提交到 Git）。未迁移 Supabase Auth 用户和会话。
- 游戏排行榜迁移脚本 `database/migrations/003_games.sql`，新建 `blog_games` schema 和 `blog_games.leaderboard` 表，授予 `blogauth` 所需权限。已有的 9 条记录（含 UUID 和时间戳）原样导入预览库和生产库。
- 排行榜接口维护逻辑在 `server/games.ts` 中，使用事务及 PostgreSQL advisory lock 串行化提交；排名规则保持原 SQL 行为：分数降序，同分按用户名升序；只有实际发生变化的行才更新 `updated_at`。昵称去除首尾空白后长度 1–16；只接受 `2048`、`tetris`、`snake`；分数为非负 32 位整数。
- 排行榜接口（单个 Vercel Function 路由，满足 Hobby 计划 12 个函数上限）：
  - `GET /api/games`：返回三个游戏最高分 `{ scores }`。
  - `GET /api/games?slug=snake`：返回该游戏前三名 `{ rows }`。
  - `POST /api/games`：请求体 `{ gameSlug, username, score }`，需 JSON、同源和 `X-Blog-Game: 1`，返回更新后的 `{ rows }`。
- 仓库中的 `docs/supabase-game-leaderboard.sql` 是迁移前的历史参考，不再用于线上；该文件原有的本地修改保持未提交状态。

## 图片迁移

- 原 Supabase Storage `blog-images` 只有一张图片 `articles/2026-07-02/ryc6hf9l_image.png`（170,236 字节）。
- 上传到 Vercel Blob 公共存储桶 `new-blog-images`（HKG1，`store_ccHWrCl85vdUc2ub`），新地址：
  `https://cchwrcl85vduc2ub.public.blob.vercel-storage.com/articles/2026-12-21/py4jwiea_ryc6hf9l_image.png`
  文件内容与旧图片一致（ETag `c88aadddb00110ff90b7956d1c5350ba`）。
- 已在预览库和生产库将所有文章正文中的旧 Supabase 图片地址替换为新地址；两库当前 `supabase.co` 文章/封面引用均为 0。
- Vercel Blob 接入自动为 Production 和 Preview 添加了 `BLOB_STORE_ID`、`BLOB_WEBHOOK_PUBLIC_KEY`、`BLOB_READ_WRITE_TOKEN`。
- 管理员上传流程：前端压缩后调用 `@vercel/blob/client` 的 `upload()`；`/api/admin/images` 验证管理员会话、同源请求、JSON、`X-Blog-Admin: 1`，校验路径格式后签发有效期 10 分钟的客户端令牌，限制类型 `image/jpeg`、`image/png`、`image/webp`、`image/gif` 和大小 10MB；浏览器直接上传到 Blob，不经过 Function 请求体限制，也不需要上传完成回调。

## 备份与恢复演练

服务器 `/var/backups/new-blog`（root 所有，权限 600）：

- `pre-cutover-20261221073640.dump`：改动前的 `blog_preview` 全库备份。
- `blog-initial-20261221073702.dump`：生产库初始化、导入文章和排行榜后的备份。
- `blog-before-cutover-20261221074513.dump`：图片地址更新后的生产库最终备份。

最终备份已恢复到临时库 `blog_restore_test` 核验：文章 5（已发布 3、推荐 1、包含 Blob 图片地址 1）、分类 0、标签 5、排行榜 9、管理员 1、会话 0、Supabase 引用 0；核验后删除临时库。恢复命令示例（在服务器上以 root 执行）：

```sh
sudo -u postgres createdb -O postgres blog_restore_test
sudo -u postgres pg_restore -d blog_restore_test < /var/backups/new-blog/blog-before-cutover-20261221074513.dump
```

不要直接覆盖线上 `blog` 库；恢复验证应先恢复到隔离库。

## 验证与回滚

- `npm run check:server` 通过；本地 PostgreSQL 下 `npm test` 共 20 个测试文件、94 项测试全部通过。
- 真实预览环境已验证：文章列表/详情、Blob 图片加载、游戏最高分与前三名、成绩提交与校验、后台登录/文章列表/分类标签页签/退出；预览排行榜测试数据已恢复为迁移基线。
- 生产切换后验证：见下节（合并并推送 `main` 后补充实际部署与线上检查结果）。
- 回滚应用：在 Vercel 把 Production 部署回退到切换前部署（`main` 提交 `6854548`，部署 `dpl_GJj6AGvBRWJifK1rNLvTmnevXSwA`），即可恢复旧的 Supabase 前端；旧部署仍保留原环境变量。服务器 `blog` 库和备份不随回滚删除。
- 服务器访问：迁移期间临时添加的 root SSH 公钥已在完成后移除；线上 Functions 仅使用原先受限的 `blogauth` 强制命令公钥。
