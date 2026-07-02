# 博客文章图片上传功能设计

## 概述

在管理后台的文章编辑器中，为博主提供插入图片的能力。编辑器从纯 `<textarea>` 升级为 Milkdown 富文本 Markdown 编辑器，图片上传到 Supabase Storage，以 Markdown 图片语法 `![alt](url)` 嵌入文章内容。

## 架构

```
┌──────────────────────┐     Upload API       ┌───────────────────────┐
│  AdminPostEditor.vue  │ ──────────────────>  │  Supabase Storage     │
│   ┌─────────────────┐ │   multipart/form     │  (blog-images bucket) │
│   │ MilkdownEditor  │ │                     │  ──── CDN ──────────> │
│   │  (Vue 3)        │ │   public URL 返回    │                       │
│   └─────────────────┘ │ <──────────────────  └───────────────────────┘
│        │ content       │
│        v               │
│   form.content         │
│   (Markdown 字符串)    │
│        │               │
│        v               │
│   Supabase posts       │
│   .content (TEXT)      │
└──────────────────────┘

             前端渲染
   Markdown ──> markdown-it ──> <img src="...">
```

## 依赖

### 新增 npm 包

| 包名 | 用途 |
|------|------|
| `@milkdown/vue` | Milkdown Vue 3 绑定 |
| `@milkdown/kit` | 核心预设（CommonMark + GFM + 编辑器工具链） |
| `@milkdown/theme-nord` | 编辑器主题样式 |
| `@milkdown/plugin-upload` | 图片上传插件 |

无需额外安装 Supabase Storage SDK——`@supabase/supabase-js` 已包含 `supabase.storage` API。

## 组件设计

### MilkdownEditor.vue（新增）

```
Props:
  modelValue: string     — 当前 Markdown 内容（父组件通过 v-model 绑定）
  placeholder?: string   — 编辑器空状态占位文字

Emits:
  update:modelValue      — 内容变化时触发，传递当前 Markdown 字符串
  imageUploading         — 图片上传中，传递 boolean 状态（用于父组件显示 loading）
  imageError             — 图片上传失败时触发，传递错误消息字符串

Slots: 无
```

内部行为：
- 挂载时接收 `modelValue` 作为编辑器初始内容
- 内容变化时通过 `onMarkdown` 回调触发 `update:modelValue`，传递 Markdown 字符串
- 通过 `@milkdown/plugin-upload` 的 `uploadConfig` 配置图片上传处理函数
- 图片上传回调内部调用 `useImageUpload().uploadAndGetUrl(file)`

### AdminPostEditor.vue（修改）

变更范围：
- 将 `<textarea rows="16" v-model="form.content">` 替换为 `<MilkdownEditor v-model="form.content" />`
- 移除 textarea 的 `required` 校验
- 如有必要，在编辑器上方或保存按钮旁显示上传进度状态
- 其余字段（标题、slug、摘要、分类、标签、发布开关）完全不变，布局不受影响

### useImageUpload.ts（新增 composable）

```
useImageUpload()
  .uploadAndGetUrl(file: File, signal?: AbortSignal): Promise<string>
    - 上传前验证文件类型和大小
    - 可选的 AbortSignal 支持取消上传
    - 上传成功返回公开 URL
```

路径命名规则：

```
articles/{date}/{uuid}_{filename}
  date     — 上传日期 YYYY-MM-DD，如 2026-07-02
  uuid     — 简短 UUID（取前 8 位），防冲突
  filename — 原始文件名（服务端保留原扩展名）
```

**为什么不用 slug**：新建文章时 slug 尚未确定，用日期 + UUID 确保无状态、无冲突。

上传前处理流水线：

1. **文件类型检查**：只接受 `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`
2. **文件大小检查**：超过 10MB 拒绝（Supabase Storage 单文件上限）
3. **客户端图片压缩**（仅对 JPG/PNG/WebP）：
   - 使用 `canvas` 绘制图片
   - 最大宽高 1920px（保持比例）
   - 输出格式优先 WebP（浏览器支持时），JPEG 兜底
   - 质量 85%
4. **上传**：`supabase.storage.from('blog-images').upload(path, compressedFile, { cacheControl: '31536000', upsert: false })`
5. **返回公开 URL**：`supabase.storage.from('blog-images').getPublicUrl(path).data.publicUrl`
6. **错误处理**：网络错误时自动重试 1 次，间隔 1 秒；文件被拒时抛出明确错误信息

## Supabase Storage 配置（已验证）

