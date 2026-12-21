import type { VercelRequest, VercelResponse } from "@vercel/node"
import { batchScoresHandler, leaderboardHandler, scoreSubmitHandler } from "../../server/game-handler"

const batch = batchScoresHandler()
const board = leaderboardHandler()
const submit = scoreSubmitHandler()

function asStringList(value: unknown) {
  if (Array.isArray(value)) return value.filter((part): part is string => typeof part === "string")
  return typeof value === "string" ? [value] : []
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const path = asStringList(req.query?.path)
  const query: Record<string, string> = {}
  for (const [key, value] of Object.entries(req.query ?? {})) {
    if (key !== "path" && typeof value === "string") query[key] = value
  }
  if (path.length === 1 && path[0] === "scores") {
    req.query = query
    return batch(req, res)
  }
  if (path.length === 2 && path[1] === "leaderboard") {
    req.query = { ...query, slug: path[0] }
    return board(req, res)
  }
  if (path.length === 2 && path[1] === "scores") {
    req.query = { ...query, slug: path[0] }
    return submit(req, res)
  }
  res.setHeader("Cache-Control", "private, no-store")
  res.setHeader("X-Content-Type-Options", "nosniff")
  return res.status(404).json({ error: "not_found" })
}
