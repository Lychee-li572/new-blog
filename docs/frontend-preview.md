> 本文记录前端接入新后端的预览阶段。后续已完成游戏排行榜、图片存储和生产数据库切换，当前完整架构、生产配置、备份与回滚见[生产数据库与存储切换记录](production-migration.md)。当前代码不再保留 Supabase 前端分支，也不再使用 `VITE_BLOG_DATA_SOURCE`。

# 博客前端与管理后台接口接入

本次改造把博客前台和管理后台的数据访问层接到新后端 API，仍然只在独立预览环境启用。生产博客继续使用 Supabase 和本地 Markdown，新旧环境没有双写、同步或自动切换。

## 运行模式

前端通过 `VITE_BLOG_DATA_SOURCE` 选择数据源：

- 未设置或不是 `api`：保持原行为，前台读取 Supabase 与本地 Markdown，管理后台使用 Supabase Auth 和 `posts` 表。生产构建走这一分支。
- `api`：前台读取 `/api/posts`、`/api/categories`、`/api/tags`，管理后台使用新管理员认证和 `/api/admin/*`。独立预览包和 Vercel 预览部署使用这一分支。

`vite.config.ts` 会在 `VERCEL_ENV=preview` 且未显式设置数据源时自动使用 `api`。`scripts/build-blog-preview.mjs` 在独立目录构建并显式设置 `VITE_BLOG_DATA_SOURCE=api`，不会复制 `.env.local`，还会检查产物中不含本机真实的 Supabase 配置。预览构建中的 Supabase 客户端延迟初始化，只保留占位地址，用于尚未迁移的游戏排行榜等模块。

## 前台改动

- `src/api/client.ts`：统一请求封装，带同源凭据、禁用缓存；管理员写请求自动附带 JSON 和 `X-Blog-Admin: 1`；接口错误转换为中文提示。
- `src/api/content.ts`：公开文章、推荐文章、详情以及管理员文章、分类、标签接口封装。
- `src/composables/usePosts.ts`：接口模式下列表只加载元数据，推荐通过 `featured=true` 单独读取；详情通过 `GET /api/posts?slug=...` 按需加载并渲染 Markdown。API 模式每次进入页面都会重新读取，后台修改后返回前台即可看到最新内容。接口异常会显示可读错误。
- `src/views/BlogPost.vue`：进入文章页后按 slug 加载正文，区分加载中、文章不存在和加载失败。
- `src/views/HomePage.vue`、`src/views/BlogList.vue`：在加载失败时展示错误提示。文章卡片、搜索、目录和原有样式保持不变。

接口模式下不合并本地 Markdown，因为 `hello-world` 已在数据迁移阶段导入 PostgreSQL。地图、工具箱、拼豆等本地功能不变。游戏排行榜和图片上传尚未迁移：预览后台上传图片会提示“独立预览暂未接入图片上传”，文章中的现有图片地址继续使用原存储服务。

## 管理后台改动

- `src/composables/useAdmin.ts`：接口模式下登录、退出、会话恢复使用 `/api/auth/*`；文章列表、详情、新建、修改、删除、推荐切换和分类标签增删改查使用 `/api/admin/*`；任意管理员接口返回 401 时自动回到登录状态。
- `src/views/AdminLogin.vue`：展示接口返回的具体错误，例如凭据错误、登录限流、会话服务不可用。
- `src/views/AdminPage.vue`：直接访问 `/admin` 登录后会加载文章列表；提供“文章管理”和“分类与标签”两个页签（仅接口模式显示），退出登录时清空状态。
- `src/components/AdminPostEditor.vue`：新增推荐开关，只有已发布文章才能勾选推荐，取消发布时自动取消推荐；错误提示来自接口。新建文章默认使用草稿状态；标签输入支持中英文逗号。
- `src/components/AdminPostList.vue`：推荐按钮支持设置和取消推荐。
- `src/components/AdminTaxonomy.vue`：新增分类与标签管理，可查看文章数、新建、重命名和删除；被文章引用而无法删除时展示接口错误。

生产环境的管理后台仍按原方式使用 Supabase，分类与标签页签不会显示。

## 构建与测试

```sh
npm ci
npm run check:server
npm test
npm run build:blog-preview
```

最后一条命令输出独立预览目录，包含编译后的 `api/`、`server/`、Vite 构建的 `dist/` 以及部署配置。需要运行 PostgreSQL 集成测试时，按 [认证预览说明](admin-auth-preview.md) 配置独立本地测试库和 `BLOG_TEST_*` 环境变量。

本次新增的前端接口测试覆盖：请求头和错误映射、公开与管理员接口封装、文章列表与详情懒加载、管理员登录与会话、文章增删改与推荐、分类标签管理、后台直接登录后加载列表、编辑器推荐约束，以及文章详情异常状态。

## 部署与回滚

- 只部署到 Vercel 的 Preview 环境，不修改 `www.macvlsc.cn` 指向的 Production 部署，也不把独立预览包提升为生产。
- 预览部署需要项目 Preview 环境变量 `BLOG_DB_HOST`、`BLOG_DB_FINGERPRINT`、`BLOG_DB_KEY`。`BLOG_DB_KEY` 是专用私钥的 Base64 单行值。部署创建并稳定后把项目级 `BLOG_DB_KEY` 改回 `disabled`，避免后续预览继承；已创建的部署保留当时的配置。
- 预览部署受 Vercel 访问保护。管理员仍使用独立预览账号，密码保存在本机 `~/.config/new-blog/preview-admin.txt`，不要提交到 Git。
- 预览验证产生的临时文章、分类和标签应在结束前删除，保持预览库原有迁移数据。
- 回滚时停用或删除本次预览部署即可。生产域名、Supabase、原管理后台和原图片存储均未改动。
