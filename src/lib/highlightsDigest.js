import { supabase } from './supabase'
import { HIGHLIGHTS_SHORTCUTS, kstDateKey } from './highlightsCopy'

function dispatchUpdated() {
  try {
    window.dispatchEvent(new CustomEvent('vics:notifications:updated'))
  } catch {
    void 0
  }
}

/**
 * 알림 패널용 스냅샷 — 출석·마감 임박. 테이블이 없으면 빈 값.
 */
export async function fetchHighlightsSnapshot(userId) {
  if (!userId) {
    return { attendanceDue: false, endingCount: 0, shortcuts: HIGHLIGHTS_SHORTCUTS }
  }
  const now = new Date()
  const key = kstDateKey(now)
  const until = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()

  let attendanceDue = true
  try {
    const { data, error } = await supabase
      .from('attendances')
      .select('user_id')
      .eq('user_id', userId)
      .eq('checked_at', key)
      .maybeSingle()
    if (error) throw error
    attendanceDue = !data
  } catch {
    attendanceDue = false
  }

  let endingCount = 0
  try {
    const { data, error } = await supabase
      .from('matchups')
      .select('id')
      .eq('status', 'active')
      .not('right_type', 'is', null)
      .gt('expires_at', now.toISOString())
      .lte('expires_at', until)
      .or(`user_id.eq.${userId},right_user_id.eq.${userId}`)
    if (error) throw error
    endingCount = (data || []).length
  } catch {
    endingCount = 0
  }

  return { attendanceDue, endingCount, shortcuts: HIGHLIGHTS_SHORTCUTS }
}

export async function fetchHighlightsEmailPref(userId) {
  if (!userId) return { emailEnabled: true, loaded: false }
  try {
    const { data, error } = await supabase
      .from('highlights_email_prefs')
      .select('email_enabled')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw error
    if (!data) return { emailEnabled: true, loaded: true }
    return { emailEnabled: data.email_enabled !== false, loaded: true }
  } catch {
    return { emailEnabled: true, loaded: false }
  }
}

export async function saveHighlightsEmailPref(userId, emailEnabled) {
  if (!userId) return { error: new Error('로그인이 필요해요') }
  const { error } = await supabase.from('highlights_email_prefs').upsert({
    user_id: userId,
    email_enabled: Boolean(emailEnabled),
    updated_at: new Date().toISOString(),
  })
  if (!error) dispatchUpdated()
  return { error }
}
