import { ref, computed } from "vue"
import { adminRequest, ApiError, apiErrorMessage } from "@/api/client"
import {
  createAdminPost,
  createAdminTaxonomy,
  deleteAdminPost,
  deleteAdminTaxonomy,
  fetchAdminPost,
  fetchAdminPosts,
  fetchAdminTaxonomy,
  updateAdminPost,
  updateAdminTaxonomy,
  type PostInput,
  type TaxonomyItem,
  type TaxonomyKind,
} from "@/api/content"

export interface AdminLoginResult {
  ok: boolean
  message?: string
}

export interface AdminUser {
  id: string
  email: string
}

const isAuthenticated = ref(false)
const currentUser = ref<AdminUser | null>(null)
const authNotice = ref("")

const POST_FIELDS: (keyof PostInput)[] = [
  "title",
  "slug",
  "content",
  "summary",
  "category",
  "tags",
  "cover_image",
  "read_time",
  "published",
  "featured",
]

function pickPostFields(input: Record<string, any>): PostInput {
  const result: Record<string, any> = {}
  for (const key of POST_FIELDS) {
    if (input[key] !== undefined) result[key] = input[key]
  }
  return result as PostInput
}

function normalizePost(post: any) {
  return {
    ...post,
    summary: post?.summary ?? "",
    category: post?.category ?? "",
    tags: post?.tags ?? [],
  }
}

async function apiAdminCall<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      isAuthenticated.value = false
      currentUser.value = null
    }
    throw error
  }
}

export function useAdmin() {
  async function login(email: string, password: string): Promise<AdminLoginResult> {
    try {
      const result = await adminRequest<{ user: AdminUser }>("/api/auth/login", "POST", {
        email,
        password,
      })
      currentUser.value = result.user
      isAuthenticated.value = true
      return { ok: true }
    } catch (error) {
      return { ok: false, message: apiErrorMessage(error) }
    }
  }

  async function logout() {
    try {
      await adminRequest<void>("/api/auth/logout", "POST", {})
    } catch {
      // 退出时本地状态始终清除
    }
    currentUser.value = null
    isAuthenticated.value = false
    authNotice.value = ""
  }

  async function restoreSession() {
    authNotice.value = ""
    try {
      const result = await adminRequest<{ user: AdminUser }>("/api/auth/session")
      currentUser.value = result.user
      isAuthenticated.value = true
    } catch (error) {
      currentUser.value = null
      isAuthenticated.value = false
      if (!(error instanceof ApiError && error.status === 401)) {
        authNotice.value = apiErrorMessage(error)
      }
    }
  }

  // 列表查询（不含 content，轻量）
  async function fetchPosts(publishedOnly = false) {
    return apiAdminCall(async () => {
      const page = await fetchAdminPosts(publishedOnly)
      return page.posts.map(normalizePost)
    })
  }

  // 单篇详情（含 content，用于编辑回显）
  async function fetchPost(id: string) {
    return apiAdminCall(async () => normalizePost(await fetchAdminPost(id)))
  }

  async function createPost(post: any) {
    return apiAdminCall(async () => normalizePost(await createAdminPost(pickPostFields(post))))
  }

  async function updatePost(id: string, updates: any) {
    return apiAdminCall(async () =>
      normalizePost(await updateAdminPost(id, pickPostFields(updates))),
    )
  }

  async function deletePost(id: string) {
    return apiAdminCall(async () => {
      await deleteAdminPost(id)
    })
  }

  // 设置或取消推荐文章
  async function setFeatured(postId: string, featured = true) {
    return apiAdminCall(async () =>
      normalizePost(await updateAdminPost(postId, { featured })),
    )
  }

  async function fetchTaxonomy(kind: TaxonomyKind): Promise<TaxonomyItem[]> {
    return apiAdminCall(() => fetchAdminTaxonomy(kind))
  }

  async function createTaxonomy(kind: TaxonomyKind, name: string): Promise<TaxonomyItem> {
    return apiAdminCall(() => createAdminTaxonomy(kind, name))
  }

  async function updateTaxonomy(
    kind: TaxonomyKind,
    id: string,
    name: string,
  ): Promise<TaxonomyItem> {
    return apiAdminCall(() => updateAdminTaxonomy(kind, id, name))
  }

  async function deleteTaxonomy(kind: TaxonomyKind, id: string): Promise<void> {
    return apiAdminCall(() => deleteAdminTaxonomy(kind, id))
  }

  return {
    isAuthenticated: computed(() => isAuthenticated.value),
    authNotice,
    login,
    logout,
    restoreSession,
    fetchPosts,
    fetchPost,
    createPost,
    updatePost,
    deletePost,
    setFeatured,
    fetchCategories: () => fetchTaxonomy("categories"),
    fetchTags: () => fetchTaxonomy("tags"),
    createCategory: (name: string) => createTaxonomy("categories", name),
    updateCategory: (id: string, name: string) => updateTaxonomy("categories", id, name),
    deleteCategory: (id: string) => deleteTaxonomy("categories", id),
    createTag: (name: string) => createTaxonomy("tags", name),
    updateTag: (id: string, name: string) => updateTaxonomy("tags", id, name),
    deleteTag: (id: string) => deleteTaxonomy("tags", id),
  }
}
