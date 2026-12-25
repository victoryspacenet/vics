/**
 * 한국시간 오전 9시 이후, 회원에게 일정·혜택 브리핑(앱 알림 + 이메일)을 보낸다.
 * 봇은 제외. 앱 스토어 푸시 대신 Resend 메일을 쓴다.
 */
import {
  HIGHLIGHTS_TYPE,
  buildHighlightsCopy,
  buildHighlightsEmailText,
  highlightsSlotIsOpen,
  kstDateKey,
} from '../../src/lib/highlightsCopy.js'

export const PAGE_SIZE = 40

function siteOrigin() {
  const raw = String(process.env.VITE_SITE_ORIGIN || process.env.URL || 'https://www.victoryspace.net').trim()
  return raw.replace(/\/$/, '') || 'https://www.victoryspace.net'
}

export async function sendResendEmail({ to, subject, text }) {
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
    console.warn('[highlights-digest] Resend:', r.status, errText)
    return { ok: false }
  }
  return { ok: true }
}

function isHumanProfile(row) {
  return Boolean(row?.id) && row.is_bot !== true
}

function missingRelation(error) {
  const msg = String(error?.message || '')
  const code = String(error?.code || '')
  return code === '42P01' || /does not exist|schema cache/i.test(msg)
}

async function loadRun(svc, slotKey) {
  const { data, error } = await svc
    .from('highlights_digest_runs')
    .select('slot_key, cursor_user_id, notif_count, email_count, done, skipped')
    .eq('slot_key', slotKey)
    .maybeSingle()
  if (error) {
    if (missingRelation(error)) return { missingTable: true }
    throw error
  }
  return data
}

