# 文章图片上传功能 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 管理后台的文章编辑器支持插入图片，图片上传到 Supabase Storage，以 Markdown `![](url)` 语法嵌入文章内容。

**Architecture:** AdminPostEditor.vue 中的 textarea 替换为 Milkdown 富文本 Markdown 编辑器（Vue 3），图片通过 useImageUpload composable 上传到 Supabase Storage blog-images 桶，上传前做客户端压缩，返回的公开 URL 直接插入编辑器。

**Tech Stack:** Vue 3, Milkdown 7, Supabase Storage, Vite, TypeScript

---

## 文件结构

```
src/
├── composables/
│   └── useImageUpload.ts     [新增] 图片上传逻辑（验证+压缩+上传）
├── components/
│   ├── MilkdownEditor.vue    [新增] Milkdown 编辑器封装组件
│   └── AdminPostEditor.vue   [修改] 替换 textarea 为 MilkdownEditor
package.json                  [修改] 添加 Milkdown 依赖
```

## 任务分解

### Task 1: 安装 Milkdown 依赖

**Files:**
- Modify: `package.json`

- [ ] **Step 1: 安装 npm 包**

```bash
cd /Users/lychee/Workspace/new-blog
npm install @milkdown/vue@7.21.2 @milkdown/kit@7.21.2 @milkdown/theme-nord@7.21.2 @milkdown/plugin-upload@7.21.2
```

安装后确认：

```bash
npm ls @milkdown/vue @milkdown/kit @milkdown/theme-nord @milkdown/plugin-upload 2>/dev/null | grep milkdown
```

期望输出包含对应包名和版本号。

- [ ] **Step 2: 验证 TypeScript 类型可解析**

```bash
cd /Users/lychee/Workspace/new-blog
node -e "
const path = require('path');
const pkgs = ['@milkdown/vue', '@milkdown/kit', '@milkdown/theme-nord', '@milkdown/plugin-upload'];
pkgs.forEach(p => {
  try {
    const resolved = require.resolve(p, { paths: [process.cwd()] });
    console.log(p + ': ✓ (' + path.relative(process.cwd(), resolved) + ')');
  } catch(e) {
    console.log(p + ': ✗ not found');
  }
});
"
```

期望每个包都能 resolve。

---

### Task 2: 创建 useImageUpload composable

**Files:**
- Create: `src/composables/useImageUpload.ts`

- [ ] **Step 1: 编写 composable 源码**

```typescript
/**
 * 图片上传 composable
 *
 * 流程：文件类型/大小校验 → canvas 压缩 → Supabase Storage 上传 → 返回公开 URL
 */

import { supabase } from "@/utils/supabase"

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const MAX_WIDTH = 1920
const COMPRESS_QUALITY = 0.85

export interface UploadResult {
  url: string
  path: string
}

function generateStoragePath(file: File): string {
  const date = new Date().toISOString().slice(0, 10)
  const uuid = Math.random().toString(36).slice(2, 10)
  const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_")
  return `articles/${date}/${uuid}_${safeName}`
}

/**
 * 客户端压缩图片（canvas），输出 WebP 格式
 */
function compressImage(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    // GIF 不压缩，直接返回
    if (file.type === "image/gif") {
      resolve(file)
      return
    }

    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement("canvas")
      let { width, height } = img

      if (width > MAX_WIDTH) {
        height = Math.round(height * (MAX_WIDTH / width))
        width = MAX_WIDTH
      }

      canvas.width = width
      canvas.height = height

      const ctx = canvas.getContext("2d")
      if (!ctx) {
        reject(new Error("无法创建 canvas 上下文"))
        return
      }

      ctx.drawImage(img, 0, 0, width, height)

      const outputType = file.type === "image/png" ? "image/png" : "image/webp"
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob)
          else reject(new Error("图片压缩失败"))
        },
        outputType,
        outputType === "image/png" ? 1 : COMPRESS_QUALITY
      )
    }

    img.onerror = () => reject(new Error("图片加载失败"))
    img.src = URL.createObjectURL(file)
  })
}

/**
 * 上传图片到 Supabase Storage，返回公开 URL
 */
export async function uploadImage(
  file: File,
  signal?: AbortSignal
): Promise<UploadResult> {
  // 文件类型校验
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error(`不支持的文件格式: ${file.type}，仅支持 JPG/PNG/WebP/GIF`)
  }

  // 文件大小校验
  if (file.size > MAX_FILE_SIZE) {
    throw new Error("图片大小不能超过 10MB")
  }

  // 客户端压缩
  const compressed = await compressImage(file)

  // 构造路径并上传
  const path = generateStoragePath(file)
  const uploadFile = new File([compressed], file.name, {
    type: compressed.type || file.type,
  })

  const { error } = await supabase.storage
    .from("blog-images")
    .upload(path, uploadFile, {
      cacheControl: "31536000",
      upsert: false,
      ...(signal ? { signal } : {}),
    })

  if (error) {
    // 自动重试一次
    const { error: retryError } = await supabase.storage
      .from("blog-images")
      .upload(path, uploadFile, {
        cacheControl: "31536000",
        upsert: false,
      })

    if (retryError) {
      throw new Error(
        retryError.message === "The resource already exists"
          ? "图片上传失败：文件已存在"
          : `图片上传失败: ${retryError.message}`
      )
    }
  }

  // 获取公开 URL
  const { data: urlData } = supabase.storage
    .from("blog-images")
    .getPublicUrl(path)

  return { url: urlData.publicUrl, path }
}
```

