import type { VercelRequest, VercelResponse } from "@vercel/node"
import { database } from "./database"
import { GameError, readHighestScores, readLeaderboard, submitGameScore } from "./games"
import { backendEnabled } from "./runtime"

export function leaderboardHandler(connect = database) {
  return async function (req: VercelRequest, res: VercelResponse) {
    res.setHeader("Cache-Control", "private, no-store")
    res.setHeader("X-Content-Type-Options", "nosniff")
    const fail = (status: number, error: string) => res.status(status).json({ error })
    if (!backendEnabled()) return fail(404, "not_found")
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET")
      return fail(405, "method_not_allowed")
    }
    if (Object.keys(req.query ?? {}).some(key => key !== "slug")) return fail(400, "invalid_request")
    try {
      const rows = await readLeaderboard(connect(), req.query?.slug)
      return res.status(200).json({ rows })
    } catch (error) {
      if (error instanceof GameError) return fail(error.status, error.code)
      const code = (error as { code?: string }).code
      if (code === "22P02" || code === "23514") return fail(400, "invalid_request")
      return fail(503, "service_unavailable")
    }
  }
}

export function batchScoresHandler(connect = database) {
  return async function (req: VercelRequest, res: VercelResponse) {
    res.setHeader("Cache-Control", "private, no-store")
    res.setHeader("X-Content-Type-Options", "nosniff")
    const fail = (status: number, error: string) => res.status(status).json({ error })
    if (!backendEnabled()) return fail(404, "not_found")
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET")
      return fail(405, "method_not_allowed")
    }
    if (Object.keys(req.query ?? {}).length) return fail(400, "invalid_request")
    try {
      const scores = await readHighestScores(connect())
      return res.status(200).json({ scores })
    } catch {
      return fail(503, "service_unavailable")
    }
  }
}

export function scoreSubmitHandler(connect = database) {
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
        req.headers["x-blog-game"] !== "1") return fail(403, "invalid_origin")
    if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json")
      return fail(415, "json_required")
    if (Number(req.headers["content-length"]) > 8192) return fail(413, "body_too_large")
    let body: unknown
    try { body = req.body } catch { return fail(400, "invalid_request") }
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some(key => key !== "username" && key !== "score"))
      return fail(400, "invalid_request")
    try {
      const rows = await submitGameScore(
        connect(),
        req.query?.slug,
        (body as Record<string, unknown>).username,
        (body as Record<string, unknown>).score,
      )
      return res.status(200).json({ rows })
    } catch (error) {
      if (error instanceof GameError) return fail(error.status, error.code)
      const code = (error as { code?: string }).code
      if (code === "22P02" || code === "23514") return fail(400, "invalid_request")
      return fail(503, "service_unavailable")
    }
  }
}

export function gamesRouteHandler(connect = database) {
  const batch = batchScoresHandler(connect)
  const board = leaderboardHandler(connect)
  const submit = scoreSubmitHandler(connect)
  return async function (req: VercelRequest, res: VercelResponse) {
    res.setHeader("Cache-Control", "private, no-store")
    res.setHeader("X-Content-Type-Options", "nosniff")
    const fail = (status: number, error: string) => res.status(status).json({ error })
    if (!backendEnabled()) return fail(404, "not_found")
    if (req.method === "GET") {
      const keys = Object.keys(req.query ?? {})
      if (keys.length === 0) return batch(req, res)
      if (keys.length === 1 && keys[0] === "slug" && typeof req.query.slug === "string") return board(req, res)
      return fail(400, "invalid_request")
    }
    if (req.method === "POST") {
      if (Object.keys(req.query ?? {}).length) return fail(400, "invalid_request")
      const body = req.body
      if (body && typeof body === "object" && !Array.isArray(body) &&
          Object.keys(body).some(key => !["gameSlug", "username", "score"].includes(key)))
        return fail(400, "invalid_request")
      req.query = { slug: body?.gameSlug }
      req.body = body && typeof body === "object" && !Array.isArray(body)
        ? { username: body.username, score: body.score }
        : body
      return submit(req, res)
    }
    res.setHeader("Allow", "GET, POST")
    return fail(405, "method_not_allowed")
  }
}
