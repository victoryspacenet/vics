/**
 * 매치업 댓글 좋아요 — Supabase `comment_likes`
 */
import { supabase } from './supabase'

const LIKE_CHUNK = 100

export function isMissingCommentLikesTable(err) {
  const msg = String(err?.message || err || '').toLowerCase()
  return (
    msg.includes('comment_likes') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  )
}

/**
 * @param {string[]} commentIds
 * @param {string | null | undefined} currentUserId
 * @returns {Promise<{ counts: Record<string, number>, likedIds: Set<string>, ready: boolean }>}
 */
export async function fetchCommentLikeState(commentIds, currentUserId) {
  const ids = [...new Set((commentIds || []).filter(Boolean))]
  const counts = {}
  const likedIds = new Set()
  if (ids.length === 0) return { counts, likedIds, ready: true }

  for (let i = 0; i < ids.length; i += LIKE_CHUNK) {
    const chunk = ids.slice(i, i + LIKE_CHUNK)
    const { data, error } = await supabase
      .from('comment_likes')
      .select('comment_id, user_id')
      .in('comment_id', chunk)

    if (error) {
      if (isMissingCommentLikesTable(error)) {
        return { counts: {}, likedIds: new Set(), ready: false }
      }
      throw error
    }

    for (const row of data || []) {
      if (!row?.comment_id) continue
      counts[row.comment_id] = (counts[row.comment_id] || 0) + 1
      if (currentUserId && row.user_id === currentUserId) likedIds.add(row.comment_id)
    }
  }

  return { counts, likedIds, ready: true }
}

/**
 * @param {{ commentId: string, userId: string, liked: boolean }} args
 */
export async function toggleCommentLike({ commentId, userId, liked }) {
  if (!commentId || !userId) {
    return { error: new Error('좋아요를 저장할 수 없어요') }
  }

  if (liked) {
    const { error } = await supabase
      .from('comment_likes')
      .delete()
      .eq('comment_id', commentId)
      .eq('user_id', userId)
    if (error) return { error }
  } else {
    const { error } = await supabase
      .from('comment_likes')
      .insert({ comment_id: commentId, user_id: userId })
    if (error) return { error }
  }

  window.dispatchEvent(new CustomEvent('vics:comment-likes:updated', { detail: { commentId } }))
  return { error: null }
}

/**
 * 한 진영 댓글이 2개 이상이고, 그중 좋아요가 1개 이상인 댓글이 있을 때 좋아요 1위를 고른다.
 * 좋아요가 하나도 없으면 고정하지 않는다.
 * 좋아요 수가 같으면 tiedIds 기준으로 한 번만 무작위로 고르고, 동점 구성이 같으면 그 선택을 유지한다.
 * @param {object[]} comments
 * @param {'left' | 'right'} side
 * @param {Record<string, number>} likeCounts
 * @param {{ current: Record<string, { key: string, id: string }> }} tieRef
 */
export function pickFactionTopLikedComment(comments, side, likeCounts, tieRef) {
  const pool = (comments || []).filter((comment) => comment?.vote_side === side)
  if (pool.length < 2) return null

  let max = 0
  for (const comment of pool) {
    max = Math.max(max, likeCounts?.[comment.id] || 0)
  }
  if (max < 1) return null

  const tied = pool.filter((comment) => (likeCounts?.[comment.id] || 0) === max)
  if (tied.length === 1) {
    if (tieRef?.current) tieRef.current[side] = { key: tied[0].id, id: tied[0].id }
    return tied[0]
  }

  const key = tied.map((comment) => comment.id).sort().join(',')
  const prev = tieRef?.current?.[side]
  if (prev?.key === key) {
    const kept = tied.find((comment) => comment.id === prev.id)
    if (kept) return kept
  }

  const chosen = tied[Math.floor(Math.random() * tied.length)]
  if (tieRef?.current) tieRef.current[side] = { key, id: chosen.id }
  return chosen
}
