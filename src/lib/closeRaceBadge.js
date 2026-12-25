/**
 * 매치업 카드 박빙 뱃지.
 * 화면에 보이는 득표율이 45% vs 55% 이내(양쪽 모두 45~55%)일 때만 표시한다.
 * 표 차이는 카드에 찍히는 표시 표 수를 따른다.
 */
import { displayVoteCounts } from './displayVoteCount'
import { isMatchupVotingFinalized } from './matchupResultPoints'

export const CLOSE_RACE_MIN_PCT = 45
export const CLOSE_RACE_MAX_PCT = 55
/** 이 표 차이 이하면 '단 N표 차!'로 더 급하게 보여 준다. */
export const CLOSE_RACE_GAP_BADGE_MAX = 5

function rawVoteInt(value) {
  const n = Math.floor(Number(value) || 0)
  return n > 0 ? n : 0
}

/**
 * @param {{ id?: string, right_type?: unknown, left_votes?: number, right_votes?: number, total_votes?: number, expires_at?: string, status?: string, challenger_forfeit_at?: string }} matchup
 * @returns {{ label: string, kind: 'gap' | 'close', leftPct: number, rightPct: number, gap: number } | null}
 */
export function getCloseRaceBadge(matchup) {
  if (!matchup || matchup.right_type == null) return null
  if (isMatchupVotingFinalized(matchup)) return null

  const leftRaw = rawVoteInt(matchup.left_votes)
  const rightRaw = rawVoteInt(matchup.right_votes)
  if (leftRaw <= 0 || rightRaw <= 0) return null

  const { left, right, leftPct, rightPct } = displayVoteCounts(matchup)
  const low = Math.min(leftPct, rightPct)
  const high = Math.max(leftPct, rightPct)
  if (low < CLOSE_RACE_MIN_PCT || high > CLOSE_RACE_MAX_PCT) return null

  const gap = Math.abs(left - right)
  if (gap > 0 && gap <= CLOSE_RACE_GAP_BADGE_MAX) {
    return { label: `단 ${gap}표 차!`, kind: 'gap', leftPct, rightPct, gap }
  }
  return { label: '🔥 박빙 대결', kind: 'close', leftPct, rightPct, gap }
}
