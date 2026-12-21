import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { flushPromises, mount } from "@vue/test-utils"
import { createMemoryHistory, createRouter } from "vue-router"

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

const post = {
  id: "11111111-1111-1111-1111-111111111111",
  slug: "hello",
  title: "后台列表测试文章",
  summary: "",
  category: "",
  tags: [],
  read_time: 5,
  published: true,
  featured: false,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-02T00:00:00.000Z",
}

async function freshAdminPage() {
  vi.resetModules()
  const AdminPage = (await import("@/views/AdminPage.vue")).default
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div />" } },
      { path: "/admin", component: AdminPage },
    ],
  })
  await router.push("/admin")
  await router.isReady()
  return { AdminPage, router }
}

beforeEach(() => {
  vi.stubEnv("VITE_BLOG_DATA_SOURCE", "api")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("AdminPage 接口模式", () => {
  it("在 /admin 直接登录后自动加载文章列表", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input)
      if (url === "/api/auth/session") return response({ error: "unauthorized" }, 401)
      if (url === "/api/auth/login") return response({ user: { id: "u1", email: "a@example.test" } })
      if (url === "/api/admin/posts?limit=100") {
        return response({ total: 1, posts: [post], limit: 100, offset: 0 })
      }
      throw new Error(`unexpected ${init.method || "GET"} ${url}`)
    })
    vi.stubGlobal("fetch", fetchMock)

    const { AdminPage, router } = await freshAdminPage()
    const wrapper = mount(AdminPage, { global: { plugins: [router] } })
    await flushPromises()

    await wrapper.get('input[type="email"]').setValue("a@example.test")
    await wrapper.get('input[type="password"]').setValue("secret")
    await wrapper.get("form").trigger("submit")
    await flushPromises()

    expect(fetchMock.mock.calls.map(call => call[0])).toContain("/api/admin/posts?limit=100")
    expect(wrapper.text()).toContain("后台列表测试文章")
  })

  it("退出登录后清空列表并回到登录页", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === "/api/auth/session") return response({ user: { id: "u1", email: "a@example.test" } })
      if (url === "/api/auth/logout") return response(null, 204)
      if (url === "/api/admin/posts?limit=100") {
        return response({ total: 1, posts: [post], limit: 100, offset: 0 })
      }
      throw new Error(`unexpected ${url}`)
    })
    vi.stubGlobal("fetch", fetchMock)

    const { AdminPage, router } = await freshAdminPage()
    const wrapper = mount(AdminPage, { global: { plugins: [router] } })
    await flushPromises()
    expect(wrapper.text()).toContain("后台列表测试文章")

    await wrapper.get('[data-testid="admin-post-row"]').exists()
    const buttons = wrapper.findAll("button").filter(button => button.text() === "退出登录")
    await buttons[0].trigger("click")
    await flushPromises()

    expect(wrapper.text()).not.toContain("后台列表测试文章")
    expect(wrapper.find('input[type="email"]').exists()).toBe(true)
  })
})
