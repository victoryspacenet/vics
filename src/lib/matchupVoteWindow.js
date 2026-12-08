import { supabase } from './supabase'

/** 화면의 선택값은 24시간 또는 48시간뿐이다. */
export function normalizeVoteHours(hours) {
  const n = Number(hours)
  if (!Number.isFinite(n)) return 24
  return n >= 36 ? 48 : 24
}

/**
 * 생성 시각(서버)과 마감 시각(기기)의 시차 때문에
 * 45~46시간, 21~22시간처럼 줄어든 값을 24 또는 48로 되돌린다.
 */
export function snapVoteHours(createdAt, expiresAt) {
  const start = new Date(createdAt).getTime()
  const end = new Date(expiresAt).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 24
  return normalizeVoteHours((end - start) / 3600000)
}

export function voteDeadlineIso(startMs, hours) {
  return new Date(startMs + normalizeVoteHours(hours) * 3600000).toISOString()
}

/** 생성 직후: expires_at = created_at + 24h 또는 48h. 데이터베이스 시각이 있으면 그 시각으로 덮어쓴다. */
export async function anchorCreatedVoteWindow(matchupId, hours, createdAt) {
  const voteHours = normalizeVoteHours(hours)
  const fallback = createdAt ? voteDeadlineIso(new Date(createdAt).getTime(), voteHours) : null
  if (fallback) {
    const { error } = await supabase.from('matchups').update({ expires_at: fallback }).eq('id', matchupId)
    if (error) console.warn('[matchupVoteWindow] anchor fallback:', error.message)
  }
  const { data, error } = await supabase.rpc('anchor_matchup_vote_window', {
    p_matchup_id: matchupId,
    p_hours: voteHours,
  })
  if (error) {
    console.warn('[matchupVoteWindow] anchor rpc:', error.message)
    return fallback
  }
  return typeof data === 'string' ? data : fallback
}

/** 양쪽이 모두 올라온 시각부터 24h 또는 48h. */
export async function openMatchupVoteWindow(matchupId, hours) {
  const voteHours = normalizeVoteHours(hours)
  const { data, error } = await supabase.rpc('open_matchup_vote_window', {
    p_matchup_id: matchupId,
    p_hours: voteHours,
  })
  if (error) {
    console.warn('[matchupVoteWindow] open rpc:', error.message)
    return null
  }
  return typeof data === 'string' ? data : null
}
