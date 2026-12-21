import { afterEach, describe, expect, it, vi } from "vitest"
import {
  createAdminPost,
  createAdminTaxonomy,
  deleteAdminPost,
  deleteAdminTaxonomy,
  fetchAdminPost,
  fetchAdminPosts,
  fetchAdminTaxonomy,
  fetchPublicFeatured,
  fetchPublicPost,
  fetchPublicPosts,
  updateAdminPost,
  updateAdminTaxonomy,
} from "@/api/content"

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("文章与分类标签接口封装", () => {
  it("公开列表、推荐与详情请求正确路径并编码 slug", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ total: 1, posts: [] }))
      .mockResolvedValueOnce(response({ total: 1, posts: [] }))
      .mockResolvedValueOnce(response({ post: { slug: "中文 文章" } }))
    vi.stubGlobal("fetch", fetchMock)

    expect(await fetchPublicPosts()).toEqual({ total: 1, posts: [] })
    expect(await fetchPublicFeatured()).toBeNull()
    expect(await fetchPublicPost("中文 文章")).toEqual({ slug: "中文 文章" })

    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      "/api/posts?limit=100",
      "/api/posts?featured=true&limit=1",
      "/api/posts?slug=%E4%B8%AD%E6%96%87%20%E6%96%87%E7%AB%A0",
    ])
  })

  it("推荐查询返回首篇文章", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ total: 1, posts: [{ slug: "featured" }] })))

    expect(await fetchPublicFeatured()).toEqual({ slug: "featured" })
  })

  it("管理员文章列表支持仅已发布过滤", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ total: 0, posts: [] }))
    vi.stubGlobal("fetch", fetchMock)

    await fetchAdminPosts()
    await fetchAdminPosts(true)

    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      "/api/admin/posts?limit=100",
      "/api/admin/posts?limit=100&published=true",
    ])
  })

  it("管理员文章读取、新建、修改与删除使用约定方法和载荷", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ post: { id: "a" } }))
      .mockResolvedValueOnce(response({ post: { id: "new" } }, 201))
      .mockResolvedValueOnce(response({ post: { id: "a" } }))
      .mockResolvedValueOnce(response({ deleted: "a" }))
    vi.stubGlobal("fetch", fetchMock)

    expect(await fetchAdminPost("a")).toEqual({ id: "a" })
    expect(await createAdminPost({ title: "标题", content: "正文" })).toEqual({ id: "new" })
    expect(await updateAdminPost("a", { featured: true })).toEqual({ id: "a" })
    await deleteAdminPost("a")

    expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/posts?id=a")
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "GET" })
    expect(fetchMock.mock.calls[1][0]).toBe("/api/admin/posts")
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: "POST",
      body: JSON.stringify({ title: "标题", content: "正文" }),
    })
    expect(fetchMock.mock.calls[2][0]).toBe("/api/admin/posts?id=a")
    expect(fetchMock.mock.calls[2][1]).toMatchObject({
      method: "PATCH",
      body: JSON.stringify({ featured: true }),
    })
    expect(fetchMock.mock.calls[3][0]).toBe("/api/admin/posts?id=a")
    expect(fetchMock.mock.calls[3][1]).toMatchObject({ method: "DELETE", body: "{}" })
  })

  it("分类标签查询与写入兼容单复数返回结构", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ categories: [{ id: "c1", name: "随笔", post_count: 2 }] }))
      .mockResolvedValueOnce(response({ tags: [{ id: "t1", name: "测试", post_count: 0 }] }))
      .mockResolvedValueOnce(response({ category: { id: "c2", name: "新分类" } }))
      .mockResolvedValueOnce(response({ category: { id: "c2", name: "改名" } }))
      .mockResolvedValueOnce(response({ deleted: "c2" }))
      .mockResolvedValueOnce(response({ tag: { id: "t2", name: "新标签" } }))
      .mockResolvedValueOnce(response({ tag: { id: "t2", name: "标签改" } }))
      .mockResolvedValueOnce(response({ deleted: "t2" }))
    vi.stubGlobal("fetch", fetchMock)

    expect(await fetchAdminTaxonomy("categories")).toEqual([{ id: "c1", name: "随笔", post_count: 2 }])
    expect(await fetchAdminTaxonomy("tags")).toEqual([{ id: "t1", name: "测试", post_count: 0 }])
    expect(await createAdminTaxonomy("categories", "新分类")).toEqual({ id: "c2", name: "新分类" })
    expect(await updateAdminTaxonomy("categories", "c2", "改名")).toEqual({ id: "c2", name: "改名" })
    await deleteAdminTaxonomy("categories", "c2")
    expect(await createAdminTaxonomy("tags", "新标签")).toEqual({ id: "t2", name: "新标签" })
    expect(await updateAdminTaxonomy("tags", "t2", "标签改")).toEqual({ id: "t2", name: "标签改" })
    await deleteAdminTaxonomy("tags", "t2")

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
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ body: JSON.stringify({ name: "新分类" }) })
    expect(fetchMock.mock.calls[3][1]).toMatchObject({ body: JSON.stringify({ name: "改名" }) })
    expect(fetchMock.mock.calls[4][1]).toMatchObject({ body: "{}" })
  })
})
