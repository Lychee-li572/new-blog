<template>
  <div class="max-w-[1100px] mx-auto px-6 py-12">
    <AdminLogin v-if="!isAuthenticated" :notice="authNotice" />
    <div v-else>
      <div class="flex items-center justify-between mb-6">
        <div class="flex items-center gap-3">
          <h1 class="text-2xl font-bold" style="font-family: var(--font-heading); color: var(--text-primary)">管理后台</h1>
          <span
            v-if="apiMode"
            class="text-xs px-2 py-1 rounded-full"
            style="background: var(--accent-lighter); color: var(--accent-primary); font-family: var(--font-sans)"
          >
            独立预览 · PostgreSQL
          </span>
        </div>
        <button @click="handleLogout" class="px-4 py-2 rounded-lg text-sm cursor-pointer" style="background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-secondary)">退出登录</button>
      </div>

      <div v-if="apiMode && !editing" class="flex gap-2 mb-6">
        <button
          @click="switchTab('posts')"
          class="px-4 py-2 rounded-lg text-sm cursor-pointer border-none"
          :style="tabStyle('posts')"
        >
          文章管理
        </button>
        <button
          @click="switchTab('taxonomy')"
          class="px-4 py-2 rounded-lg text-sm cursor-pointer border-none"
          :style="tabStyle('taxonomy')"
        >
          分类与标签
        </button>
      </div>

      <p
        v-if="actionError"
        role="alert"
        class="text-sm px-4 py-3 rounded-lg mb-6"
        style="background: #fef2f2; color: #b91c1c"
      >
        {{ actionError }}
      </p>

      <AdminPostEditor
        v-if="editing"
        :key="editing.id || 'new'"
        :post="editing"
        @saved="onSaved"
        @cancel="editing = null"
      />
      <AdminTaxonomy v-else-if="apiMode && activeTab === 'taxonomy'" />
      <AdminPostList v-else :posts="posts" :loading="loading" @create="startCreate" @edit="handleEdit" @delete="handleDelete" @feature="handleFeature" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from "vue"
import { isApiMode } from "@/api/config"
import { ApiError, apiErrorMessage } from "@/api/client"
import { useAdmin } from "@/composables/useAdmin"
import AdminLogin from "@/views/AdminLogin.vue"
import AdminPostList from "@/components/AdminPostList.vue"
import AdminPostEditor from "@/components/AdminPostEditor.vue"
import AdminTaxonomy from "@/components/AdminTaxonomy.vue"

const apiMode = isApiMode()
const { isAuthenticated, authNotice, logout, restoreSession, fetchPosts, fetchPost, deletePost, setFeatured } = useAdmin()

const posts = ref<any[]>([])
const loading = ref(false)
const editing = ref<any>(null)
const activeTab = ref<"posts" | "taxonomy">("posts")
const actionError = ref("")
const emptyPost = { id: "", slug: "", title: "", summary: "", content: "", category: "", tags: [], published: false, featured: false }

let loadPromise: Promise<void> | null = null

onMounted(async () => {
  await restoreSession()
  if (isAuthenticated.value) {
    await loadPosts()
  }
})

watch(isAuthenticated, (authenticated) => {
  if (authenticated) {
    loadPosts()
  } else {
    posts.value = []
    editing.value = null
    activeTab.value = "posts"
    actionError.value = ""
  }
})

function describeError(e: unknown) {
  return e instanceof ApiError ? apiErrorMessage(e) : ((e as any)?.message || "操作失败，请稍后重试")
}

function tabStyle(tab: "posts" | "taxonomy") {
  return activeTab.value === tab
    ? { background: "var(--accent-primary)", color: "#fff" }
    : { background: "var(--bg-surface)", border: "1px solid var(--border)", color: "var(--text-secondary)" }
}

function switchTab(tab: "posts" | "taxonomy") {
  actionError.value = ""
  editing.value = null
  activeTab.value = tab
  if (tab === "posts") loadPosts()
}

function startCreate() {
  actionError.value = ""
  editing.value = emptyPost
}

async function loadPosts() {
  if (loadPromise) return loadPromise
  loading.value = true
  actionError.value = ""
  loadPromise = (async () => {
    try { posts.value = await fetchPosts() } catch (e) { actionError.value = describeError(e) }
    finally {
      loading.value = false
      loadPromise = null
    }
  })()
  return loadPromise
}

async function handleEdit(post: any) {
  actionError.value = ""
  try {
    editing.value = await fetchPost(post.id)
  } catch (e) {
    actionError.value = describeError(e)
  }
}

async function onSaved() {
  editing.value = null
  await loadPosts()
}

async function handleDelete(post: any) {
  if (!confirm(`确定删除「${post.title}」？`)) return
  actionError.value = ""
  try {
    await deletePost(post.id)
    await loadPosts()
  } catch (e) {
    actionError.value = describeError(e)
  }
}

async function handleFeature(post: any) {
  actionError.value = ""
  try {
    await setFeatured(post.id, !post.featured)
    await loadPosts()
  } catch (e) {
    actionError.value = describeError(e)
  }
}

async function handleLogout() {
  await logout()
  posts.value = []
  editing.value = null
  activeTab.value = "posts"
  actionError.value = ""
}
</script>