- [ ] **Step 2: 编写单元测试**

**Files:**
- Create: `tests/composables/useImageUpload.test.ts`

```typescript
import { describe, expect, it, vi, beforeEach } from "vitest"
import { uploadImage } from "@/composables/useImageUpload"

// Mock supabase
vi.mock("@/utils/supabase", () => ({
  supabase: {
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        getPublicUrl: vi.fn(() => ({
          data: {
            publicUrl:
              "https://mlirosdyjyytxzorsoum.supabase.co/storage/v1/object/public/blog-images/articles/2026-07-02/test_img.jpg",
          },
        })),
      })),
    },
  },
}))

describe("uploadImage", () => {
  it("accepts valid image types", async () => {
    const file = new File(["fake-image"], "test.jpg", { type: "image/jpeg" })
    const result = await uploadImage(file)
    expect(result.url).toContain("supabase.co")
    expect(result.url).toContain("blog-images")
  })

  it("rejects unsupported file types", async () => {
    const file = new File(["fake"], "test.pdf", { type: "application/pdf" })
    await expect(uploadImage(file)).rejects.toThrow("不支持的文件格式")
  })

  it("rejects files over 10MB", async () => {
    const largeBuffer = new ArrayBuffer(11 * 1024 * 1024)
    const file = new File([largeBuffer], "large.jpg", { type: "image/jpeg" })
    await expect(uploadImage(file)).rejects.toThrow("不能超过 10MB")
  })
})
```

- [ ] **Step 3: 运行测试确认通过**

```bash
cd /Users/lychee/Workspace/new-blog
npx vitest run tests/composables/useImageUpload.test.ts
```

期望输出：3 passed

- [ ] **Step 4: 提交**

```bash
cd /Users/lychee/Workspace/new-blog
git add src/composables/useImageUpload.ts tests/composables/useImageUpload.test.ts
git commit -m "feat: 新增 useImageUpload composable

- 客户端图片压缩（canvas 缩放 + WebP 输出）
- 文件类型/大小校验
- Supabase Storage 上传 + 重试逻辑
- 返回公开 URL"
```

---

### Task 3: 创建 MilkdownEditor 组件

**Files:**
- Create: `src/components/MilkdownEditor.vue`

- [ ] **Step 1: 编写组件代码**

