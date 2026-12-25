/**
 * POST /.netlify/functions/admin-delete-comment
 * 관리자만 다른 유저 댓글(답글 포함)을 삭제한다.
 * Authorization: Bearer <access_token>
 * Body: { commentId: string }
 */
const { createClient } = require('@supabase/supabase-js')
const { withIpRateLimit } = require('../lib/rateLimitMiddleware.cjs')
const { collectCommentIdsToDelete } = require('../lib/commentDeleteTree.cjs')

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || ''
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || ''
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  }
}

function parseEmailList(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

function isEnvStaff(email) {
  const value = String(email || '').trim().toLowerCase()
  if (!value) return false
  const list = [
    ...parseEmailList(process.env.VITE_ADMIN_EMAILS || process.env.ADMIN_EMAILS || ''),
    ...parseEmailList(process.env.VITE_OPERATOR_EMAILS || process.env.OPERATOR_EMAILS || ''),
  ]
  return list.includes(value)
}

exports.handler = withIpRateLimit(async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(204, {})
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' })

  const authHeader = event.headers.authorization || event.headers.Authorization
  const token = authHeader?.replace(/^Bearer\s+/i, '')
  if (!token) return json(401, { error: '로그인이 필요해요' })

  let body
  try {
    body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body || {}
  } catch {
    return json(400, { error: '잘못된 요청이에요' })
  }

  const commentId = String(body.commentId || '').trim()
  if (!commentId) return json(400, { error: 'commentId가 필요해요' })

  if (!supabaseUrl || !supabaseAnonKey) {
    return json(500, { error: '서버 설정이 없어요' })
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: { user }, error: authError } = await userClient.auth.getUser(token)
  if (authError || !user) return json(401, { error: '로그인이 필요해요' })

  const svc = serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
    : null
  if (!svc) return json(500, { error: '서버 설정이 없어요' })

  let staff = isEnvStaff(user.email)
  if (!staff) {
    const { data: profile } = await svc
      .from('profiles')
      .select('email')
      .eq('id', user.id)
      .maybeSingle()
    const email = String(profile?.email || user.email || '').trim().toLowerCase()
    if (email) {
      const { data: op } = await svc
        .from('admin_operators')
        .select('id')
        .eq('status', 'active')
        .ilike('email', email)
        .maybeSingle()
      staff = Boolean(op?.id)
    }
  }
  if (!staff) return json(403, { error: '관리자만 삭제할 수 있어요' })

  const { data: target, error: targetErr } = await svc
    .from('comments')
    .select('id, matchup_id')
    .eq('id', commentId)
    .maybeSingle()
  if (targetErr) return json(500, { error: '댓글을 찾지 못했어요' })
  if (!target) return json(404, { error: '이미 없는 댓글이에요' })

  const { data: siblings, error: listErr } = await svc
    .from('comments')
    .select('id, parent_id')
    .eq('matchup_id', target.matchup_id)
  if (listErr) return json(500, { error: '댓글을 찾지 못했어요' })

  const ids = collectCommentIdsToDelete(siblings || [], commentId)
  if (!ids.length) return json(404, { error: '이미 없는 댓글이에요' })

  const { error: delErr } = await svc.from('comments').delete().in('id', ids)
  if (delErr) {
    console.warn('[admin-delete-comment]', delErr.message)
    return json(500, { error: '삭제에 실패했어요' })
  }

  return json(200, { ok: true, deleted: ids.length })
})
