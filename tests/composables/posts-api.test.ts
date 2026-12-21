import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

const row = {
  id: "11111111-1111-1111-1111-111111111111",
  slug: "hello",
  title: "你好",
  summary: "摘要",
  category: "随笔",
  tags: ["生活", "测试"],
  cover_image: null,
  read_time: 5,
  published: true,
  featured: true,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-02T00:00:00.000Z",
  origin: "supabase",
}

async function freshUsePosts() {
  vi.resetModules()
  return (await import("@/composables/usePosts")).usePosts()
}

beforeEach(() => {
  vi.stubEnv("VITE_BLOG_DATA_SOURCE", "api")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("usePosts 接口模式", () => {
  it("从新接口加载已发布列表和推荐，并映射为页面结构", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === "/api/posts?limit=100") return response({ total: 1, posts: [row] })
      if (path === "/api/posts?featured=true&limit=1") return response({ total: 1, posts: [row] })
      throw new Error("unexpected " + path)
    })
    vi.stubGlobal("fetch", fetchMock)

    const { posts, featuredPost, loading, loadPosts } = await freshUsePosts()
    await loadPosts()

    expect(loading.value).toBe(false)
    expect(posts.value).toHaveLength(1)
    expect(posts.value[0]).toMatchObject({
      id: row.id,
      slug: "hello",
      title: "你好",
      date: "2026-12-01",
      updated_at: "2026-12-02",
      category: "随笔",
      tags: ["生活", "测试"],
      readTime: 5,
      featured: true,
      raw: "",
      html: "",
      source: "api",
    })
    expect(featuredPost.value).toMatchObject({ slug: "hello", title: "你好", date: "2026-12-01" })
    expect(posts.value[0]).not.toHaveProperty("content")
  })

  it("详情按 slug 懒加载并渲染 Markdown，更新列表缓存", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === "/api/posts?limit=100") return response({ total: 1, posts: [row] })
      if (path === "/api/posts?featured=true&limit=1") return response({ total: 0, posts: [] })
      if (path === "/api/posts?slug=hello") {
        return response({ post: { ...row, content: "## 标题\n\n正文" } })
      }
      throw new Error("unexpected " + path)
    })
    vi.stubGlobal("fetch", fetchMock)

    const { posts, featuredPost, loadPosts, loadPost } = await freshUsePosts()
    await loadPosts()
    expect(featuredPost.value).toBeNull()

    const post = await loadPost("hello")

    expect(post).toMatchObject({
      slug: "hello",
      raw: "## 标题\n\n正文",
      source: "api",
    })
    expect(post?.html).toContain("<h2")
    expect(post?.html).toContain("正文")
    expect(posts.value[0].raw).toBe("## 标题\n\n正文")
    expect(posts.value[0].html).toContain("<h2")
  })

  it("详情不存在时返回 null，不破坏列表", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === "/api/posts?limit=100") return response({ total: 1, posts: [row] })
      if (path === "/api/posts?featured=true&limit=1") return response({ total: 0, posts: [] })
      if (path === "/api/posts?slug=missing") return response({ error: "not_found" }, 404)
      throw new Error("unexpected " + path)
    }))

    const { posts, loadPosts, loadPost } = await freshUsePosts()
    await loadPosts()

    await expect(loadPost("missing")).resolves.toBeNull()
    expect(posts.value).toHaveLength(1)
  })

  it("接口异常时记录可读错误信息", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ error: "service_unavailable" }, 503)))

    const { posts, error, loading, loadPosts } = await freshUsePosts()
    await loadPosts()

    expect(loading.value).toBe(false)
    expect(posts.value).toEqual([])
    expect(error.value).toContain("暂时不可用")
  })
})
