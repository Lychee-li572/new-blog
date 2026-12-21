<template>
  <div class="grid gap-6 md:grid-cols-2">
    <p
      v-if="error"
      role="alert"
      data-testid="taxonomy-error"
      class="md:col-span-2 text-sm px-4 py-3 rounded-lg"
      style="background: #fef2f2; color: #b91c1c"
    >
      {{ error }}
    </p>

    <section class="card">
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-lg font-bold" style="font-family: var(--font-heading); color: var(--text-primary)">
          分类
        </h2>
        <span class="text-xs" style="color: var(--text-secondary)">{{ categories.length }} 个</span>
      </div>
      <form data-testid="category-add" @submit.prevent="add('categories')" class="flex gap-2 mb-4">
        <input
          v-model="newCategory"
          data-testid="category-input"
          maxlength="100"
          placeholder="新分类名称"
          class="flex-1 px-3 py-2 rounded-lg text-sm"
          style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary)"
        />
        <button
          type="submit"
          :disabled="busy"
          class="px-4 py-2 rounded-lg text-sm font-medium border-none cursor-pointer"
          style="background: var(--accent-primary); color: #fff"
        >
          添加分类
        </button>
      </form>
      <div data-testid="taxonomy-categories" class="space-y-2">
        <p v-if="loading" class="text-sm py-4" style="color: var(--text-secondary)">加载中...</p>
        <p v-else-if="!categories.length" class="text-sm py-4" style="color: var(--text-secondary)">暂无分类</p>
        <div
          v-for="item in categories"
          :key="item.id"
          class="flex items-center justify-between gap-2 py-2"
          style="border-top: 1px solid var(--border)"
        >
          <form
            v-if="editing?.kind === 'categories' && editing.id === item.id"
            data-testid="taxonomy-save"
            @submit.prevent="saveEdit"
            class="flex flex-1 items-center gap-2"
          >
            <input
              v-model="editing.name"
              data-testid="taxonomy-edit-input"
              maxlength="100"
              class="flex-1 min-w-0 px-2 py-1 rounded-lg text-sm"
              style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary)"
            />
            <button type="submit" class="text-xs px-2 py-1 rounded border-none cursor-pointer" style="background: var(--accent-primary); color: #fff">保存</button>
            <button type="button" @click="editing = null" class="text-xs px-2 py-1 rounded cursor-pointer" style="background: var(--bg-base); color: var(--text-secondary); border: 1px solid var(--border)">取消</button>
          </form>
          <template v-else>
            <span class="text-sm truncate" style="color: var(--text-primary)">{{ item.name }}</span>
            <span class="text-xs shrink-0" style="color: var(--text-secondary)">{{ item.post_count ?? 0 }} 篇文章</span>
            <button data-testid="taxonomy-edit" @click="startEdit('categories', item)" class="text-xs px-2 py-1 rounded border-none cursor-pointer shrink-0" style="background: var(--accent-lighter); color: var(--accent-primary)">重命名</button>
            <button data-testid="taxonomy-delete" @click="remove('categories', item)" class="text-xs px-2 py-1 rounded border-none cursor-pointer shrink-0" style="background: #fef2f2; color: #ef4444">删除</button>
          </template>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-lg font-bold" style="font-family: var(--font-heading); color: var(--text-primary)">
          标签
        </h2>
        <span class="text-xs" style="color: var(--text-secondary)">{{ tags.length }} 个</span>
      </div>
      <form data-testid="tag-add" @submit.prevent="add('tags')" class="flex gap-2 mb-4">
        <input
          v-model="newTag"
          data-testid="tag-input"
          maxlength="100"
          placeholder="新标签名称"
          class="flex-1 px-3 py-2 rounded-lg text-sm"
          style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary)"
        />
        <button
          type="submit"
          :disabled="busy"
          class="px-4 py-2 rounded-lg text-sm font-medium border-none cursor-pointer"
          style="background: var(--accent-primary); color: #fff"
        >
          添加标签
        </button>
      </form>
      <div data-testid="taxonomy-tags" class="space-y-2">
        <p v-if="loading" class="text-sm py-4" style="color: var(--text-secondary)">加载中...</p>
        <p v-else-if="!tags.length" class="text-sm py-4" style="color: var(--text-secondary)">暂无标签</p>
        <div
          v-for="item in tags"
          :key="item.id"
          class="flex items-center justify-between gap-2 py-2"
          style="border-top: 1px solid var(--border)"
        >
          <form
            v-if="editing?.kind === 'tags' && editing.id === item.id"
            data-testid="taxonomy-save"
            @submit.prevent="saveEdit"
            class="flex flex-1 items-center gap-2"
          >
            <input
              v-model="editing.name"
              data-testid="taxonomy-edit-input"
              maxlength="100"
              class="flex-1 min-w-0 px-2 py-1 rounded-lg text-sm"
              style="background: var(--bg-base); border: 1px solid var(--border); color: var(--text-primary)"
            />
            <button type="submit" class="text-xs px-2 py-1 rounded border-none cursor-pointer" style="background: var(--accent-primary); color: #fff">保存</button>
            <button type="button" @click="editing = null" class="text-xs px-2 py-1 rounded cursor-pointer" style="background: var(--bg-base); color: var(--text-secondary); border: 1px solid var(--border)">取消</button>
          </form>
          <template v-else>
            <span class="text-sm truncate" style="color: var(--text-primary)">{{ item.name }}</span>
            <span class="text-xs shrink-0" style="color: var(--text-secondary)">{{ item.post_count ?? 0 }} 篇文章</span>
            <button data-testid="taxonomy-edit" @click="startEdit('tags', item)" class="text-xs px-2 py-1 rounded border-none cursor-pointer shrink-0" style="background: var(--accent-lighter); color: var(--accent-primary)">重命名</button>
            <button data-testid="taxonomy-delete" @click="remove('tags', item)" class="text-xs px-2 py-1 rounded border-none cursor-pointer shrink-0" style="background: #fef2f2; color: #ef4444">删除</button>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue"
