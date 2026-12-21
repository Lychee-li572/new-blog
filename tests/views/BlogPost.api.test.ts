import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mount, flushPromises } from "@vue/test-utils"
import { createMemoryHistory, createRouter } from "vue-router"

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

async function freshComponents() {
  vi.resetModules()
  const BlogPost = (await import("@/views/BlogPost.vue")).default
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div />" } },
      { path: "/blog", component: { template: "<div />" } },
      { path: "/blog/:slug", component: BlogPost },
    ],
  })
  return { BlogPost, router }
}

async function mountAt(slug: string) {
  const { BlogPost, router } = await freshComponents()
  await router.push(`/blog/${slug}`)
  await router.isReady()
  router.addRoute({ path: "/blog/:slug", component: BlogPost })
  const wrapper = mount({ template: "<router-view />" }, {
    global: {
      plugins: [router],
      stubs: { BlogComment: true, TOC: true },
    },
  })
  await flushPromises()
  return wrapper
}

const listRow = {
  id: "11111111-1111-1111-1111-111111111111",
  slug: "hello",
  title: "你好",
  summary: "摘要",
  category: "",
  tags: [],
  cover_image: null,
  read_time: 5,
  published: true,
  featured: false,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-02T00:00:00.000Z",
}

beforeEach(() => {
  vi.stubEnv("VITE_BLOG_DATA_SOURCE", "api")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("BlogPost 接口模式", () => {
  it("进入详情页按 slug 加载正文并渲染 Markdown", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === "/api/posts?limit=100") return response({ total: 1, posts: [listRow] })
      if (path === "/api/posts?featured=true&limit=1") return response({ total: 0, posts: [] })
      if (path === "/api/posts?slug=hello") {
        return response({ post: { ...listRow, content: "## 章节\n\n文章正文内容" } })
      }
      throw new Error("unexpected " + path)
    })
    vi.stubGlobal("fetch", fetchMock)

    const wrapper = await mountAt("hello")

    expect(wrapper.text()).toContain("你好")
    expect(wrapper.text()).toContain("2026-12-01")
    expect(wrapper.html()).toContain("文章正文内容")
    expect(wrapper.html()).toContain("<h2")
    expect(fetchMock.mock.calls.map(call => call[0])).toContain("/api/posts?slug=hello")
  })

  it("文章不存在时显示不存在提示", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === "/api/posts?limit=100") return response({ total: 0, posts: [] })
      if (path === "/api/posts?featured=true&limit=1") return response({ total: 0, posts: [] })
      if (path === "/api/posts?slug=missing") return response({ error: "not_found" }, 404)
      throw new Error("unexpected " + path)
    }))

    const wrapper = await mountAt("missing")

    expect(wrapper.text()).toContain("文章不存在")
  })

  it("详情接口异常时显示加载失败提示", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === "/api/posts?limit=100") return response({ total: 1, posts: [listRow] })
      if (path === "/api/posts?featured=true&limit=1") return response({ total: 0, posts: [] })
      if (path === "/api/posts?slug=hello") return response({ error: "service_unavailable" }, 503)
      throw new Error("unexpected " + path)
    }))

    const wrapper = await mountAt("hello")

    expect(wrapper.text()).toContain("文章加载失败，请稍后重试")
  })
})
