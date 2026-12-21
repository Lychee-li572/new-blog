> 后续已完成游戏排行榜、图片存储和生产数据库切换，当前生产已使用服务器 PostgreSQL；完整状态见[生产数据库与存储切换记录](production-migration.md)。

> 本文是内容预览阶段的历史记录；其中“生产仍使用 Supabase”等描述已过时。当前生产已使用自有服务器 PostgreSQL，完整状态见[生产数据库与存储切换记录](production-migration.md)。


# 文章迁移与预览接口

生产前端和管理后台仍使用 Supabase。完整前端与后台接入新接口的预览说明见[博客前端与管理后台接口接入](frontend-preview.md)。

## 现状

当前生产博客仍使用 Supabase 和本地 Markdown。新预览只读展示上海 PostgreSQL 中的内容，管理员写接口只改预览库。两个环境没有双写、定时同步或自动切换。不要将独立预览包提升到生产。

- Supabase 管理后台以 postgres 角色导出 public.posts 的 4 行，其中 2 篇已发布、2 篇草稿。匿名 API 会漏掉草稿。导出文件留在本机用户私有的 ~/.config/new-blog 目录下，包含草稿，不要提交或打包。
- src/content/blog/hello-world.md 也在现有网站展示，按原页面剥离 frontmatter 后的 Markdown 正文导入。日期按 UTC 零点写入，ID 由文件名稳定生成。若同名 slug 已存在，程序停止以便人工核对。
- blog_content.posts 保存正文、摘要、封面引用、阅读时长、发布推荐标记、来源和时间。分类、标签、按原顺序的关联分别存放在 categories、tags、post_tags。post_details 视图恢复原 category 和 tags 结构。原数据中未填分类，保持空字符串且不创建空分类。已在源表核对空摘要是空字符串，空封面是 NULL。
- 实测 5 篇、3 篇公开、1 篇推荐、0 个分类、5 个标签、5 条关联。访客可见 4 个标签。文章正文中的图片仍指向原存储地址。图片文件、游戏排行与原有账号体系均未迁移。
- 服务器 /var/backups/new-blog 下保留迁移前备份 before-content-20261221143901.dump、迁移后备份 content-initial-20261221.dump 和仅业务 schema 的 posts-20261221.dump。优先恢复到空的隔离库并核验，不要覆盖正在使用的数据库。

## 导入和核验

1. 从 Supabase Table Editor 导出 posts 全表 CSV，核对管理员记录总数、空值含义和换行。脚本按本次导出格式读取，标签列使用 JSON 数组。文件权限设为 600。
2. 以数据库所有者在预览库按顺序应用 database/migrations/001_admin.sql、002_content.sql。已有的 blogauth 角色不具备建表权限。
3. 使用 Node.js 24.16 和 Python 3。在授权终端配置 BLOG_DB_HOST、BLOG_DB_FINGERPRINT、BLOG_DB_KEY，格式见 [预览环境配置](admin-auth-preview.md)。不要把密钥放到客户端变量或日志。
4. 分别运行下面三条命令。将 POSTS_CSV 指向完整导出文件。设置 BLOG_TEST_SOCKET、BLOG_TEST_PORT 时改用本地 Unix 套接字中的 blog_auth_test，没有设置时目标为 blog_preview。

```sh
node --experimental-transform-types scripts/import-content.mjs "$POSTS_CSV" --check
node --experimental-transform-types scripts/import-content.mjs "$POSTS_CSV" --apply
node --experimental-transform-types scripts/import-content.mjs "$POSTS_CSV" --check
```

检查模式在事务内模拟插入并回滚。首次导入只新增缺少的记录，核对全部字段、标签顺序和微秒时间后提交。相同快照复跑应显示 inserted 和 mismatches 均为 0。相同 ID 数据发生变化时回滚，不会自动合并修改或删除目标中多出来的记录。正式切换前重新导出最新数据，单独比对新增、变更和删除项。不要以首次快照直接替代线上数据。

## Vercel 接口

预览包用 npm run build:auth-preview 生成，仍遵循 [认证预览部署流程](admin-auth-preview.md)。访问整个部署需要通过 Vercel 预览保护。下表的访客指没有博客管理员会话的请求。部署时仅上传生成目录，不包含 Supabase 凭据、快照或原站前端。

| 方法与路径 | 行为 |
| --- | --- |
| GET /api/posts | 已发布文章列表，返回 posts、total、limit、offset，列表不传正文 |
| GET /api/posts?slug=hello-world | 已发布正文，返回 post。草稿和不存在的文章都返回 404 |
| GET /api/categories 或 /api/tags | 仅列出已发布文章使用的分类或标签，附 post_count |
| GET /api/admin/posts | 含草稿，支持 published=true 或 false，按创建时间倒序 |
| GET /api/admin/posts?id=UUID | 管理员详情，含正文 |
| POST /api/admin/posts | 新建，必填 title、slug、content，默认草稿 |
| PATCH /api/admin/posts?id=UUID | 修改指定字段，可单独更新 published 或 featured |
| DELETE /api/admin/posts?id=UUID | 删除文章及标签关联，保留分类和标签 |
| GET /api/admin/categories 或 /api/admin/tags | 所有分类或标签以及文章数，含未使用项 |
| POST、PATCH、DELETE /api/admin/categories 或 /api/admin/tags | 创建和改名传 name。修改、删除用 id 查询参数。引用中的记录不可删除 |

文章列表支持 category、tag、featured、q、limit 和 offset。q 搜索标题和摘要。默认 20 条，最大 100 条。详情查询独占 slug 或 id 参数。预览页面展示前 100 条，展开时以纯文本展示原始 Markdown。

管理员接口使用现有预览会话，写请求要求同源、JSON 和 X-Blog-Admin 请求头值 1。DELETE 传空 JSON 对象。文章体可包含 summary、category、tags、cover_image、read_time、published、featured。分类传名称，标签传字符串数组，自动补建并去重。空分类或空数组可解除关联。最多 50 个标签，写请求上限 2 MB。推荐只能指向已发布文章，切换推荐在事务内执行，下架自动取消推荐。重复名称、重复 slug 和删除仍被引用的分类标签返回 409。

## 测试

npm run check:server 检查服务端类型。npm test 默认跳过需要本地 PostgreSQL 的测试。运行完整套件须使用独立本地测试库 blog_auth_test，创建 blogauth 角色并应用两份迁移，然后设置 BLOG_TEST_SOCKET、BLOG_TEST_PORT 和 BLOG_TEST_OWNER。测试会在该隔离库内创建临时文章、切换推荐、恢复推荐并清理记录。不要对线上库执行集成测试。
