import { ref } from "vue"
import { ApiError, apiErrorMessage } from "@/api/client"
import { fetchPublicFeatured, fetchPublicPost, fetchPublicPosts, type ApiPost } from "@/api/content"
import { renderMarkdown } from "@/utils/markdown"

export interface Post {
  id?: string
  slug: string
  title: string
  date: string
  updated_at?: string
  summary: string
  category?: string
  tags: string[]
  readTime?: number
  published: boolean
  featured?: boolean
  html: string
  raw: string
  source: "api"
}

const posts = ref<Post[]>([])
const featuredPost = ref<Post | null>(null)
const loading = ref(false)
const loaded = ref(false)
const error = ref("")

function mapApiPost(row: ApiPost, detail = false): Post {
  const raw = row.content ?? ""
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    date: row.created_at ? row.created_at.slice(0, 10) : "",
    updated_at: row.updated_at ? row.updated_at.slice(0, 10) : undefined,
    summary: row.summary ?? (detail ? raw.slice(0, 120) : ""),
    category: row.category,
    tags: row.tags ?? [],
    readTime: row.read_time ?? undefined,
    published: row.published,
    featured: row.featured,
    html: detail ? renderMarkdown(raw) : "",
    raw: detail ? raw : "",
    source: "api",
  }
}

async function loadApiPosts() {
  loading.value = true
  error.value = ""
  try {
    const [list, featured] = await Promise.all([fetchPublicPosts(), fetchPublicFeatured()])
    posts.value = list.posts.map((row) => mapApiPost(row))
    featuredPost.value = featured ? mapApiPost(featured) : null
    loaded.value = true
  } catch (err) {
    posts.value = []
    featuredPost.value = null
    error.value = apiErrorMessage(err)
  } finally {
    loading.value = false
  }
}

async function loadApiPost(slug: string): Promise<Post | null> {
  try {
    const row = await fetchPublicPost(slug)
    const post = mapApiPost(row, true)
    const index = posts.value.findIndex((item) => item.slug === slug)
    if (index >= 0) posts.value[index] = post
    else posts.value = [...posts.value, post]
    if (featuredPost.value?.slug === slug) featuredPost.value = post
    return post
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export function usePosts() {
  return {
    posts,
    featuredPost,
    loading,
    loaded,
    error,
    loadPosts: loadApiPosts,
    loadPost: loadApiPost,
  }
}
