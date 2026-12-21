import { adminRequest, requestJson } from "./client"

export interface ApiPost {
  id: string
  slug: string
  title: string
  summary: string | null
  content?: string
  category: string
  tags: string[]
  cover_image: string | null
  read_time: number | null
  published: boolean
  featured: boolean
  created_at: string
  updated_at: string
  origin?: string
}

export interface PostInput {
  title?: string
  slug?: string
  content?: string
  summary?: string | null
  category?: string | null
  tags?: string[]
  cover_image?: string | null
  read_time?: number | null
  published?: boolean
  featured?: boolean
}

export interface TaxonomyItem {
  id: string
  name: string
  post_count?: number
}

export type TaxonomyKind = "categories" | "tags"

export interface ContentPage {
  total: number
  posts: ApiPost[]
  limit: number
  offset: number
}

export async function fetchPublicPosts(limit = 100): Promise<ContentPage> {
  return requestJson<ContentPage>(`/api/posts?limit=${limit}`)
}

export async function fetchPublicFeatured(): Promise<ApiPost | null> {
  const data = await requestJson<{ total: number; posts: ApiPost[] }>(
    "/api/posts?featured=true&limit=1",
  )
  return data.posts[0] ?? null
}

export async function fetchPublicPost(slug: string): Promise<ApiPost> {
  const data = await requestJson<{ post: ApiPost }>(
    `/api/posts?slug=${encodeURIComponent(slug)}`,
  )
  return data.post
}

export async function fetchAdminPosts(publishedOnly = false): Promise<ContentPage> {
  const query = publishedOnly ? "&published=true" : ""
  return adminRequest<ContentPage>(`/api/admin/posts?limit=100${query}`)
}

export async function fetchAdminPost(id: string): Promise<ApiPost> {
  const data = await adminRequest<{ post: ApiPost }>(
    `/api/admin/posts?id=${encodeURIComponent(id)}`,
  )
  return data.post
}

export async function createAdminPost(input: PostInput): Promise<ApiPost> {
  const data = await adminRequest<{ post: ApiPost }>("/api/admin/posts", "POST", input)
  return data.post
}

export async function updateAdminPost(id: string, input: PostInput): Promise<ApiPost> {
  const data = await adminRequest<{ post: ApiPost }>(
    `/api/admin/posts?id=${encodeURIComponent(id)}`,
    "PATCH",
    input,
  )
  return data.post
}

export async function deleteAdminPost(id: string): Promise<void> {
  await adminRequest<{ deleted: string }>(
    `/api/admin/posts?id=${encodeURIComponent(id)}`,
    "DELETE",
  )
}

export async function fetchAdminTaxonomy(kind: TaxonomyKind): Promise<TaxonomyItem[]> {
  const data = await adminRequest<Record<TaxonomyKind, TaxonomyItem[]>>(
    `/api/admin/${kind}`,
  )
  return data[kind]
}

function singularKey(kind: TaxonomyKind): "category" | "tag" {
  return kind === "tags" ? "tag" : "category"
}

export async function createAdminTaxonomy(
  kind: TaxonomyKind,
  name: string,
): Promise<TaxonomyItem> {
  const data = await adminRequest<Record<"category" | "tag", TaxonomyItem>>(
    `/api/admin/${kind}`,
    "POST",
    { name },
  )
  return data[singularKey(kind)]
}

export async function updateAdminTaxonomy(
  kind: TaxonomyKind,
  id: string,
  name: string,
): Promise<TaxonomyItem> {
  const data = await adminRequest<Record<"category" | "tag", TaxonomyItem>>(
    `/api/admin/${kind}?id=${encodeURIComponent(id)}`,
    "PATCH",
    { name },
  )
  return data[singularKey(kind)]
}

export async function deleteAdminTaxonomy(kind: TaxonomyKind, id: string): Promise<void> {
  await adminRequest<{ deleted: string }>(
    `/api/admin/${kind}?id=${encodeURIComponent(id)}`,
    "DELETE",
  )
}
