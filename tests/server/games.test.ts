// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { Pool } from "pg"
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { batchScoresHandler, gamesRouteHandler, leaderboardHandler, scoreSubmitHandler } from "../../server/game-handler"

const host = process.env.BLOG_TEST_SOCKET
describe.runIf(host?.startsWith("/"))("游戏排行榜接口", () => {
  const config = { host, database: "blog_auth_test", port: Number(process.env.BLOG_TEST_PORT || 5432) }
  const owner = new Pool({ ...config, user: process.env.BLOG_TEST_OWNER })
  const db = new Pool({ ...config, user: "blogauth" })
  type OriginalRow = {
    id: string
    game_slug: string
    rank: number
    username: string
    score: number
    created_at: Date
    updated_at: Date
  }
  let original: OriginalRow[] = []

  async function call(handler: ReturnType<typeof leaderboardHandler>, params: Partial<VercelRequest>) {
    const headers = {
      host: "example.test",
      origin: "https://example.test",
      "x-blog-game": "1",
      "content-type": "application/json",
      ...(params.headers || {}),
    }
    const req = { method: "GET", query: {}, headers, ...params, headers: { ...headers, ...(params.headers || {}) } }
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() }
    await handler(req as unknown as VercelRequest, res as unknown as VercelResponse)
    return { status: res.status.mock.calls.at(-1)?.[0], data: res.json.mock.calls[0][0] }
  }

  beforeAll(async () => {
    vi.stubEnv("VERCEL_ENV", "preview")
    vi.stubEnv("BLOG_DB_KEY", "test")
    original = (await owner.query("SELECT * FROM blog_games.leaderboard ORDER BY game_slug, rank")).rows
    await owner.query("TRUNCATE blog_games.leaderboard")
  })

  afterAll(async () => {
    await owner.query("TRUNCATE blog_games.leaderboard")
    for (const row of original) {
      await owner.query(`INSERT INTO blog_games.leaderboard
        (id, game_slug, rank, username, score, created_at, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [row.id, row.game_slug, row.rank, row.username, row.score, row.created_at, row.updated_at])
    }
    await Promise.all([db.end(), owner.end()])
    vi.unstubAllEnvs()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.stubEnv("VERCEL_ENV", "preview")
    vi.stubEnv("BLOG_DB_KEY", "test")
  })

  const leaderboard = leaderboardHandler(() => db)
  const batch = batchScoresHandler(() => db)
  const submit = scoreSubmitHandler(() => db)

  it("空榜批量最高分为 0，首次提交生成三个占位名次", async () => {
    expect((await call(batch, { method: "GET" })).data).toEqual({
      scores: { "2048": 0, tetris: 0, snake: 0 },
    })
    expect((await call(leaderboard, { query: { slug: "snake" } })).data.rows).toEqual([])

    const created = await call(submit, {
      method: "POST",
      query: { slug: "snake" },
      body: { username: "  Alice  ", score: 100 },
    })
    expect(created.status).toBe(200)
    expect(created.data.rows.map((r: any) => [r.rank, r.username, r.score])).toEqual([
      [1, "Alice", 100], [2, "-", 0], [3, "-", 0],
    ])
    expect((await call(batch, { method: "GET" })).data.scores.snake).toBe(100)
  })

  it("排名顺延、低分不改榜、同分按用户名排序且游戏互不影响", async () => {
    await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "Bob", score: 80 } })
    let rows = (await call(leaderboard, { query: { slug: "snake" } })).data.rows
    expect(rows.map((r: any) => [r.rank, r.username, r.score])).toEqual([
      [1, "Alice", 100], [2, "Bob", 80], [3, "-", 0],
    ])
    await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "David", score: 50 } })
    rows = (await call(leaderboard, { query: { slug: "snake" } })).data.rows
    expect(rows.map((r: any) => [r.username, r.score])).toEqual([
      ["Alice", 100], ["Bob", 80], ["David", 50],
    ])
    const before = rows

    await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "Low", score: 40 } })
    rows = (await call(leaderboard, { query: { slug: "snake" } })).data.rows
    expect(rows.map((r: any) => [r.username, r.score])).toEqual(before.map((r: any) => [r.username, r.score]))
    expect(rows.map((r: any) => r.updatedAt)).toEqual(before.map((r: any) => r.updatedAt))

    await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "Charlie", score: 150 } })
    await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "Eve", score: 100 } })
    rows = (await call(leaderboard, { query: { slug: "snake" } })).data.rows
    expect(rows.map((r: any) => [r.username, r.score])).toEqual([
      ["Charlie", 150], ["Alice", 100], ["Eve", 100],
    ])

    await call(submit, { method: "POST", query: { slug: "2048" }, body: { username: "Other", score: 7 } })
    expect((await call(batch, { method: "GET" })).data.scores).toEqual({ "2048": 7, tetris: 0, snake: 150 })
  })

  it("校验游戏、昵称、分数、来源与请求格式", async () => {
    expect((await call(leaderboard, { query: { slug: "unknown" } })).status).toBe(400)
    expect((await call(leaderboard, { query: { slug: "snake" }, method: "POST" })).status).toBe(405)
    expect((await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "", score: 1 } })).status).toBe(400)
    expect((await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "x".repeat(17), score: 1 } })).status).toBe(400)
    expect((await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "ok", score: -1 } })).status).toBe(400)
    expect((await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "ok", score: 1.5 } })).status).toBe(400)
    expect((await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "ok", score: 1 }, headers: { origin: "https://other.test" } })).status).toBe(403)
    expect((await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "ok", score: 1 }, headers: { "x-blog-game": "" } })).status).toBe(403)
    expect((await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "ok", score: 1 }, headers: { "content-type": "text/plain" } })).status).toBe(415)
    expect((await call(submit, { method: "POST", query: { slug: "snake" }, body: { username: "ok", score: 1, extra: 1 } })).status).toBe(400)
  })

  it("统一 /api/games 路由分发批量、查询和提交", async () => {
    const route = gamesRouteHandler(() => db)
    expect((await call(route, { method: "GET" })).data.scores.snake).toBe(150)
    expect((await call(route, { method: "GET", query: { slug: "snake" } })).data.rows).toHaveLength(3)
    const submitted = await call(route, {
      method: "POST",
      body: { gameSlug: "snake", username: "Router", score: 1 },
    })
    expect(submitted.status).toBe(200)
    expect(submitted.data.rows).toHaveLength(3)
    expect((await call(route, { method: "GET", query: { bad: "1" } })).status).toBe(400)
    expect((await call(route, { method: "POST", body: { gameSlug: "snake", username: "ok", score: 1, extra: 1 } })).status).toBe(400)
    expect((await call(route, { method: "DELETE" })).status).toBe(405)
  })

  it("生产环境启用新接口，无密钥或预览禁用时返回 404", async () => {
    vi.stubEnv("VERCEL_ENV", "production")
    expect((await call(batch, { method: "GET" })).status).toBe(200)
    vi.stubEnv("BLOG_DB_KEY", "disabled")
    expect((await call(batch, { method: "GET" })).status).toBe(404)
    vi.stubEnv("VERCEL_ENV", "preview")
    expect((await call(batch, { method: "GET" })).status).toBe(404)
  })
})
