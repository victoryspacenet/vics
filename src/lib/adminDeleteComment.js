import { supabase } from './supabase'
import { resolveSiteUrl } from './siteApiBase'

/**
 * 관리자 댓글 삭제 (본인 댓글이 아닌 가이드 위반 댓글).
 * Netlify 함수가 없으면(로컬 Vite) RLS 정책으로 폴백한다.
 */
export async function adminDeleteComment(commentId) {
  const id = String(commentId || '').trim()
  if (!id) return { error: '댓글을 찾지 못했어요' }

  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) return { error: '로그인이 필요해요' }

  try {
    const res = await fetch(resolveSiteUrl('/api/admin-delete-comment'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ commentId: id }),
    })
    const json = await res.json().catch(() => null)
    if (res.ok && json?.ok) return { ok: true, deleted: json.deleted }
    if (res.status === 404 || res.status === 0) throw new Error('fallback')
    if (!res.ok && res.status !== 404 && json?.error) {
      if (res.status === 401 || res.status === 403) return { error: json.error }
      if (res.status >= 500) throw new Error('fallback')
      return { error: json.error }
    }
    if (res.ok) return { ok: true }
  } catch {
    /* Vite 전용 개발 서버 등 — RLS 폴백 */
  }

  const { error } = await supabase.from('comments').delete().eq('id', id)
  if (error) return { error: '삭제에 실패했어요. SQL을 실행했는지 확인해 주세요.' }
  return { ok: true }
}
