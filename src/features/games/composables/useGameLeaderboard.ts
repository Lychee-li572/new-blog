import { ref } from "vue"
import { apiErrorMessage } from "@/api/client"
import {
  fetchGameHighestScores,
  fetchGameLeaderboard,
  submitGameScore,
  type GameLeaderboardRow,
  type SubmitGameScorePayload,
} from "@/api/games"

export type { GameLeaderboardRow, SubmitGameScorePayload } from "@/api/games"

export function useGameLeaderboard() {
  const topScores = ref<GameLeaderboardRow[]>([])
  const loading = ref(false)
  const submitting = ref(false)
  const error = ref<string | null>(null)

  async function fetchTopScores(gameSlug: string) {
    loading.value = true
    error.value = null

    try {
      topScores.value = await fetchGameLeaderboard(gameSlug)
    } catch (err) {
      error.value = apiErrorMessage(err)
      topScores.value = []
    } finally {
      loading.value = false
    }
    return topScores.value
  }

  async function fetchHighestScores(gameSlugs: string[]) {
    const results: Record<string, number> = {}
    try {
      const scores = await fetchGameHighestScores()
      for (const slug of gameSlugs) results[slug] = Number(scores[slug] ?? 0)
    } catch {
      for (const slug of gameSlugs) results[slug] = 0
    }
    return results
  }

  async function submitScore(payload: SubmitGameScorePayload) {
    submitting.value = true
    error.value = null

    try {
      topScores.value = await submitGameScore(payload)
      return topScores.value
    } catch (err) {
      error.value = apiErrorMessage(err)
      return null
    } finally {
      submitting.value = false
    }
  }

  return {
    topScores,
    loading,
    submitting,
    error,
    fetchTopScores,
    fetchHighestScores,
    submitScore,
  }
}
