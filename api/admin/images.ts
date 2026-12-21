import type { VercelRequest, VercelResponse } from "@vercel/node"
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client"
import { readToken, session } from "../../server/auth"
import { database } from "../../server/database"
import { backendEnabled } from "../../server/runtime"

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]
const MAX_SIZE = 10 * 1024 * 1024
const PATH = /^articles\/\d{4}-\d{2}-\d{2}\/[A-Za-z0-9][A-Za-z0-9._-]{0,179}$/

export function uploadHandler(connect = database) {
  return async function (req: VercelRequest, res: VercelResponse) {
    res.setHeader("Cache-Control", "private, no-store")
    res.setHeader("X-Content-Type-Options", "nosniff")
    const fail = (status: number, error: string) => res.status(status).json({ error })
    if (!backendEnabled()) return fail(404, "not_found")
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST")
      return fail(405, "method_not_allowed")
    }
    if (!req.headers.host || req.headers.origin !== "https://" + req.headers.host ||
        req.headers["x-blog-admin"] !== "1") return fail(403, "invalid_origin")
    if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json")
      return fail(415, "json_required")
    if (Number(req.headers["content-length"]) > 8192) return fail(413, "body_too_large")

    const token = readToken(req.headers.cookie)
    if (!token) return fail(401, "unauthorized")
    let body: unknown
    try { body = req.body } catch { return fail(400, "invalid_request") }
    if (!body || typeof body !== "object" || Array.isArray(body))
      return fail(400, "invalid_request")
    const event = body as { type?: unknown; payload?: { pathname?: unknown } }
    if (event.type !== "blob.generate-client-token" ||
        !event.payload || typeof event.payload.pathname !== "string" ||
        !PATH.test(event.payload.pathname)) return fail(400, "invalid_request")
    if (!process.env.BLOB_READ_WRITE_TOKEN) return fail(503, "service_unavailable")

    try {
      const db = connect()
      if (!(await session(db, token))) return fail(401, "unauthorized")
      const clientToken = await generateClientTokenFromReadWriteToken({
        token: process.env.BLOB_READ_WRITE_TOKEN,
        pathname: event.payload.pathname,
        allowedContentTypes: ALLOWED_TYPES,
        maximumSizeInBytes: MAX_SIZE,
        addRandomSuffix: false,
        cacheControlMaxAge: 31536000,
        validUntil: Date.now() + 10 * 60 * 1000,
      })
      return res.status(200).json({ type: "blob.generate-client-token", clientToken })
    } catch {
      return fail(503, "service_unavailable")
    }
  }
}

export default uploadHandler()