```vue
<template>
  <div
    ref="containerRef"
    class="milkdown-editor-wrapper"
    :class="{ 'is-empty': isEmpty }"
  >
    <div v-if="loading" class="editor-loading">
      <span>加载编辑器...</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, markRaw } from "vue"
import { Editor, rootCtx, defaultValueCtx } from "@milkdown/kit/core"
import { nord } from "@milkdown/theme-nord"
import { commonmark } from "@milkdown/kit/preset/commonmark"
import { gfm } from "@milkdown/kit/preset/gfm"
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener"
import { upload, uploadConfig } from "@milkdown/kit/plugin/upload"
import { uploadImage } from "@/composables/useImageUpload"

const props = defineProps<{
  modelValue: string
  placeholder?: string
}>()

const emit = defineEmits<{
  "update:modelValue": [value: string]
  imageUploading: [uploading: boolean]
  imageError: [message: string]
}>()

const containerRef = ref<HTMLDivElement | null>(null)
const loading = ref(true)
const isEmpty = ref(true)
let editorInstance: Editor | null = null

onMounted(async () => {
  if (!containerRef.value) return

  try {
    const editor = await Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, containerRef.value!)
        ctx.set(defaultValueCtx, props.modelValue)

        ctx.set(uploadConfig, {
          uploader: async (files, schema) => {
            const file = files[0]
            if (!file) throw new Error("未选择文件")

            emit("imageUploading", true)
            try {
              const { url } = await uploadImage(file as File)
              const node = schema.nodes.image.createAndFill(
                { src: url, alt: file.name }
              )
              if (!node) throw new Error("创建图片节点失败")
              return node
            } catch (err: any) {
              emit("imageError", err.message || "图片上传失败")
              throw err
            } finally {
              emit("imageUploading", false)
            }
          },
        })

        ctx.get(listenerCtx).onMarkdownUpdated((_, markdown) => {
          isEmpty.value = markdown.trim().length === 0
          emit("update:modelValue", markdown)
        })
      })
      .config(nord)
      .use(commonmark)
      .use(gfm)
      .use(listener)
      .use(upload)
      .create()

    editorInstance = markRaw(editor)
    isEmpty.value = !props.modelValue?.trim()
  } catch (err) {
    console.error("Milkdown editor creation failed:", err)
  } finally {
    loading.value = false
  }
})

/**
 * 当父组件通过 v-model 修改 modelValue 时更新编辑器内容
 * 仅在编辑器已初始化且新值不同时触发
 */
watch(
  () => props.modelValue,
  (newVal) => {
    if (!editorInstance || loading.value) return

    // 通过 editor action 更新内容
    // 注意：这个分支在正常编辑流程中不会触发（onMarkdownUpdated 已经更新了父组件）
    // 主要用于初始化后外部替换内容的场景
    const current = editorInstance.ctx?.get(defaultValueCtx)
    if (current !== newVal) {
      // 使用 Milkdown 的 editor action 机制更新文档
      editorInstance.action((ctx) => {
        const defaultValue = ctx.get(defaultValueCtx)
        if (defaultValue !== newVal) {
          ctx.set(defaultValueCtx, newVal ?? "")
        }
      })
    }
  }
)

onUnmounted(() => {
  editorInstance?.destroy()
})
</script>

<style scoped>
.milkdown-editor-wrapper {
  min-height: 400px;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 16px;
  background: var(--bg-base);
  transition: border-color 0.2s;
}

.milkdown-editor-wrapper:focus-within {
  border-color: var(--accent-primary);
}

.editor-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 400px;
  color: var(--text-secondary);
  font-size: 14px;
}

/* Milkdown 内部样式覆盖 */
.milkdown-editor-wrapper :deep(.milkdown) {
  font-family: var(--font-serif);
  line-height: 1.8;
  font-size: 15px;
}

.milkdown-editor-wrapper :deep(.editor) {
  outline: none;
  min-height: 360px;
}

.milkdown-editor-wrapper :deep(.editor p) {
  margin: 0.5em 0;
}
</style>
```

- [ ] **Step 2: 提交**

```bash
cd /Users/lychee/Workspace/new-blog
git add src/components/MilkdownEditor.vue
git commit -m "feat: 新增 MilkdownEditor Markdown 编辑器组件

- 封装 Milkdown 7 编辑器，支持 v-model
- 集成图片上传插件，对接 Supabase Storage
- 适配博客现有设计系统的样式"
```

---

### Task 4: 修改 AdminPostEditor.vue

**Files:**
- Modify: `src/components/AdminPostEditor.vue`

