import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

const postRow = {
  id: "11111111-1111-1111-1111-111111111111",
  slug: "hello",
  title: "你好",
  summary: "",
  content: "正文",
  category: "",
  tags: ["测试"],
  cover_image: null,
  read_time: 5,
  published: false,
  featured: false,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-02T00:00:00.000Z",
}

async function freshUseAdmin() {
  vi.resetModules()
  return (await import("@/composables/useAdmin")).useAdmin()
}

beforeEach(() => {
  vi.stubEnv("VITE_BLOG_DATA_SOURCE", "api")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("useAdmin 接口模式", () => {
  it("登录成功写入登录状态，失败返回中文提示", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ user: { id: "u1", email: "a@example.test" } }))
      .mockResolvedValueOnce(response({ error: "invalid_credentials" }, 401))
      .mockResolvedValueOnce(response({ error: "rate_limited" }, 429))
    vi.stubGlobal("fetch", fetchMock)

    const { isAuthenticated, login } = await freshUseAdmin()

    const ok = await login("a@example.test", "secret")
    expect(ok).toEqual({ ok: true })
    expect(isAuthenticated.value).toBe(true)
    expect(fetchMock.mock.calls[0]).toEqual([
      "/api/auth/login",
      {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Blog-Admin": "1" },
        body: JSON.stringify({ email: "a@example.test", password: "secret" }),
      },
    ])

    expect(await login("a@example.test", "wrong")).toEqual({ ok: false, message: "邮箱或密码不正确" })
    expect(await login("a@example.test", "wrong")).toEqual({
      ok: false,
      message: "登录尝试过多，请在 10 分钟后重试",
    })
  })

  it("恢复会话区分已登录与未登录", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ user: { id: "u1", email: "a@example.test" } }))
      .mockResolvedValueOnce(response({ error: "unauthorized" }, 401))
    vi.stubGlobal("fetch", fetchMock)

    const first = await freshUseAdmin()
    await first.restoreSession()
    expect(first.isAuthenticated.value).toBe(true)

    const second = await freshUseAdmin()
    await second.restoreSession()
    expect(second.isAuthenticated.value).toBe(false)
    expect(second.authNotice.value).toBe("")
  })

  it("会话服务不可用时给出提示", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ error: "service_unavailable" }, 503)))

    const { isAuthenticated, authNotice, restoreSession } = await freshUseAdmin()
    await restoreSession()

    expect(isAuthenticated.value).toBe(false)
    expect(authNotice.value).toContain("暂时不可用")
  })

  it("退出登录调用后端并清除本地状态", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ user: { id: "u1", email: "a@example.test" } }))
      .mockResolvedValueOnce(response(null, 204))
    vi.stubGlobal("fetch", fetchMock)

    const { isAuthenticated, login, logout } = await freshUseAdmin()
    await login("a@example.test", "secret")
    await logout()

    expect(isAuthenticated.value).toBe(false)
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/logout")
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Blog-Admin": "1" },
      body: "{}",
    })
  })

  it("文章读取、新建、修改、删除与推荐接口参数正确", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ total: 1, posts: [postRow] }))
      .mockResolvedValueOnce(response({ post: postRow }))
      .mockResolvedValueOnce(response({ post: postRow }, 201))
      .mockResolvedValueOnce(response({ post: { ...postRow, featured: true } }))
      .mockResolvedValueOnce(response({ post: { ...postRow, featured: false } }))
      .mockResolvedValueOnce(response({ deleted: postRow.id }))
    vi.stubGlobal("fetch", fetchMock)

    const admin = await freshUseAdmin()

    expect(await admin.fetchPosts()).toEqual([postRow])
    expect(await admin.fetchPost(postRow.id)).toEqual({
      ...postRow,
      summary: "",
      category: "",
      tags: ["测试"],
    })
    expect(await admin.createPost({
      id: "",
      title: "你好",
      slug: "hello",
      summary: "",
      content: "正文",
      category: "",
      tags: ["测试"],
      published: false,
      featured: false,
    })).toEqual(postRow)
    expect(await admin.setFeatured(postRow.id, true)).toMatchObject({ featured: true })
    expect(await admin.setFeatured(postRow.id, false)).toMatchObject({ featured: false })
    await admin.deletePost(postRow.id)

    expect(fetchMock.mock.calls.map(call => [call[0], call[1]?.method || "GET"])).toEqual([
      ["/api/admin/posts?limit=100", "GET"],
      [`/api/admin/posts?id=${postRow.id}`, "GET"],
      ["/api/admin/posts", "POST"],
      [`/api/admin/posts?id=${postRow.id}`, "PATCH"],
      [`/api/admin/posts?id=${postRow.id}`, "PATCH"],
      [`/api/admin/posts?id=${postRow.id}`, "DELETE"],
    ])
    const createBody = JSON.parse(fetchMock.mock.calls[2][1].body)
    expect(createBody).not.toHaveProperty("id")
    expect(createBody).toMatchObject({ title: "你好", slug: "hello", published: false })
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ featured: true })
    expect(JSON.parse(fetchMock.mock.calls[4][1].body)).toEqual({ featured: false })
    expect(fetchMock.mock.calls[5][1].body).toBe("{}")
  })

  it("管理员接口返回 401 时清除登录状态", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ error: "unauthorized" }, 401)))

    const { isAuthenticated, fetchPosts } = await freshUseAdmin()
    await expect(fetchPosts()).rejects.toMatchObject({ status: 401 })
    expect(isAuthenticated.value).toBe(false)
  })

  it("分类标签管理调用对应资源接口", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ categories: [{ id: "c1", name: "随笔", post_count: 1 }] }))
      .mockResolvedValueOnce(response({ tags: [{ id: "t1", name: "测试", post_count: 0 }] }))
      .mockResolvedValueOnce(response({ category: { id: "c2", name: "新分类" } }, 201))
      .mockResolvedValueOnce(response({ category: { id: "c2", name: "改名" } }))
      .mockResolvedValueOnce(response({ deleted: "c2" }))
      .mockResolvedValueOnce(response({ tag: { id: "t2", name: "新标签" } }, 201))
      .mockResolvedValueOnce(response({ tag: { id: "t2", name: "标签改" } }))
      .mockResolvedValueOnce(response({ deleted: "t2" }))
    vi.stubGlobal("fetch", fetchMock)

    const admin = await freshUseAdmin()

    expect(await admin.fetchCategories()).toEqual([{ id: "c1", name: "随笔", post_count: 1 }])
    expect(await admin.fetchTags()).toEqual([{ id: "t1", name: "测试", post_count: 0 }])
    expect(await admin.createCategory("新分类")).toEqual({ id: "c2", name: "新分类" })
    expect(await admin.updateCategory("c2", "改名")).toEqual({ id: "c2", name: "改名" })
    await admin.deleteCategory("c2")
    expect(await admin.createTag("新标签")).toEqual({ id: "t2", name: "新标签" })
    expect(await admin.updateTag("t2", "标签改")).toEqual({ id: "t2", name: "标签改" })
    await admin.deleteTag("t2")

    expect(fetchMock.mock.calls.map(call => [call[0], call[1]?.method || "GET"])).toEqual([
      ["/api/admin/categories", "GET"],
      ["/api/admin/tags", "GET"],
      ["/api/admin/categories", "POST"],
      ["/api/admin/categories?id=c2", "PATCH"],
      ["/api/admin/categories?id=c2", "DELETE"],
      ["/api/admin/tags", "POST"],
      ["/api/admin/tags?id=t2", "PATCH"],
      ["/api/admin/tags?id=t2", "DELETE"],
    ])
  })
})