async function saveRun(svc, row) {
  const { error } = await svc.from('highlights_digest_runs').upsert({
    ...row,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

async function alreadySentIds(svc, slotKey, userIds) {
  if (!userIds.length) return new Set()
  const { data, error } = await svc
    .from('highlights_digest_recipients')
    .select('user_id')
    .eq('slot_key', slotKey)
    .in('user_id', userIds)
  if (error) {
    if (missingRelation(error)) return new Set()
    throw error
  }
  return new Set((data || []).map((r) => r.user_id))
}

async function loadEmailPrefs(svc, userIds) {
  const map = new Map()
  if (!userIds.length) return map
  const { data, error } = await svc
    .from('highlights_email_prefs')
    .select('user_id, email_enabled')
    .in('user_id', userIds)
  if (error) {
    if (missingRelation(error)) return map
    throw error
  }
  for (const row of data || []) map.set(row.user_id, row.email_enabled !== false)
  return map
}

async function loadAttendanceSet(svc, userIds, kstKey) {
  const set = new Set()
  if (!userIds.length) return set
  const { data, error } = await svc
    .from('attendances')
    .select('user_id')
    .eq('checked_at', kstKey)
    .in('user_id', userIds)
  if (error) return set
  for (const row of data || []) set.add(row.user_id)
  return set
}

async function loadEndingByUser(svc, userIds, now) {
  const map = new Map()
  if (!userIds.length) return map
  const until = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await svc
    .from('matchups')
    .select('id, title, user_id, right_user_id, expires_at')
    .eq('status', 'active')
    .not('right_type', 'is', null)
    .gt('expires_at', now.toISOString())
    .lte('expires_at', until)
    .or(`user_id.in.(${userIds.join(',')}),right_user_id.in.(${userIds.join(',')})`)
  if (error) return map
  const idSet = new Set(userIds)
  for (const row of data || []) {
    const title = String(row.title || '').trim()
    for (const uid of [row.user_id, row.right_user_id]) {
      if (!idSet.has(uid)) continue
      const prev = map.get(uid) || []
      prev.push(title)
      map.set(uid, prev)
    }
  }
  return map
}

async function pageHumans(svc, cursorUserId, limit) {
  let q = svc
    .from('profiles')
    .select('id, email, is_bot')
    .order('id', { ascending: true })
    .limit(limit)
  if (cursorUserId) q = q.gt('id', cursorUserId)
  const { data, error } = await q
  if (error) throw error
  const rows = data || []
  return { rows, humans: rows.filter(isHumanProfile) }
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} svc
 * @param {Date} [now]
 * @param {{ sendEmail?: typeof sendResendEmail, pageSize?: number }} [opts]
 */
export async function publishHighlightsDigest(svc, now = new Date(), opts = {}) {
  const sendEmail = opts.sendEmail || sendResendEmail
  const pageSize = opts.pageSize || PAGE_SIZE
  const slotKey = kstDateKey(now)

  if (!highlightsSlotIsOpen(now)) {
    return { slotKey, skipped: 'before_kst_09' }
  }

  const existing = await loadRun(svc, slotKey)
  if (existing?.missingTable) {
    return { slotKey, skipped: 'table_missing' }
  }
  if (existing?.done) {
    return { slotKey, skipped: 'already_done', notifCount: existing.notif_count, emailCount: existing.email_count }
  }

  const cursor = existing?.cursor_user_id || null
  const { rows, humans } = await pageHumans(svc, cursor, pageSize)
  if (!rows.length) {
    await saveRun(svc, {
      slot_key: slotKey,
      cursor_user_id: cursor,
      notif_count: existing?.notif_count || 0,
      email_count: existing?.email_count || 0,
      done: true,
      skipped: null,
    })
    return {
      slotKey,
      done: true,
      processed: 0,
      notifCount: existing?.notif_count || 0,
      emailCount: existing?.email_count || 0,
    }
  }

  const ids = humans.map((h) => h.id)
  const sent = await alreadySentIds(svc, slotKey, ids)
  const prefs = await loadEmailPrefs(svc, ids)
  const attended = await loadAttendanceSet(svc, ids, slotKey)
  const endingMap = await loadEndingByUser(svc, ids, now)
  const origin = siteOrigin()

  let notifCount = existing?.notif_count || 0
  let emailCount = existing?.email_count || 0
  const recipientRows = []
  const notifRows = []

  for (const human of humans) {
    if (sent.has(human.id)) continue
    const endingTitles = endingMap.get(human.id) || []
    const copy = buildHighlightsCopy({
      endingCount: endingTitles.length,
      attendanceDue: !attended.has(human.id),
    })
    notifRows.push({
      user_id: human.id,
      type: HIGHLIGHTS_TYPE,
      title: copy.title,
      body: copy.body,
      payload: {
        slotKey,
        endingCount: endingTitles.length,
        attendanceDue: !attended.has(human.id),
        route: !attended.has(human.id) ? '/mypage' : '/matchups',
      },
      is_read: false,
    })
    recipientRows.push({
      slot_key: slotKey,
      user_id: human.id,
      emailed: false,
    })
    human._copy = copy
    human._endingTitles = endingTitles
  }

  if (notifRows.length) {
    const { error: insertErr } = await svc.from('notifications').insert(notifRows)
    if (insertErr) {
      if (/highlights|type/i.test(insertErr.message || '')) {
        return { slotKey, skipped: 'notifications_type' }
      }
      throw insertErr
    }
    notifCount += notifRows.length
  }

  if (recipientRows.length) {
    const { error: recErr } = await svc.from('highlights_digest_recipients').upsert(recipientRows)
    if (recErr && !missingRelation(recErr)) throw recErr
  }

  for (const human of humans) {
    if (sent.has(human.id) || !human._copy) continue
    const wantEmail = prefs.get(human.id) !== false
    const email = String(human.email || '').trim()
    if (!wantEmail || !email) continue
    const text = buildHighlightsEmailText({
      siteOrigin: origin,
      copy: human._copy,
      endingTitles: human._endingTitles,
    })
    const mailed = await sendEmail({
      to: email,
      subject: human._copy.emailSubject,
      text,
    })
    if (mailed?.ok) {
      emailCount += 1
      await svc
        .from('highlights_digest_recipients')
        .update({ emailed: true })
        .eq('slot_key', slotKey)
        .eq('user_id', human.id)
    }
  }

  const lastId = rows[rows.length - 1].id
  const done = rows.length < pageSize
  await saveRun(svc, {
    slot_key: slotKey,
    cursor_user_id: lastId,
    notif_count: notifCount,
    email_count: emailCount,
    done,
    skipped: null,
  })

  return {
    slotKey,
    processed: humans.length,
    newNotifs: notifRows.length,
    notifCount,
    emailCount,
    done,
  }
}

export { highlightsSlotIsOpen, kstDateKey, buildHighlightsCopy }
