import { ref, computed } from "vue"
import { isApiMode } from "@/api/config"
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
import { supabase } from "@/utils/supabase"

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
    if (isApiMode()) {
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

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error || !data.session) {
      return { ok: false, message: "登录失败，请检查邮箱和密码" }
    }
    isAuthenticated.value = true
    return { ok: true }
  }

  async function logout() {
    if (isApiMode()) {
      try {
        await adminRequest<void>("/api/auth/logout", "POST", {})
      } catch {
        // 退出时本地状态始终清除
      }
      currentUser.value = null
      isAuthenticated.value = false
      authNotice.value = ""
      return
    }
    await supabase.auth.signOut()
    isAuthenticated.value = false
  }

  async function restoreSession() {
    authNotice.value = ""
    if (isApiMode()) {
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
      return
    }
    const { data } = await supabase.auth.getSession()
    if (data.session) isAuthenticated.value = true
  }

  // 列表查询（不含 content，轻量）
  async function fetchPosts(publishedOnly = false) {
    if (isApiMode()) {
      return apiAdminCall(async () => {
        const page = await fetchAdminPosts(publishedOnly)
        return page.posts.map(normalizePost)
      })
    }

    let query = supabase.from("posts").select("id, slug, title, summary, category, tags, read_time, published, created_at, updated_at").order("created_at", { ascending: false })
    if (publishedOnly) query = query.eq("published", true)
    const { data, error } = await query
    if (error) throw error

    // 单独查询 featured 状态，避免列不存在时整个查询失败
    let featuredIds: Set<string> = new Set()
    try {
      const { data: featuredData } = await supabase.from("posts").select("id").eq("featured", true)
      if (featuredData) featuredIds = new Set(featuredData.map((r: any) => r.id))
    } catch {
      // featured 列可能尚未添加，忽略错误
    }

    return (data ?? []).map((post: any) => ({
      ...post,
      featured: featuredIds.has(post.id),
    }))
  }

  // 单篇详情（含 content，用于编辑回显）
  async function fetchPost(id: string) {
    if (isApiMode()) {
      return apiAdminCall(async () => normalizePost(await fetchAdminPost(id)))
    }
    const { data, error } = await supabase.from("posts").select("*").eq("id", id).single()
    if (error) throw error
    return data
  }

  async function createPost(post: any) {
    if (isApiMode()) {
      return apiAdminCall(async () => normalizePost(await createAdminPost(pickPostFields(post))))
    }
    const { data, error } = await supabase.from("posts").insert(pickPostFields(post)).select().single()
    if (error) throw error
    return data
  }

  async function updatePost(id: string, updates: any) {
    if (isApiMode()) {
      return apiAdminCall(async () =>
        normalizePost(await updateAdminPost(id, pickPostFields(updates))),
      )
    }
    const { data, error } = await supabase.from("posts").update(updates).eq("id", id).select().single()
    if (error) throw error
    return data
  }

  async function deletePost(id: string) {
    if (isApiMode()) {
      return apiAdminCall(async () => {
        await deleteAdminPost(id)
      })
    }
    const { error } = await supabase.from("posts").delete().eq("id", id)
    if (error) throw error
  }

  // 设置或取消推荐文章
  async function setFeatured(postId: string, featured = true) {
    if (isApiMode()) {
      return apiAdminCall(async () =>
        normalizePost(await updateAdminPost(postId, { featured })),
      )
    }
    if (!featured) {
      const { error } = await supabase.from("posts").update({ featured: false }).eq("id", postId)
      if (error) throw error
      return
    }
    // 先取消所有文章的推荐
    await supabase.from("posts").update({ featured: false }).eq("featured", true)
    // 再设置当前文章为推荐
    const { error } = await supabase.from("posts").update({ featured: true }).eq("id", postId)
    if (error) throw error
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
