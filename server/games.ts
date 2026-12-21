import type { Pool } from "pg"

export const GAME_SLUGS = ["2048", "tetris", "snake"] as const
export type GameSlug = (typeof GAME_SLUGS)[number]

export interface GameLeaderboardRow {
  gameSlug: string
  rank: number
  username: string
  score: number
  createdAt: string
  updatedAt: string
}

export class GameError extends Error {
  constructor(public status: number, public code: string) {
    super(code)
  }
}

function invalid(code = "invalid_request"): never {
  throw new GameError(400, code)
}

export function parseGameSlug(value: unknown): GameSlug {
  if (typeof value !== "string" || !GAME_SLUGS.includes(value as GameSlug)) invalid("unknown_game")
  return value as GameSlug
}

export function parseUsername(value: unknown) {
  if (typeof value !== "string" || value.includes("\0")) invalid("username_required")
  const username = value.trim()
  if (!username) invalid("username_required")
  if ([...username].length > 16) invalid("username_too_long")
  return username
}

export function parseScore(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 2147483647)
    invalid("invalid_score")
  return value
}

function mapRow(row: any): GameLeaderboardRow {
  return {
    gameSlug: row.game_slug as string,
    rank: Number(row.rank),
    username: row.username as string,
    score: Number(row.score),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  }
}

async function selectRows(db: Pool, slug: GameSlug) {
  const { rows } = await db.query(`
    SELECT game_slug, rank, username, score, created_at, updated_at
    FROM blog_games.leaderboard
    WHERE game_slug = $1
    ORDER BY rank ASC`, [slug])
  return rows.map(mapRow)
}

export async function readLeaderboard(db: Pool, slugValue: unknown) {
  return selectRows(db, parseGameSlug(slugValue))
}

export async function readHighestScores(db: Pool) {
  const { rows } = await db.query(`
    SELECT game_slug, score FROM blog_games.leaderboard WHERE rank = 1`)
  const saved = new Map(rows.map(row => [row.game_slug as string, Number(row.score)]))
  const scores: Record<string, number> = {}
  for (const slug of GAME_SLUGS) scores[slug] = saved.get(slug) ?? 0
  return scores
}

export async function submitGameScore(
  db: Pool,
  slugValue: unknown,
  usernameValue: unknown,
  scoreValue: unknown,
) {
  const slug = parseGameSlug(slugValue)
  const username = parseUsername(usernameValue)
  const score = parseScore(scoreValue)
  const client = await db.connect()
  try {
    await client.query("BEGIN")
    // Serialize ranking updates for every game so competing submissions stay consistent.
    await client.query("SELECT pg_advisory_xact_lock(918633, 2)")
    const existing = await client.query(
      "SELECT rank FROM blog_games.leaderboard WHERE game_slug=$1 FOR UPDATE", [slug])
    if (existing.rowCount === 0) {
      await client.query(`
        INSERT INTO blog_games.leaderboard (game_slug, rank, username, score)
        VALUES ($1, 1, $2, $3), ($1, 2, '-', 0), ($1, 3, '-', 0)`,
        [slug, username, score])
    } else {
      await client.query(`
        WITH all_scores AS (
          SELECT username, score FROM blog_games.leaderboard WHERE game_slug = $1
          UNION ALL
          SELECT $2::text, $3::integer
        ), ranked AS (
          SELECT username, score,
                 row_number() OVER (ORDER BY score DESC, username ASC) AS rn
          FROM all_scores
        ), top3 AS (
          SELECT rn, username, score FROM ranked WHERE rn <= 3
        )
        UPDATE blog_games.leaderboard gl
        SET username = t.username, score = t.score, updated_at = now()
        FROM top3 t
        WHERE gl.game_slug = $1 AND gl.rank = t.rn
          AND (gl.username IS DISTINCT FROM t.username OR gl.score IS DISTINCT FROM t.score)`,
        [slug, username, score])
    }
    const { rows } = await client.query(`
      SELECT game_slug, rank, username, score, created_at, updated_at
      FROM blog_games.leaderboard
      WHERE game_slug = $1
      ORDER BY rank ASC`, [slug])
    await client.query("COMMIT")
    return rows.map(mapRow)
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
}
