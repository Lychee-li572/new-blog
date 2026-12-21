import { gameRequest, requestJson } from "./client"

export interface GameLeaderboardRow {
  gameSlug: string
  rank: number
  username: string
  score: number
  createdAt: string
  updatedAt: string
}

export interface SubmitGameScorePayload {
  gameSlug: string
  score: number
  username: string
}

export async function fetchGameLeaderboard(gameSlug: string): Promise<GameLeaderboardRow[]> {
  const result = await requestJson<{ rows: GameLeaderboardRow[] }>(
    `/api/games/${encodeURIComponent(gameSlug)}/leaderboard`,
  )
  return result.rows
}

export async function fetchGameHighestScores(): Promise<Record<string, number>> {
  const result = await requestJson<{ scores: Record<string, number> }>("/api/games/scores")
  return result.scores
}

export async function submitGameScore(payload: SubmitGameScorePayload): Promise<GameLeaderboardRow[]> {
  const result = await gameRequest<{ rows: GameLeaderboardRow[] }>(
    `/api/games/${encodeURIComponent(payload.gameSlug)}/scores`,
    { username: payload.username, score: payload.score },
  )
  return result.rows
}
