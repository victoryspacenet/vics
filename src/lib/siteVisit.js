import { supabase } from './supabase'

const COOKIE = 'vics_vid'
const COOKIE_MAX_AGE = 60 * 60 * 24 * 400

function isReloadNavigation() {
  try {
    const nav = performance.getEntriesByType('navigation')[0]
    return nav?.type === 'reload'
  } catch {
    return false
  }
}

function readVisitorId() {
  const match = document.cookie.match(/(?:^|; )vics_vid=([0-9a-f-]{36})/i)
  return match ? match[1].toLowerCase() : ''
}

function ensureVisitorId() {
  const existing = readVisitorId()
  if (existing) return existing
  const id = crypto.randomUUID()
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${COOKIE}=${id}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${secure}`
  return id
}

/** 문서에 처음 들어온 접속만 기록한다. 같은 탭 새로고침은 제외한다. */
export function recordSiteVisit() {
  if (typeof window === 'undefined') return
  if (window.__vicsVisitRecorded) return
  if (isReloadNavigation()) return
  window.__vicsVisitRecorded = true

  let visitorKey = ''
  try {
    visitorKey = ensureVisitorId()
  } catch {
    return
  }
  if (!visitorKey) return

  void supabase.rpc('record_site_visit', { p_visitor_key: visitorKey }).then(({ error }) => {
    if (error) console.warn('[siteVisit] record:', error.message)
  })
}

/**
 * 관리자 대시보드 실시간 현황.
 * @returns {Promise<{ dailyVisitors: number, monthlyVisitors: number, dailyPageviews: number, monthlyPageviews: number } | null>}
 */
export async function fetchAdminVisitorStats() {
  try {
    const { data, error } = await supabase.rpc('get_admin_visitor_stats')
    if (error) throw error
    const row = data && typeof data === 'object' ? data : {}
    const num = (key) => {
      const value = Number(row[key])
      return Number.isFinite(value) ? value : 0
    }
    return {
      dailyVisitors: num('daily_visitors'),
      monthlyVisitors: num('monthly_visitors'),
      dailyPageviews: num('daily_pageviews'),
      monthlyPageviews: num('monthly_pageviews'),
    }
  } catch (e) {
    console.warn('[siteVisit] stats:', e?.message || e)
    return null
  }
}