| 项目 | 状态 | 备注 |
|------|------|------|
| Bucket `blog-images` | ✅ 已创建，Public | — |
| 公开读取（SELECT） | ✅ | 所有用户可查看图片 |
| 认证用户上传（INSERT） | ✅ | `auth.role() = 'authenticated'` |
| 认证用户更新/删除 | ✅ | 同上 |
| Anon 上传被 RLS 拦截 | ✅ 已通过 API 验证 | 返回 403 |

## 数据流

### 图片上传流程

```
用户在编辑器内触发图片插入（拖拽 / 粘贴 / 工具栏按钮）
  │
  ▼
Milkdown upload plugin 接收到 File 对象
  │
  ▼
checkFileType() ── 非图片格式 → 提示 "仅支持 JPG/PNG/WebP/GIF 格式"
  │
  ▼
checkFileSize() ── >10MB → 提示 "图片大小不能超过 10MB"
  │
  ▼
compressImage(file) ── 缩小到 1920px + 85% 质量
  │
  ▼
upload(path, compressedFile) ── supabase.storage
  │
  ├── 成功 → 返回 publicUrl
  │   → Milkdown 编辑器自动插入 ![描述](publicUrl)
  │
  └── 失败 → 重试 1 次
       ├── 重试成功 → 同上
       └── 重试失败 → 显示 toast: "图片上传失败，请重试"
```

### 文章编辑流程

```
编辑已有文章：
  fetchPost(id) → post.content（纯 Markdown 字符串）
  → MilkdownEditor modelValue = content（编辑器加载并渲染 Markdown）
  → 用户编辑内容
  → 编辑器 onChange 实时触发 → form.content 同步更新
  → 用户点击保存 → updatePost(id, { content: form.content, ... })

新建文章：
  form.content = "" → MilkdownEditor modelValue = ""
  → 用户编辑内容
  → onChange → form.content 同步更新
  → 用户点击保存 → createPost({ content: form.content, ... })
```

v-model 绑定的实时同步机制：编辑器内容变化时立即更新父组件的 `form.content`，用户随时保存都拿到最新内容。

## 样式与主题

- Milkdown 编辑器采用 `theme-nord` 主题，配色与现有设计系统（温暖书卷风）兼容
- 编辑器容器固定最小高度 400px，避免空状态闪烁
- 编辑器宽度占满父容器（`w-full`）
- 工具栏精简：只保留标题、加粗、斜体、引用、无序列表、有序列表、代码块、图片上传——移除与博客写作无关的按钮（字体颜色、字号、居中、表格等）
- Milkdown 编辑器内部预览使用其自身的 ProseMirror 渲染，与前台文章页的 `markdown-it` 渲染独立——两者渲染结果可能略有差异，但常见 Markdown 语法行为一致

## 风险与缓解

| 风险 | 等级 | 缓解措施 |
|------|------|---------|
| Milkdown 与 markdown-it 渲染不一致 | 中 | 常见语法一致；上线前用已有文章做一轮对比测试 |
| 大图片上传慢 | 中 | 客户端压缩到 1920px + 85% 质量，常规手机照片压缩后 ~200KB |
| Supabase Storage 国内访问慢 | 中 | 压缩减小体积作为第一道防线；后续可在 URL 前加 CDN 层 |
| 编辑器包体积 | 低 | Milkdown 全家桶 ~500KB unpkg / ~150KB gzipped；仅在管理后台页面加载，不影响前台首页性能 |
| 编辑器空状态闪烁 | 低 | 设置固定高度容器 + placeholder 文字，加载完成后才渲染编辑器实例 |
| 新建文章时上传图片路径无 slug | 低 | 路径用日期+UUID，不依赖 slug |

## 不建议纳入本次范围

- 图片管理功能（浏览/删除/重命名历史图片）——YAGNI，后续有需求再议
- 图片 CDN 加速层（如 Cloudflare Images / ImgProxy）——可作为独立优化项后续迭代
- 文章内图片懒加载——属于前台渲染优化，与本功能无关
- 拖拽调整图片尺寸 / 对齐方式——超出 Markdown 表达能力，强行做会破坏数据格式一致性
- 上传进度条——Milkdown upload plugin 原生不暴露进度，Supabase JS SDK 支持 XHR 进度但需要切换到 `upload` 的手动模式；作为后续优化

## 验收标准

1. 管理后台编辑文章时，可以通过工具栏按钮选择图片并插入
2. 管理后台编辑文章时，可以从系统拖拽图片到编辑器并插入
3. 图片上传后在编辑器中显示为 Markdown `![alt](url)` 语法 + ProseMirror 内的图片预览
4. 文章保存后，前台页面正确渲染该图片
5. 非图片格式文件被拒绝并提示
6. 未登录用户无法通过 API 上传图片（RLS 已验证）
7. 已有文章编辑时，原内容完整保留，不受编辑器升级影响
