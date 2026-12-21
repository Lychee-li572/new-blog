import { afterEach, describe, expect, it, vi } from "vitest"
import { adminRequest, ApiError, apiErrorMessage, requestJson } from "@/api/client"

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

describe("前端 API 客户端", () => {
  it("GET 请求附带同源凭据且不缓存", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ total: 0, posts: [] }))
    vi.stubGlobal("fetch", fetchMock)

    await requestJson("/api/posts?limit=5")

    expect(fetchMock).toHaveBeenCalledWith("/api/posts?limit=5", {
      cache: "no-store",
      credentials: "same-origin",
    })
  })

  it("管理员写请求附带 JSON 与管理员请求头", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ post: { id: "1" } }))
    vi.stubGlobal("fetch", fetchMock)

    await adminRequest("/api/admin/posts?id=1", "PATCH", { title: "标题" })

    expect(fetchMock).toHaveBeenCalledWith("/api/admin/posts?id=1", {
      method: "PATCH",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Blog-Admin": "1" },
      body: JSON.stringify({ title: "标题" }),
    })
  })

  it("管理员 GET 请求不发送写请求头", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ posts: [] }))
    vi.stubGlobal("fetch", fetchMock)

    await adminRequest("/api/admin/posts?limit=100")

    expect(fetchMock).toHaveBeenCalledWith("/api/admin/posts?limit=100", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    })
  })

  it("管理员 DELETE 默认发送空 JSON 对象", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ deleted: "1" }))
    vi.stubGlobal("fetch", fetchMock)

    await adminRequest("/api/admin/posts?id=1", "DELETE")

    expect(fetchMock).toHaveBeenCalledWith("/api/admin/posts?id=1", {
      method: "DELETE",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Blog-Admin": "1" },
      body: "{}",
    })
  })

  it("非 2xx 响应转换为带状态码与错误码的 ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ error: "already_exists" }, 409)))

    await expect(requestJson("/api/admin/posts")).rejects.toMatchObject({
      status: 409,
      code: "already_exists",
    })
  })

  it("204 响应返回 undefined", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(null, 204)))

    await expect(requestJson("/api/auth/logout", { method: "POST" })).resolves.toBeUndefined()
  })

  it("网络异常转换为 network_error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")))

    const error = await requestJson("/api/posts").catch(error => error)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 0, code: "network_error" })
  })

  it("将常见错误码转换为中文提示", () => {
    expect(apiErrorMessage(new ApiError(401, "invalid_credentials"))).toBe("邮箱或密码不正确")
    expect(apiErrorMessage(new ApiError(429, "rate_limited"))).toContain("10 分钟")
    expect(apiErrorMessage(new ApiError(401, "unauthorized"))).toContain("登录已失效")
    expect(apiErrorMessage(new ApiError(409, "already_exists"))).toContain("已存在")
    expect(apiErrorMessage(new ApiError(409, "in_use"))).toContain("无法删除")
    expect(apiErrorMessage(new ApiError(503, "service_unavailable"))).toContain("暂时不可用")
    expect(apiErrorMessage(new ApiError(0, "network_error"))).toContain("网络")
    expect(apiErrorMessage(new ApiError(400, "username_too_long"))).toContain("16")
    expect(apiErrorMessage(new ApiError(400, "invalid_score"))).toBe("成绩无效")
    expect(apiErrorMessage(new Error("boom"))).toBe("操作失败，请稍后重试")
  })
})
