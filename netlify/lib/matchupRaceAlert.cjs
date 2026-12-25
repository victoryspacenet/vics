'use strict'

const fcm = require('./fcmCore.cjs')

const CLOSE_MIN_VOTES = 6
const CLOSE_MAX_DIFF = 2
const REVERSAL_COOLDOWN_MS = 5 * 60 * 1000

function leaderOf(left, right) {
  if (left > right) return 'left'
  if (right > left) return 'right'
  return 'tie'
}

function isCloseRace(left, right) {
  const total = left + right
  return total >= CLOSE_MIN_VOTES && left > 0 && right > 0 && Math.abs(left - right) <= CLOSE_MAX_DIFF
}

/**
 * 한 표가 들어간 뒤의 역전·접전 여부.
 * 역전은 한 표로 선두가 바로 뒤집히지 않으므로, 동점을 지나 반대쪽이 다시 앞설 때 잡는다.
 */
function detectRaceChange({ beforeLeft, beforeRight, afterLeft, afterRight, lastLeader, closeActive }) {
  const beforeLeader = leaderOf(beforeLeft, beforeRight)
  const afterLeader = leaderOf(afterLeft, afterRight)
  const remembered = lastLeader || (beforeLeader === 'tie' ? null : beforeLeader)
  const reversal = afterLeader !== 'tie' && Boolean(remembered) && remembered !== afterLeader
  const closeNow = isCloseRace(afterLeft, afterRight)
  const becameClose = !closeActive && closeNow
  const nextLeader = afterLeader === 'tie' ? remembered : afterLeader
  return { reversal, becameClose, closeNow, nextLeader }
}

function siteOrigin() {
  const raw = String(process.env.VITE_SITE_ORIGIN || process.env.URL || 'https://www.victoryspace.net').trim()
  return raw.replace(/\/$/, '') || 'https://www.victoryspace.net'
}

async function sendResendEmail({ to, subject, text }) {
  const resendKey = process.env.RESEND_API_KEY || ''
  const resendFrom = process.env.RESEND_FROM || ''
  if (!resendKey || !resendFrom || !to) return { skipped: 'resend' }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: resendFrom, to: [to], subject, text }),
  })
  if (!r.ok) {
    const errText = await r.text().catch(() => '')
    console.warn('[raceAlert] Resend:', r.status, errText)
    return { ok: false }
  }
  return { ok: true }
}

function shouldSendRaceEmail(emailSentAt) {
  return !emailSentAt
}

async function loadRaceState(svc, matchupId) {
  const { data, error } = await svc
    .from('matchup_race_alert_state')
    .select('last_leader, close_active, last_reversal_at, email_sent_at')
    .eq('matchup_id', matchupId)
    .maybeSingle()
  if (error) {
    if (/email_sent_at/i.test(error.message || '')) {
      const fallback = await svc
        .from('matchup_race_alert_state')
        .select('last_leader, close_active, last_reversal_at')
        .eq('matchup_id', matchupId)
        .maybeSingle()
      if (fallback.error) throw fallback.error
      return fallback.data
    }
    throw error
  }
  return data
}

async function saveRaceState(svc, matchupId, patch) {
  const row = {
    matchup_id: matchupId,
    last_leader: patch.last_leader,
    close_active: patch.close_active,
    last_reversal_at: patch.last_reversal_at,
    updated_at: new Date().toISOString(),
  }
  if (patch.email_sent_at !== undefined) row.email_sent_at = patch.email_sent_at
  const { error } = await svc.from('matchup_race_alert_state').upsert(row)
  if (error) {
    if (patch.email_sent_at !== undefined && /email_sent_at/i.test(error.message || '')) {
      delete row.email_sent_at
      const retry = await svc.from('matchup_race_alert_state').upsert(row)
      if (retry.error) throw retry.error
      return
    }
    throw error
  }
}

async function userIdsWithPushToken(svc, userIds) {
  if (!userIds.length) return new Set()
  const { data, error } = await svc
    .from('push_device_tokens')
    .select('user_id')
    .in('user_id', userIds)
  if (error) throw error
  return new Set((data || []).map((row) => row.user_id).filter(Boolean))
}