import { ApiError, apiErrorMessage } from "@/api/client"
import type { TaxonomyItem, TaxonomyKind } from "@/api/content"
import { useAdmin } from "@/composables/useAdmin"

const {
  fetchCategories,
  fetchTags,
  createCategory,
  updateCategory,
  deleteCategory,
  createTag,
  updateTag,
  deleteTag,
} = useAdmin()

const categories = ref<TaxonomyItem[]>([])
const tags = ref<TaxonomyItem[]>([])
const newCategory = ref("")
const newTag = ref("")
const loading = ref(false)
const busy = ref(false)
const error = ref("")
const editing = ref<{ kind: TaxonomyKind; id: string; name: string } | null>(null)

function describeError(e: unknown) {
  return e instanceof ApiError ? apiErrorMessage(e) : ((e as any)?.message || "操作失败，请稍后重试")
}

async function loadAll() {
  loading.value = true
  error.value = ""
  try {
    const [categoryList, tagList] = await Promise.all([fetchCategories(), fetchTags()])
    categories.value = categoryList
    tags.value = tagList
  } catch (e) {
    error.value = describeError(e)
  } finally {
    loading.value = false
  }
}

onMounted(loadAll)

async function add(kind: TaxonomyKind) {
  const input = kind === "categories" ? newCategory : newTag
  const name = input.value.trim()
  error.value = ""
  if (!name) {
    error.value = "请输入名称"
    return
  }
  busy.value = true
  try {
    if (kind === "categories") await createCategory(name)
    else await createTag(name)
    input.value = ""
    await loadAll()
  } catch (e) {
    error.value = describeError(e)
  } finally {
    busy.value = false
  }
}

function startEdit(kind: TaxonomyKind, item: TaxonomyItem) {
  error.value = ""
  editing.value = { kind, id: item.id, name: item.name }
}

async function saveEdit() {
  if (!editing.value) return
  const name = editing.value.name.trim()
  error.value = ""
  if (!name) {
    error.value = "请输入名称"
    return
  }
  busy.value = true
  try {
    if (editing.value.kind === "categories") await updateCategory(editing.value.id, name)
    else await updateTag(editing.value.id, name)
    editing.value = null
    await loadAll()
  } catch (e) {
    error.value = describeError(e)
  } finally {
    busy.value = false
  }
}

async function remove(kind: TaxonomyKind, item: TaxonomyItem) {
  if (!confirm(`确定删除${kind === "categories" ? "分类" : "标签"}「${item.name}」？`)) return
  error.value = ""
  busy.value = true
  try {
    if (kind === "categories") await deleteCategory(item.id)
    else await deleteTag(item.id)
    if (editing.value?.kind === kind && editing.value.id === item.id) editing.value = null
    await loadAll()
  } catch (e) {
    error.value = describeError(e)
  } finally {
    busy.value = false
  }
}
</script>
