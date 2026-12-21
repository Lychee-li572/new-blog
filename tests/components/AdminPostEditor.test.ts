import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mount, flushPromises } from "@vue/test-utils"
import AdminPostEditor from "@/components/AdminPostEditor.vue"

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

const basePost = {
  id: "11111111-1111-1111-1111-111111111111",
  slug: "hello",
  title: "你好",
  summary: "",
  content: "正文",
  category: "",
  tags: [],
  read_time: 5,
  cover_image: null,
  published: false,
  featured: false,
}

beforeEach(() => {
  vi.stubEnv("VITE_BLOG_DATA_SOURCE", "api")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("AdminPostEditor", () => {
  it("未发布时禁用推荐，发布后可设置推荐并随保存提交", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ post: { ...basePost, published: true, featured: true } }))
    vi.stubGlobal("fetch", fetchMock)

    const wrapper = mount(AdminPostEditor, {
      props: { post: basePost },
      global: { stubs: { MilkdownEditor: true } },
    })

    const published = wrapper.get('[data-testid="post-published"]')
    const featured = wrapper.get('[data-testid="post-featured"]')
    expect((published.element as HTMLInputElement).checked).toBe(false)
    expect((featured.element as HTMLInputElement).disabled).toBe(true)

    await published.setValue(true)
    expect((featured.element as HTMLInputElement).disabled).toBe(false)

    await featured.setValue(true)
    await wrapper.get("form").trigger("submit")
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`/api/admin/posts?id=${basePost.id}`)
    expect(init.method).toBe("PATCH")
    expect(JSON.parse(String(init.body))).toMatchObject({ published: true, featured: true })
    expect(wrapper.emitted("saved")).toBeTruthy()
  })

  it("取消发布时自动取消推荐并提交", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ post: { ...basePost, published: false, featured: false } }))
    vi.stubGlobal("fetch", fetchMock)

    const wrapper = mount(AdminPostEditor, {
      props: { post: { ...basePost, published: true, featured: true } },
      global: { stubs: { MilkdownEditor: true } },
    })

    const published = wrapper.get('[data-testid="post-published"]')
    const featured = wrapper.get('[data-testid="post-featured"]')
    expect((featured.element as HTMLInputElement).checked).toBe(true)

    await published.setValue(false)
    expect((featured.element as HTMLInputElement).checked).toBe(false)
    expect((featured.element as HTMLInputElement).disabled).toBe(true)

    await wrapper.get("form").trigger("submit")
    await flushPromises()

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toMatchObject({ published: false, featured: false })
  })

  it("保存失败时显示接口错误提示", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ error: "already_exists" }, 409)))

    const wrapper = mount(AdminPostEditor, {
      props: { post: basePost },
      global: { stubs: { MilkdownEditor: true } },
    })

    await wrapper.get("form").trigger("submit")
    await flushPromises()

    expect(wrapper.text()).toContain("名称或 Slug 已存在")
  })
})
