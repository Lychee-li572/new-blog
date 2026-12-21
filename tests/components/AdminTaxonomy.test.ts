import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mount, flushPromises } from "@vue/test-utils"
import AdminTaxonomy from "@/components/AdminTaxonomy.vue"

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

function setupApi(state: {
  categories: { id: string; name: string; post_count: number }[]
  tags: { id: string; name: string; post_count: number }[]
  failDelete?: boolean
}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    const method = init.method || "GET"
    const body = init.body ? JSON.parse(String(init.body)) : {}
    if (url === "/api/admin/categories" && method === "GET") {
      return response({ categories: state.categories })
    }
    if (url === "/api/admin/tags" && method === "GET") {
      return response({ tags: state.tags })
    }
    if (url === "/api/admin/categories" && method === "POST") {
      const item = { id: "c-new", name: body.name, post_count: 0 }
      state.categories = [...state.categories, item]
      return response({ category: item }, 201)
    }
    if (url.startsWith("/api/admin/categories?id=") && method === "PATCH") {
      const id = url.split("=")[1]
      state.categories = state.categories.map(item => item.id === id ? { ...item, name: body.name } : item)
      return response({ category: state.categories.find(item => item.id === id) })
    }
    if (url.startsWith("/api/admin/categories?id=") && method === "DELETE") {
      if (state.failDelete) return response({ error: "in_use" }, 409)
      const id = url.split("=")[1]
      state.categories = state.categories.filter(item => item.id !== id)
      return response({ deleted: id })
    }
    if (url.startsWith("/api/admin/tags?id=") && method === "PATCH") {
      const id = url.split("=")[1]
      state.tags = state.tags.map(item => item.id === id ? { ...item, name: body.name } : item)
      return response({ tag: state.tags.find(item => item.id === id) })
    }
    if (url.startsWith("/api/admin/tags?id=") && method === "DELETE") {
      const id = url.split("=")[1]
      state.tags = state.tags.filter(item => item.id !== id)
      return response({ deleted: id })
    }
    throw new Error(`unexpected ${method} ${url}`)
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

const initial = () => ({
  categories: [{ id: "c1", name: "随笔", post_count: 2 }],
  tags: [{ id: "t1", name: "测试", post_count: 0 }],
})

beforeEach(() => {
  vi.stubEnv("VITE_BLOG_DATA_SOURCE", "api")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("AdminTaxonomy", () => {
  it("加载分类与标签并展示文章数", async () => {
    setupApi(initial())
    const wrapper = mount(AdminTaxonomy)
    await flushPromises()

    expect(wrapper.get('[data-testid="taxonomy-categories"]').text()).toContain("随笔")
    expect(wrapper.get('[data-testid="taxonomy-categories"]').text()).toContain("2 篇文章")
    expect(wrapper.get('[data-testid="taxonomy-tags"]').text()).toContain("测试")
  })

  it("新增分类并刷新列表", async () => {
    const state = initial()
    const fetchMock = setupApi(state)
    const wrapper = mount(AdminTaxonomy)
    await flushPromises()

    await wrapper.get('[data-testid="category-input"]').setValue(" 新分类 ")
    await wrapper.get('[data-testid="category-add"]').trigger("submit")
    await flushPromises()

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")
    expect(postCall?.[0]).toBe("/api/admin/categories")
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({ name: "新分类" })
    expect(wrapper.get('[data-testid="taxonomy-categories"]').text()).toContain("新分类")
  })

  it("重命名标签并保存", async () => {
    const state = initial()
    const fetchMock = setupApi(state)
    const wrapper = mount(AdminTaxonomy)
    await flushPromises()

    const tagSection = wrapper.get('[data-testid="taxonomy-tags"]')
    await tagSection.get('[data-testid="taxonomy-edit"]').trigger("click")
    const input = wrapper.get('[data-testid="taxonomy-edit-input"]')
    await input.setValue("测试改")
    await wrapper.get('[data-testid="taxonomy-save"]').trigger("submit")
    await flushPromises()

    const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH")
    expect(patchCall?.[0]).toBe("/api/admin/tags?id=t1")
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ name: "测试改" })
    expect(wrapper.get('[data-testid="taxonomy-tags"]').text()).toContain("测试改")
  })

  it("删除被引用分类时显示接口错误", async () => {
    const state = { ...initial(), failDelete: true }
    setupApi(state)
    vi.spyOn(window, "confirm").mockReturnValue(true)
    const wrapper = mount(AdminTaxonomy)
    await flushPromises()

    await wrapper.get('[data-testid="taxonomy-categories"] [data-testid="taxonomy-delete"]').trigger("click")
    await flushPromises()

    expect(wrapper.get('[data-testid="taxonomy-error"]').text()).toContain("仍被文章引用，无法删除")
    expect(wrapper.get('[data-testid="taxonomy-categories"]').text()).toContain("随笔")
  })

  it("确认后删除未引用标签并从列表移除", async () => {
    setupApi(initial())
    vi.spyOn(window, "confirm").mockReturnValue(true)
    const wrapper = mount(AdminTaxonomy)
    await flushPromises()

    await wrapper.get('[data-testid="taxonomy-tags"] [data-testid="taxonomy-delete"]').trigger("click")
    await flushPromises()

    expect(wrapper.get('[data-testid="taxonomy-tags"]').text()).not.toContain("测试")
  })
})
