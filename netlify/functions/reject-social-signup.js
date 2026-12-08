/**
 * 이메일 회원가입 없이 소셜 로그인으로 생긴 계정을 삭제한다.
 * POST /api/reject-social-signup
 * Authorization: Bearer <해당 사용자 access token>
 */
'use strict'

const { createClient } = require('@supabase/supabase-js')

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || ''
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || ''

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors },
    body: JSON.stringify(body),
  }
}

function hasEmailSignup(user) {
  const providers = user?.app_metadata?.providers
  if (Array.isArray(providers) && providers.includes('email')) return true
  if (Array.isArray(user?.identities) && user.identities.some((row) => row?.provider === 'email')) return true
  const provider = user?.app_metadata?.provider
  return !provider || provider === 'email'
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: cors, body: '' }
  }
  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'Method not allowed' })
  }
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return json(500, { error: '서버 설정이 부족해요' })
  }

  const header = event.headers?.authorization || event.headers?.Authorization || ''
  const token = header.replace(/^Bearer\s+/i, '').trim()
  if (!token) return json(401, { error: '로그인이 필요해요' })

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: userData, error: userErr } = await userClient.auth.getUser(token)
  const user = userData?.user
  if (userErr || !user?.id) return json(401, { error: '로그인이 필요해요' })
  if (hasEmailSignup(user)) return json(403, { error: '이메일 가입 계정은 삭제하지 않아요' })

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error: delErr } = await admin.auth.admin.deleteUser(user.id)
  if (delErr) {
    console.error('[reject-social-signup]', delErr.message)
    return json(500, { error: '계정 정리에 실패했어요' })
  }
  return json(200, { ok: true })
}
