<template>
  <div class="card">
    <h3 class="text-lg font-bold mb-4" style="font-family: var(--font-heading); color: var(--text-primary)">
      {{ isEditing ? "编辑文章" : "新建文章" }}
    </h3>
    <form @submit.prevent="handleSave" class="space-y-4">
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-xs mb-1" style="color: var(--text-secondary)">标题</label>
          <input v-model="form.title" required data-testid="post-title" class="w-full px-3 py-2 rounded-lg text-sm" style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary)" />
        </div>
        <div>
          <label class="block text-xs mb-1" style="color: var(--text-secondary)">Slug</label>
          <input v-model="form.slug" required data-testid="post-slug" class="w-full px-3 py-2 rounded-lg text-sm" style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary)" />
        </div>
      </div>
      <div>
        <label class="block text-xs mb-1" style="color: var(--text-secondary)">摘要</label>
        <input v-model="form.summary" data-testid="post-summary" class="w-full px-3 py-2 rounded-lg text-sm" style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary)" />
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-xs mb-1" style="color: var(--text-secondary)">分类</label>
          <input v-model="form.category" data-testid="post-category" class="w-full px-3 py-2 rounded-lg text-sm" style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary)" />
        </div>
        <div>
          <label class="block text-xs mb-1" style="color: var(--text-secondary)">标签（逗号分隔）</label>
          <input v-model="tagsInput" data-testid="post-tags" class="w-full px-3 py-2 rounded-lg text-sm" style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary)" />
        </div>
      </div>
      <div>
        <label class="block text-xs mb-1" style="color: var(--text-secondary)">正文（Markdown）</label>
        <MilkdownEditor v-model="form.content" />
      </div>
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-5">
          <label class="flex items-center gap-2 text-sm cursor-pointer" style="color: var(--text-secondary)">
            <input type="checkbox" v-model="form.published" data-testid="post-published" /> 发布
          </label>
          <label
            class="flex items-center gap-2 text-sm"
            :class="form.published ? 'cursor-pointer' : 'opacity-50'"
            :title="form.published ? '设为首页推荐文章' : '发布后才能设为推荐'"
            style="color: var(--text-secondary)"
          >
            <input
              type="checkbox"
              v-model="form.featured"
              :disabled="!form.published"
              data-testid="post-featured"
            /> 推荐
          </label>
        </div>
        <div class="flex gap-2">
          <button type="button" @click="$emit('cancel')" class="px-4 py-2 rounded-lg text-sm cursor-pointer" style="background: var(--bg-base); color: var(--text-secondary); border: 1px solid var(--border)">取消</button>
          <button type="submit" :disabled="saving" data-testid="post-save" class="px-4 py-2 rounded-lg text-sm font-medium border-none cursor-pointer" style="background: var(--accent-primary); color: #fff">
            {{ saving ? "保存中..." : "保存" }}
          </button>
        </div>
      </div>
      <p v-if="saveError" class="text-sm" style="color: #ef4444">{{ saveError }}</p>
    </form>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue"
import { ApiError, apiErrorMessage } from "@/api/client"
import { useAdmin } from "@/composables/useAdmin"
import MilkdownEditor from "./MilkdownEditor.vue"

const props = defineProps<{
  post?: { id: string; slug: string; title: string; summary: string; content: string; category: string; tags: string[]; published: boolean; featured?: boolean }
}>()

const emit = defineEmits<{ saved: []; cancel: [] }>()

const { createPost, updatePost } = useAdmin()

const isEditing = computed(() => !!props.post?.id)
const form = ref({
  slug: props.post?.slug ?? "",
  title: props.post?.title ?? "",
  summary: props.post?.summary ?? "",
  content: props.post?.content ?? "",
  category: props.post?.category ?? "",
  tags: props.post?.tags ?? [],
  published: props.post?.published ?? false,
  featured: props.post?.featured ?? false,
})
const tagsInput = ref(form.value.tags.join(", "))
const saving = ref(false)
const saveError = ref("")

watch(tagsInput, (val) => {
  form.value.tags = val.split(/[,，]/).map((s) => s.trim()).filter(Boolean)
})

watch(() => form.value.published, (published) => {
  if (!published) form.value.featured = false
})

async function handleSave() {
  saving.value = true
  saveError.value = ""
  try {
    if (isEditing.value) {
      await updatePost(props.post!.id, { ...form.value })
    } else {
      await createPost({ ...form.value })
    }
    emit("saved")
  } catch (e: any) {
    saveError.value = e instanceof ApiError ? apiErrorMessage(e) : (e?.message || "保存失败")
  }
  saving.value = false
}
</script>
