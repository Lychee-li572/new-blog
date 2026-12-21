import type { VercelRequest, VercelResponse } from "@vercel/node"
import { readToken, session } from "./auth"
import { readContent, RequestError, writeContent, type Resource } from "./content"
import { database } from "./database"
import { backendEnabled } from "./runtime"

export function contentHandler(resource: Resource, admin: boolean, connect = database) {
  return async function (req: VercelRequest, res: VercelResponse) {
    res.setHeader("Cache-Control", "private, no-store")
    res.setHeader("X-Content-Type-Options", "nosniff")
    const fail = (status: number, error: string) => res.status(status).json({ error })
    if (!backendEnabled()) return fail(404, "not_found")
    const methods = admin ? ["GET","POST","PATCH","DELETE"] : ["GET"]
    const method = req.method || ""
    if (!methods.includes(method)) {
      res.setHeader("Allow", methods.join(", "))
      return fail(405, "method_not_allowed")
    }
    try {
      const token = readToken(req.headers.cookie)
      if (admin && !token) return fail(401, "unauthorized")
      if (method !== "GET") {
        if (!req.headers.host || req.headers.origin !== "https://" + req.headers.host ||
            req.headers["x-blog-admin"] !== "1") return fail(403, "invalid_origin")
        if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json")
          return fail(415, "json_required")
        if (Number(req.headers["content-length"]) > 2_000_000) return fail(413, "body_too_large")
      }
      const db = connect()
      if (admin && !(await session(db, token!))) return fail(401, "unauthorized")
      const q: Record<string, string> = Object.create(null)
      for (const [key, value] of Object.entries(req.query)) {
        if (typeof value !== "string" || value.includes("\0")) return fail(400, "invalid_request")
        q[key] = value
      }
      if (method === "GET") return res.status(200).json(await readContent(db, resource, admin, q))
      if (Object.keys(q).some(key => key !== "id")) return fail(400, "invalid_request")
      let body
      try { body = req.body } catch { return fail(400, "invalid_request") }
      if (Buffer.byteLength(JSON.stringify(body ?? null)) > 2_000_000) return fail(413, "body_too_large")
      const result = await writeContent(db, resource, method, q.id, body)
      return res.status(method === "POST" ? 201 : 200).json(result)
    } catch (error) {
      if (error instanceof RequestError) return fail(error.status, error.message)
      console.error("[content]", resource, method, error instanceof Error ? error.message : "unknown",
        JSON.stringify({ region: process.env.VERCEL_REGION, host: process.env.BLOG_DB_HOST, db: process.env.BLOG_DB_NAME,
          keyLen: process.env.BLOG_DB_KEY?.length ?? 0, fpLen: process.env.BLOG_DB_FINGERPRINT?.length ?? 0 }))
      const code = (error as { code?: string }).code
      if (code === "23505") return fail(409, "already_exists")
      if (code === "23503") return fail(409, "in_use")
      if (code === "23514" || code === "22P02") return fail(400, "invalid_request")
      return fail(503, "service_unavailable")
    }
  }
}
