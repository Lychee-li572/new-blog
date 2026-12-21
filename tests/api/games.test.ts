import { afterEach, describe, expect, it, vi } from "vitest"
import { fetchGameHighestScores, fetchGameLeaderboard, submitGameScore } from "@/api/games"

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

describe("游戏排行榜接口封装", () => {
  it("获取单游戏排行榜并编码 slug", async () => {
    const rows = [{ gameSlug: "snake", rank: 1, username: "Alice", score: 100, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }]
    const fetchMock = vi.fn().mockResolvedValue(response({ rows }))
    vi.stubGlobal("fetch", fetchMock)

    expect(await fetchGameLeaderboard("中文 游戏")).toEqual(rows)
    expect(fetchMock).toHaveBeenCalledWith("/api/games?slug=%E4%B8%AD%E6%96%87%20%E6%B8%B8%E6%88%8F", {
      cache: "no-store",
      credentials: "same-origin",
    })
  })

  it("批量获取最高分", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ scores: { "2048": 4440, tetris: 40210, snake: 150 } }))
    vi.stubGlobal("fetch", fetchMock)
    expect(await fetchGameHighestScores()).toEqual({ "2048": 4440, tetris: 40210, snake: 150 })
    expect(fetchMock).toHaveBeenCalledWith("/api/games", {
      cache: "no-store",
      credentials: "same-origin",
    })
  })

  it("提交成绩使用 JSON 与游戏请求头", async () => {
    const rows = [{ gameSlug: "snake", rank: 1, username: "Bob", score: 200, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }]
    const fetchMock = vi.fn().mockResolvedValue(response({ rows }))
    vi.stubGlobal("fetch", fetchMock)

    const result = await submitGameScore({ gameSlug: "snake", username: "Bob", score: 200 })

    expect(result).toEqual(rows)
    expect(fetchMock).toHaveBeenCalledWith("/api/games", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Blog-Game": "1",
      },
      body: JSON.stringify({ gameSlug: "snake", username: "Bob", score: 200 }),
    })
  })

  it("成绩提交错误转换为 ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ error: "username_too_long" }, 400)))

    await expect(submitGameScore({ gameSlug: "snake", username: "x", score: 1 })).rejects.toMatchObject({
      status: 400,
      code: "username_too_long",
    })
  })
})
