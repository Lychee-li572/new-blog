import type { VercelRequest, VercelResponse } from "@vercel/node"
import { cookie, login, logout, readToken, session } from "./auth"
import { database } from "./database"
import { backendEnabled } from "./runtime"

export function handler(action: "login" | "logout" | "session", connect = database) {
  return async function (req: VercelRequest, res: VercelResponse) {
    res.setHeader("Cache-Control", "private, no-store")
    res.setHeader("X-Content-Type-Options", "nosniff")
    const fail = (code: number, error: string) => res.status(code).json({ error })
    if (!backendEnabled()) return fail(404, "not_found")

    const method = action === "session" ? "GET" : "POST"
    if (req.method !== method) {
      res.setHeader("Allow", method)
      return fail(405, "method_not_allowed")
    }
    if (method === "POST") {
      if (!req.headers.host || req.headers.origin !== "https://" + req.headers.host ||
          req.headers["x-blog-admin"] !== "1") return fail(403, "invalid_origin")
      if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json")
        return fail(415, "json_required")
      if (Number(req.headers["content-length"]) > 4096) return fail(413, "body_too_large")
    }

    try {
      if (action === "login") {
        let body: unknown
        try { body = req.body } catch { return fail(400, "invalid_request") }
        if (!body || typeof body !== "object" || !("email" in body) || !("password" in body) ||
          typeof body.email !== "string" || typeof body.password !== "string")
          return fail(400, "invalid_request")
        const email = body.email.trim().toLowerCase()
        if (email.length > 254 || !/^[^@\s]+@[^@\s]+$/.test(email) ||
          !body.password || Buffer.byteLength(body.password) > 1024) return fail(400, "invalid_request")
        const ip = String(req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"] ||
          req.socket?.remoteAddress || "unknown").split(",")[0].trim()
        const result = await login(connect(), email, body.password, ip)
        if (result.status === 429) return fail(429, "rate_limited")
        if (result.status === 401) return fail(401, "invalid_credentials")
        res.setHeader("Set-Cookie", cookie(result.token))
        return res.status(200).json({ user: result.user })
      }

      const token = readToken(req.headers.cookie)
      if (action === "logout") {
        if (token) await logout(connect(), token)
        res.setHeader("Set-Cookie", cookie(""))
        return res.status(204).end()
      }
      // Let the preview distinguish an unavailable database from a signed-out user.
      if (!token) {
        await connect().query("SELECT 1 FROM blog_auth.admin_users LIMIT 1")
        return fail(401, "unauthorized")
      }
      const user = await session(connect(), token)
      if (!user) {
        res.setHeader("Set-Cookie", cookie(""))
        return fail(401, "unauthorized")
      }
      return res.status(200).json({ user })
    } catch (error) {
      console.error("[auth]", action, error instanceof Error ? error.message : "unknown")
      return fail(503, "service_unavailable")
    }
  }
}
