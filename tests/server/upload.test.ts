// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { cookie } from "../../server/auth"

const blob = vi.hoisted(() => ({
  generateClientTokenFromReadWriteToken: vi.fn().mockResolvedValue("client-token"),
}))
vi.mock("@vercel/blob/client", () => blob)

import { uploadHandler } from "../../server/upload-handler"

describe("管理员图片上传授权接口", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("VERCEL_ENV", "production")
    vi.stubEnv("BLOG_DB_KEY", "test")
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_test")
  })
  afterEach(() => vi.unstubAllEnvs())

  const token = "a".repeat(43)
  const headers = {
    host: "www.macvlsc.cn",
    origin: "https://www.macvlsc.cn",
    "x-blog-admin": "1",
    "content-type": "application/json",
    cookie: cookie(token),
  }
  const event = {
    type: "blob.generate-client-token",
    payload: { pathname: "articles/2026-12-21/abc_photo.png", multipart: false, clientPayload: null },
  }
  const connect = vi.fn(() => ({
    query: vi.fn().mockResolvedValue({ rows: [{ id: "u1", email: "admin@example.test" }] }),
  }))

  async function call(params: Partial<VercelRequest> = {}) {
    connect.mockClear()
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() }
    await uploadHandler(connect as any)({
      method: "POST",
      headers,
      body: event,
      ...params,
    } as unknown as VercelRequest, res as unknown as VercelResponse)
    return { res, status: res.status.mock.calls.at(-1)?.[0], data: res.json.mock.calls[0]?.[0] }
  }

  it("管理员会话通过后签发限定类型和大小的客户端上传令牌", async () => {
    const result = await call()
    expect(result.status).toBe(200)
    expect(result.data).toEqual({ type: "blob.generate-client-token", clientToken: "client-token" })
    expect(blob.generateClientTokenFromReadWriteToken).toHaveBeenCalledWith(expect.objectContaining({
      token: "vercel_blob_rw_test",
      pathname: event.payload.pathname,
      allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
      maximumSizeInBytes: 10 * 1024 * 1024,
      addRandomSuffix: false,
    }))
  })

  it("未登录、未启用、未配置 Blob 或非法请求时不签发令牌", async () => {
    expect((await call({ headers: { ...headers, cookie: "" } })).status).toBe(401)
    expect((await call({ headers: { ...headers, origin: "https://evil.test" } })).status).toBe(403)
    expect((await call({ headers: { ...headers, "x-blog-admin": "" } })).status).toBe(403)
    expect((await call({ headers: { ...headers, "content-type": "text/plain" } })).status).toBe(415)
    expect((await call({ headers: { ...headers, "content-length": "9000" } })).status).toBe(413)
    expect((await call({ method: "GET" })).status).toBe(405)
    expect((await call({ body: { type: "blob.upload-completed" } })).status).toBe(400)
    expect((await call({ body: { type: "blob.generate-client-token", payload: { pathname: "../etc/passwd" } } })).status).toBe(400)
    expect((await call({ body: { type: "blob.generate-client-token", payload: { pathname: "articles/2026-12-21/../x.png" } } })).status).toBe(400)

    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "")
    expect((await call()).status).toBe(503)

    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_test")
    vi.stubEnv("BLOG_DB_KEY", "disabled")
    expect((await call()).status).toBe(404)
    vi.stubEnv("BLOG_DB_KEY", "test")
    vi.stubEnv("VERCEL_ENV", "preview")
    vi.stubEnv("BLOG_DB_KEY", "disabled")
    expect((await call()).status).toBe(404)

    expect(blob.generateClientTokenFromReadWriteToken).not.toHaveBeenCalled()
  })

  it("会话查询失败或令牌签发失败返回 503", async () => {
    const failingConnect = vi.fn(() => ({
      query: vi.fn().mockRejectedValue(new Error("database unavailable")),
    }))
    const failedRes = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() }
    await uploadHandler(failingConnect as any)({
      method: "POST",
      headers,
      body: event,
    } as unknown as VercelRequest, failedRes as unknown as VercelResponse)
    expect(failedRes.status).toHaveBeenCalledWith(503)

    blob.generateClientTokenFromReadWriteToken.mockRejectedValueOnce(new Error("blob error"))
    expect((await call()).status).toBe(503)
  })
})