async function notifyParticipants(svc, { matchup, voterUserId, kind, title, body, sendEmail = true }) {
  const targets = [matchup.user_id, matchup.right_user_id]
    .filter((id) => id && id !== voterUserId)
  const unique = [...new Set(targets)]
  if (!unique.length) return { emailed: false }

  const { data: profiles, error } = await svc
    .from('profiles')
    .select('id, email, is_bot')
    .in('id', unique)
  if (error) throw error

  const humans = (profiles || []).filter((row) => row && row.is_bot !== true)
  if (!humans.length) return { emailed: false }

  const rows = humans.map((row) => ({
    user_id: row.id,
    type: kind,
    title,
    body,
    related_matchup_id: matchup.id,
  }))
  const { error: insertError } = await svc.from('notifications').insert(rows)
  if (insertError) throw insertError

  const humanIds = humans.map((row) => row.id)
  const pushed = fcm.isFcmConfigured() ? await userIdsWithPushToken(svc, humanIds) : new Set()
  if (pushed.size) {
    await fcm.sendMulticastToUserIds(svc, [...pushed], {
      title,
      body,
      data: {
        type: kind,
        route: `/matchup/${matchup.id}`,
        matchup_id: String(matchup.id),
      },
    })
  }

  if (!sendEmail) return { emailed: false }

  const link = `${siteOrigin()}/matchup/${matchup.id}`
  let emailed = false
  for (const row of humans) {
    if (pushed.has(row.id)) continue
    const email = String(row.email || '').trim()
    if (!email) continue
    const mailed = await sendResendEmail({
      to: email,
      subject: `[빅스] ${title}`,
      text: `${body}\n\n${link}`,
    })
    if (mailed?.ok) emailed = true
  }
  return { emailed }
}

/**
 * 투표가 저장된 뒤 호출한다. 표 저장 실패와 분리되어, 여기서 실패해도 투표는 유지된다.
 * @param {import('@supabase/supabase-js').SupabaseClient} svc
 */
async function notifyRaceAfterVote(svc, { matchupId, voterUserId, beforeLeft, beforeRight }) {
  if (!svc || !matchupId) return

  const { data: matchup, error } = await svc
    .from('matchups')
    .select('id, title, user_id, right_user_id, left_votes, right_votes, status, right_type')
    .eq('id', matchupId)
    .maybeSingle()
  if (error) throw error
  if (!matchup || matchup.right_type == null || matchup.status !== 'active') return

  const afterLeft = Number(matchup.left_votes) || 0
  const afterRight = Number(matchup.right_votes) || 0
  const state = (await loadRaceState(svc, matchupId)) || {
    last_leader: null,
    close_active: false,
    last_reversal_at: null,
    email_sent_at: null,
  }

  const detected = detectRaceChange({
    beforeLeft: Number(beforeLeft) || 0,
    beforeRight: Number(beforeRight) || 0,
    afterLeft,
    afterRight,
    lastLeader: state.last_leader,
    closeActive: Boolean(state.close_active),
  })

  const titleShort = String(matchup.title || '매치업').slice(0, 40)
  let sentReversal = false
  let emailSentAt = state.email_sent_at || null
  const lastReversalMs = state.last_reversal_at ? new Date(state.last_reversal_at).getTime() : 0
  const reversalCooling = lastReversalMs && Date.now() - lastReversalMs < REVERSAL_COOLDOWN_MS
  const sendEmail = shouldSendRaceEmail(emailSentAt)

  if (detected.reversal && !reversalCooling) {
    const notified = await notifyParticipants(svc, {
      matchup,
      voterUserId,
      kind: 'race_reversal',
      title: '역전이 일어났어요',
      body: `"${titleShort}"에서 앞서던 쪽이 바뀌었어요.`,
      sendEmail,
    })
    sentReversal = true
    if (notified?.emailed) emailSentAt = new Date().toISOString()
  } else if (detected.becameClose && !detected.reversal) {
    const notified = await notifyParticipants(svc, {
      matchup,
      voterUserId,
      kind: 'race_close',
      title: '접전이 시작됐어요',
      body: `"${titleShort}" 매치업이 접전이에요. 한 표가 결과를 바꿀 수 있어요.`,
      sendEmail,
    })
    if (notified?.emailed) emailSentAt = new Date().toISOString()
  }

  await saveRaceState(svc, matchupId, {
    last_leader: detected.nextLeader,
    close_active: detected.closeNow,
    last_reversal_at: sentReversal ? new Date().toISOString() : state.last_reversal_at,
    email_sent_at: emailSentAt,
  })
}

module.exports = {
  CLOSE_MIN_VOTES,
  CLOSE_MAX_DIFF,
  leaderOf,
  isCloseRace,
  detectRaceChange,
  shouldSendRaceEmail,
  notifyRaceAfterVote,
}