- [ ] **Step 1: 替换 textarea 为 MilkdownEditor**

在 template 中找到：

```html
<textarea v-model="form.content" required rows="16" class="..." />
```

替换为：

```html
<MilkdownEditor v-model="form.content" />
```

在 `<script setup>` 中添加 import：

```typescript
import MilkdownEditor from "./MilkdownEditor.vue"
```

修改字段校验：移除 textarea 对应的 `required`（编辑器内部不会因为空内容阻止提交）。

完整 diff：

```diff
--- a/src/components/AdminPostEditor.vue
+++ b/src/components/AdminPostEditor.vue
@@ -1,4 +1,5 @@
 <template>
   <div class="card">
+    import MilkdownEditor from "./MilkdownEditor.vue"
     <h3 class="text-lg font-bold mb-4" style="font-family: var(--font-heading); color: var(--text-primary)">
       {{ isEditing ? "编辑文章" : "新建文章" }}
     </h3>
@@ -33,8 +34,8 @@
         <label class="block text-xs mb-1" style="color: var(--text-secondary)">正文（Markdown）</label>
-        <textarea
-          v-model="form.content"
-          required
-          rows="16"
-          class="w-full px-3 py-2 rounded-lg text-sm"
-          style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary); resize: vertical; font-family: monospace"
-        />
+        <MilkdownEditor v-model="form.content" />
       </div>
```

script 部分新增：

```diff
 <script setup lang="ts">
 import { ref, computed, watch } from "vue"
 import { useAdmin } from "@/composables/useAdmin"
+import MilkdownEditor from "./MilkdownEditor.vue"
```

- [ ] **Step 2: 验证编译无报错**

```bash
cd /Users/lychee/Workspace/new-blog
npx vue-tsc --noEmit 2>&1 | head -20
```

期望输出无错误。

- [ ] **Step 3: 验证构建成功**

```bash
cd /Users/lychee/Workspace/new-blog
npx vite build 2>&1 | tail -10
```

期望输出包含 `✓ built in Xs`，无 error。

- [ ] **Step 4: 提交**

```bash
cd /Users/lychee/Workspace/new-blog
git add src/components/AdminPostEditor.vue src/components/MilkdownEditor.vue
git commit -m "feat: 文章编辑器支持 Markdown 编辑和图片上传

- 替换纯 textarea 为 Milkdown 编辑器
- 支持工具栏插入图片、拖拽/粘贴图片
- 图片上传到 Supabase Storage，自动压缩
- 与现有文章数据格式完全兼容"
```

---

### Task 5: 验收测试

- [ ] **Step 1: 启动 dev server**

```bash
cd /Users/lychee/Workspace/new-blog
npx vite --port 3001
```

- [ ] **Step 2: 手动验收用例**

| # | 用例 | 期望结果 |
|---|------|---------|
| 1 | 打开管理后台，编辑现有文章 | 编辑器显示已有 Markdown 内容，格式正确 |
| 2 | 点击编辑器工具栏图片按钮，选择一张 JPG | 图片上传后显示在编辑器中，保存后前台正确渲染 |
| 3 | 从文件管理器拖拽一张 PNG 到编辑器 | 同上 |
| 4 | 选择一张 5MB 以上的大图 | 文件被自动压缩，上传成功 |
| 5 | 选择一个 .pdf 文件 | 被拒绝并提示格式不支持 |
| 6 | 在编辑器中写入 Markdown 后保存 | 内容正确存入 Supabase，前台显示正常 |
| 7 | 新建文章，写入内容并保存 | 正常创建，内容完整包括图片 |

- [ ] **Step 3: 运行全部已有测试，确认无回归**

```bash
cd /Users/lychee/Workspace/new-blog
npx vitest run 2>&1 | tail -20
```

期望全部通过。

## 回滚方案

如需回退到 textarea 版本：

```bash
cd /Users/lychee/Workspace/new-blog
git revert HEAD~2..HEAD  # 回退最后两个 commit
# 或者针对单个文件：
git checkout HEAD~3 -- src/components/AdminPostEditor.vue
# 然后 npm uninstall 移除 milkdown 包
```
