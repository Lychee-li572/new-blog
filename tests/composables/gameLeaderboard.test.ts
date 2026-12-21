import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({
  fetchGameHighestScores: vi.fn(),
  fetchGameLeaderboard: vi.fn(),
  submitGameScore: vi.fn(),
}))

vi.mock("@/api/games", () => api)

import { useGameLeaderboard } from "@/features/games/composables/useGameLeaderboard"

const row = {
  gameSlug: "snake",
  rank: 1,
  username: "Alice",
  score: 100,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
}

describe("useGameLeaderboard", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("加载排行榜并暴露加载状态", async () => {
    api.fetchGameLeaderboard.mockResolvedValue([row])
    const { topScores, loading, error, fetchTopScores } = useGameLeaderboard()

    const pending = fetchTopScores("snake")
    expect(loading.value).toBe(true)
    await expect(pending).resolves.toEqual([row])
    expect(loading.value).toBe(false)
    expect(error.value).toBeNull()
    expect(topScores.value).toEqual([row])
  })

  it("查询失败时清空榜单并记录可读错误", async () => {
    api.fetchGameLeaderboard.mockRejectedValue(Object.assign(new Error("offline"), { status: 0, code: "network_error" }))
    const { topScores, error, fetchTopScores } = useGameLeaderboard()
    // apiErrorMessage 只识别 ApiError 实例，这里验证普通的操作失败兜底
    const rows = await fetchTopScores("snake")
    expect(rows).toEqual([])
    expect(topScores.value).toEqual([])
    expect(error.value).toBe("操作失败，请稍后重试")
  })

  it("批量最高分只返回请求的游戏，异常时兜底为 0", async () => {
    api.fetchGameHighestScores.mockResolvedValue({ "2048": 4440, tetris: 40210, snake: 150 })
    const { fetchHighestScores } = useGameLeaderboard()
    expect(await fetchHighestScores(["snake", "2048"])).toEqual({ snake: 150, "2048": 4440 })

    api.fetchGameHighestScores.mockRejectedValue(new Error("offline"))
    expect(await fetchHighestScores(["snake", "tetris"])).toEqual({ snake: 0, tetris: 0 })
  })

  it("提交成绩更新榜单并重置提交状态", async () => {
    const updated = { ...row, username: "Bob", score: 200 }
    api.submitGameScore.mockResolvedValue([updated])
    const { topScores, submitting, error, submitScore } = useGameLeaderboard()

    const pending = submitScore({ gameSlug: "snake", username: "Bob", score: 200 })
    expect(submitting.value).toBe(true)
    await expect(pending).resolves.toEqual([updated])
    expect(submitting.value).toBe(false)
    expect(error.value).toBeNull()
    expect(topScores.value).toEqual([updated])
    expect(api.submitGameScore).toHaveBeenCalledWith({ gameSlug: "snake", username: "Bob", score: 200 })
  })

  it("提交失败返回 null 并保留错误", async () => {
    api.submitGameScore.mockRejectedValue(Object.assign(new Error("too long"), { status: 400, code: "username_too_long" }))
    const { submitting, submitScore } = useGameLeaderboard()
    await expect(submitScore({ gameSlug: "snake", username: "x".repeat(17), score: 1 })).resolves.toBeNull()
    expect(submitting.value).toBe(false)
  })
})
