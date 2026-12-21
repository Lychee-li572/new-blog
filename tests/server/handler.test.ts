// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { cookie, readToken } from "../../server/auth"
import { handler } from "../../server/handler"
import { hashPassword, verifyPassword } from "../../server/password"

describe("管理员接口边界", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "preview")
    vi.stubEnv("BLOG_DB_KEY", "test")
  })
  afterEach(() => vi.unstubAllEnvs())

  const connect = vi.fn(() => { throw new Error("private database error") })
  const headers = { host: "example.test", origin: "https://example.test",
    "x-blog-admin": "1", "content-type": "application/json" }
  async function call(params: Partial<VercelRequest>) {
    connect.mockClear()
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() }
    await handler("login", connect)({ method: "POST", headers, ...params } as VercelRequest,
      res as unknown as VercelResponse)
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store")
    return res
  }

  it("生产配置启用，没有密钥或预览密钥禁用时不连接数据库", async () => {
    vi.stubEnv("VERCEL_ENV", "production")
    expect((await call({ body: { email: "a@example.com", password: "123" }, headers: { ...headers, "x-forwarded-for": "192.0.2.1" } })).status).toHaveBeenCalledWith(503)
    expect(connect).toHaveBeenCalledOnce()
    connect.mockClear()
    vi.stubEnv("VERCEL_ENV", "preview")
    vi.stubEnv("BLOG_DB_KEY", "disabled")
    expect((await call({})).status).toHaveBeenCalledWith(404)
    vi.stubEnv("BLOG_DB_KEY", "")
    expect((await call({})).status).toHaveBeenCalledWith(404)
    expect(connect).not.toHaveBeenCalled()
  })

  it.each([
    [{ method: "GET" }, 405],
    [{ headers: { ...headers, origin: "https://other.test" } }, 403],
    [{ headers: { ...headers, "x-blog-admin": "" } }, 403],
    [{ headers: { ...headers, "content-type": "text/plain" } }, 415],
    [{ headers: { ...headers, "content-length": "5000" } }, 413],
    [{ body: { email: "invalid", password: "abc" } }, 400],
    [{ body: { email: "test@example.com", password: ["abc"] } }, 400],
  ] as const)("拒绝非法请求 %#", async (params, status) => {
    expect((await call(params)).status).toHaveBeenCalledWith(status)
    expect(connect).not.toHaveBeenCalled()
  })

  it("隐藏数据库错误", async () => {
    const res = await call({ body: { email: "a@example.com", password: "123" },
      headers: { ...headers, "x-forwarded-for": "192.0.2.1" } })
    expect(connect).toHaveBeenCalledOnce()
    expect(res.status).toHaveBeenCalledWith(503)
    expect(res.json).toHaveBeenCalledWith({ error: "service_unavailable" })
  })

  it("只接受完整的会话令牌，退出时删除 Cookie", () => {
    const token = "a".repeat(43)
    expect(readToken("other=1; " + cookie(token))).toBe(token)
    expect(readToken(cookie(token + "x"))).toBeNull()
    expect(cookie(token)).toContain("HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800")
    expect(cookie("")).toContain("Max-Age=0")
  })

  it("密码独立加盐，错误密码和未知账号均被拒绝", async () => {
    const stored = await hashPassword("test password")
    expect(stored).not.toEqual(await hashPassword("test password"))
    expect(await verifyPassword("test password", stored)).toBe(true)
    expect(await verifyPassword("wrong", stored)).toBe(false)
    expect(await verifyPassword("test password")).toBe(false)
  })
})
