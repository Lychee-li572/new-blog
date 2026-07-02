<template>
  <div class="milkdown-editor-wrapper" :class="{ 'is-empty': isEmpty }">
    <div v-if="loading" class="editor-loading">
      <span>加载编辑器...</span>
    </div>
    <Milkdown v-show="!loading" />
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from "vue"
import { Milkdown, useEditor } from "@milkdown/vue"
import { Editor, rootCtx, defaultValueCtx } from "@milkdown/kit/core"
import { nord } from "@milkdown/theme-nord"
import { commonmark } from "@milkdown/kit/preset/commonmark"
import { gfm } from "@milkdown/kit/preset/gfm"
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener"
import { upload, uploadConfig } from "@milkdown/kit/plugin/upload"
import { Decoration } from "@milkdown/prose/view"
import { uploadImage } from "@/composables/useImageUpload"

const props = defineProps<{
  modelValue: string
}>()

const emit = defineEmits<{
  "update:modelValue": [value: string]
  imageUploading: [uploading: boolean]
  imageError: [message: string]
}>()

const isEmpty = ref(true)

// Step 1: Create the editor (config callback only sets root/defaultValue - these are
// static slices that don't need plugin context injection)
const { loading, get: getEditor } = useEditor((root: HTMLDivElement) => {
  return Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, props.modelValue)
    })
    .config(nord)
    .use(commonmark)
    .use(gfm)
    .use(listener)
    .use(upload)
})

// Step 2: After the editor is fully created, configure plugin contexts
// (uploadConfig and listenerCtx are $ctx that get registered by user plugins,
// they are NOT available during config callbacks)
watch(loading, (isLoading) => {
  if (isLoading) return

  const editor = getEditor()
  if (!editor) return

  editor.action((ctx) => {
    ctx.set(uploadConfig.key, {
      uploader: async (files, schema) => {
        const file = files[0]
        if (!file) throw new Error("未选择文件")

        emit("imageUploading", true)
        try {
          const { url } = await uploadImage(file as File)
          const node = schema.nodes.image.createAndFill({
            src: url,
            alt: file.name || "image",
          })
          if (!node) throw new Error("创建图片节点失败")
          return node
        } catch (err: any) {
          emit("imageError", err.message || "图片上传失败")
          throw err
        } finally {
          emit("imageUploading", false)
        }
      },
      enableHtmlFileUploader: false,
      uploadWidgetFactory: (pos, spec) => {
        const widgetDOM = document.createElement("span")
        widgetDOM.textContent = "上传中..."
        widgetDOM.style.cssText =
          "font-size: 14px; color: var(--text-secondary); padding: 4px 0;"
        return Decoration.widget(pos, widgetDOM, spec)
      },
    })

    ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => {
      isEmpty.value = markdown.trim().length === 0
      emit("update:modelValue", markdown)
    })
  })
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
.milkdown-editor-wrapper :deep(.milkdown) {
  font-family: var(--font-serif);
  line-height: 1.8;
  font-size: 15px;
  color: var(--text-body);
}
.milkdown-editor-wrapper :deep(.editor) {
  outline: none;
  min-height: 360px;
}
.milkdown-editor-wrapper :deep(.editor p) {
  margin: 0.5em 0;
}
.milkdown-editor-wrapper :deep(.editor h1),
.milkdown-editor-wrapper :deep(.editor h2),
.milkdown-editor-wrapper :deep(.editor h3) {
  font-family: var(--font-heading);
  color: var(--text-primary);
}
.milkdown-editor-wrapper :deep(.editor img) {
  max-width: 100%;
  border-radius: 6px;
}
.milkdown-editor-wrapper :deep(.editor blockquote) {
  border-left: 3px solid var(--accent-secondary);
  padding-left: 16px;
  margin: 1em 0;
  color: var(--text-secondary);
}
.milkdown-editor-wrapper :deep(.editor code) {
  background: var(--accent-lighter);
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 0.9em;
}
.milkdown-editor-wrapper :deep(.editor pre) {
  background: var(--bg-surface);
  padding: 16px;
  border-radius: 8px;
  overflow-x: auto;
}
.milkdown-editor-wrapper :deep(.editor pre code) {
  background: none;
  padding: 0;
}
</style>
