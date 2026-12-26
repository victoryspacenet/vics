/**
 * 한국시간 09:00 / 17:00 고정 공지용 박빙 매치업 선정.
 * 화면 득표율 격차가 가장 작은 완료 매치업을 고르고, 좋아요 1위 댓글을 붙인다.
 */
import { displayVoteCounts } from '../../src/lib/displayVoteCount.js'

export const HOTTEST_NOTICE_SOURCE = 'hottest_matchup'
export const HOTTEST_NOTICE_AUTHOR = 'VICS'
export const TITLE_MAX = 50
export const LOOKBACK_HOURS = 36
export const MATCHUP_POOL_LIMIT = 80
export const COMMENT_POOL_LIMIT = 80

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

function rawVoteInt(value) {
  const n = Math.floor(Number(value) || 0)
  return n > 0 ? n : 0
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function stripCommentText(value) {
  return String(value ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function kstParts(date = new Date()) {
  const kst = new Date(date.getTime() + KST_OFFSET_MS)
  return {
    y: kst.getUTCFullYear(),
    m: kst.getUTCMonth() + 1,
    d: kst.getUTCDate(),
    hour: kst.getUTCHours(),
    minute: kst.getUTCMinutes(),
  }
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

export function formatKstYmd(parts) {
  return `${parts.y}-${pad2(parts.m)}-${pad2(parts.d)}`
}

/** 09:00 슬롯은 당일 09시부터, 17:00 슬롯은 당일 17시부터 연다. */
export function currentHottestNoticeSlot(date = new Date()) {
  const parts = kstParts(date)
  const minutes = parts.hour * 60 + parts.minute
  if (minutes < 9 * 60) {
    const prev = kstParts(new Date(date.getTime() - 24 * 60 * 60 * 1000))
    return { dateKey: formatKstYmd(prev), hour: 17, slotKey: `${formatKstYmd(prev)}-17` }
  }
  if (minutes < 17 * 60) {
    return { dateKey: formatKstYmd(parts), hour: 9, slotKey: `${formatKstYmd(parts)}-09` }
  }
  return { dateKey: formatKstYmd(parts), hour: 17, slotKey: `${formatKstYmd(parts)}-17` }
}

export function lookbackWindow(date = new Date()) {
  const end = date.toISOString()
  const start = new Date(date.getTime() - LOOKBACK_HOURS * 60 * 60 * 1000).toISOString()
  return { start, end }
}

export function isHottestNoticeEligible(matchup, now = new Date()) {
  if (!matchup || matchup.right_type == null) return false
  if ((Number(matchup.total_votes) || 0) <= 0 && !matchup.challenger_forfeit_at) return false
  if (matchup.status && matchup.status !== 'active') return false
  const leftRaw = rawVoteInt(matchup.left_votes)
  const rightRaw = rawVoteInt(matchup.right_votes)
  if (leftRaw <= 0 || rightRaw <= 0) return false
  const expiresAt = matchup.expires_at ? new Date(matchup.expires_at).getTime() : NaN
  if (!Number.isFinite(expiresAt) || expiresAt > now.getTime()) return false
  if (matchup.challenger_forfeit_at) return false
  return true
}

export function scoreHottestMatchup(matchup) {
  const shown = displayVoteCounts(matchup)
  const gapPct = Math.abs(shown.leftPct - shown.rightPct)
  const rawTotal = Math.max(
    rawVoteInt(matchup.total_votes),
    rawVoteInt(matchup.left_votes) + rawVoteInt(matchup.right_votes),
  )
  return {
    gapPct,
    rawTotal,
    shown,
  }
}

export function pickHottestMatchup(matchups, now = new Date(), excludeIds = []) {
  const skip = new Set((excludeIds || []).filter(Boolean))
  const ranked = (matchups || [])
    .filter((m) => m?.id && !skip.has(m.id) && isHottestNoticeEligible(m, now))
    .map((m) => ({ matchup: m, ...scoreHottestMatchup(m) }))
    .sort((a, b) => {
      if (a.gapPct !== b.gapPct) return a.gapPct - b.gapPct
      if (a.rawTotal !== b.rawTotal) return b.rawTotal - a.rawTotal
      const ae = new Date(a.matchup.expires_at).getTime()
      const be = new Date(b.matchup.expires_at).getTime()
      return be - ae
    })
  return ranked[0] || null
}

function profileNick(profile) {
  const nick = String(profile?.nickname || '').trim()
  return nick || '사용자'
}

export function winnerNickname(matchup) {
  const leftRaw = rawVoteInt(matchup.left_votes)
  const rightRaw = rawVoteInt(matchup.right_votes)
  if (leftRaw === rightRaw) return null
  if (leftRaw > rightRaw) return profileNick(matchup.profiles)
  return profileNick(matchup.right_profiles)
}

export function pickTopLikedComment(comments, likeCounts = {}) {
  const list = (comments || []).filter((row) => row?.id && stripCommentText(row.content))
  if (!list.length) return null
  let best = null
  let bestLikes = -1
  for (const comment of list) {
    const likes = Number(likeCounts[comment.id]) || 0
    if (
      likes > bestLikes ||
      (likes === bestLikes && new Date(comment.created_at).getTime() < new Date(best?.created_at || 0).getTime())
    ) {
      best = comment
      bestLikes = likes
    }
  }
  if (!best || bestLikes < 1) return null
  return {
    id: best.id,
    content: stripCommentText(best.content),
    nickname: profileNick(best.profiles),
    likes: bestLikes,
  }
}

function clipTitle(text) {
  const value = String(text || '').trim()
  if (value.length <= TITLE_MAX) return value
  return `${value.slice(0, TITLE_MAX - 1)}…`
}

function whenLabel(hour) {
  return hour === 9 ? '오늘 오전' : '오늘 오후'
}

export function buildHottestNoticeCopy({ matchup, shown, quote, hour }) {
  const titleText = String(matchup?.title || '매치업').trim() || '매치업'
  const leftPct = shown.leftPct
  const rightPct = shown.rightPct
  const winner = winnerNickname(matchup)
  const score = `${leftPct}:${rightPct}`
  const resultBit = winner ? `${score}로 ${winner} 승!` : `${score}, 무승부!`
  const quoteBit = quote
    ? ` 최고 명언 댓글: ${quote.nickname}`
    : ''

  const title = clipTitle(`${whenLabel(hour)} 박빙 대결, ${titleText} ${resultBit}`.replace(/\s+/g, ' ').trim())
  const headline = `${titleText}, ${resultBit}`
  const quoteLine = quote
    ? `최고 명언 댓글: ${quote.nickname} — “${quote.content}”`
    : '최고 명언 댓글은 아직 없어요.'

  const content = [
    `<p><strong>${escapeHtml(headline)}</strong></p>`,
    `<p>${escapeHtml(quoteLine)}</p>`,
    `<p style="margin-top:1rem;text-align:center"><a class="hottest-notice-cta" href="/matchup/${encodeURIComponent(matchup.id)}?filter=completed">매치업 결과 보기</a></p>`,
  ].join('')

  const summary = clipTitle(`${headline}${quoteBit}`.replace(/\s+/g, ' ').trim())
  return { title, content, summary, headline }
}

function isMissingTable(error) {
  const msg = String(error?.message || error || '').toLowerCase()
  return msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('hottest_matchup_notice_runs')
}

async function countLikesByComment(svc, commentIds) {
  const counts = {}
  const ids = [...new Set((commentIds || []).filter(Boolean))]
  if (!ids.length) return counts
  const { data, error } = await svc
    .from('comment_likes')
    .select('comment_id')
    .in('comment_id', ids)
  if (error) {
    if (isMissingTable(error) || String(error.message || '').includes('comment_likes')) {
      return counts
    }
    throw error
  }
  for (const row of data || []) {
    if (!row?.comment_id) continue
    counts[row.comment_id] = (counts[row.comment_id] || 0) + 1
  }
  return counts
}

async function fetchQuoteForMatchup(svc, matchupId) {
  const { data, error } = await svc
    .from('comments')
    .select('id, content, created_at, profiles:user_id(id, nickname)')
    .eq('matchup_id', matchupId)
    .is('parent_id', null)
    .order('created_at', { ascending: true })
    .limit(COMMENT_POOL_LIMIT)
  if (error) throw error
  const rows = data || []
  const likeCounts = await countLikesByComment(svc, rows.map((row) => row.id))
  return pickTopLikedComment(rows, likeCounts)
}

async function loadPostedMatchupIds(svc) {
  const { data, error } = await svc
    .from('hottest_matchup_notice_runs')
    .select('matchup_id')
    .eq('skipped', 'posted')
    .not('matchup_id', 'is', null)
  if (error) {
    if (isMissingTable(error)) return []
    throw error
  }
  return [...new Set((data || []).map((row) => row.matchup_id).filter(Boolean))]
}

async function unpinPreviousHottestNotices(svc, keepNoticeId) {
  let q = svc
    .from('notices')
    .update({ is_banner: false })
    .eq('source', HOTTEST_NOTICE_SOURCE)
    .eq('is_banner', true)
  if (keepNoticeId) q = q.neq('id', keepNoticeId)
  const { error } = await q
  if (error) throw error
}

export async function publishHottestMatchupNotice(svc, now = new Date()) {
  const slot = currentHottestNoticeSlot(now)
  const { data: existing, error: existingErr } = await svc
    .from('hottest_matchup_notice_runs')
    .select('slot_key, matchup_id, notice_id, skipped')
    .eq('slot_key', slot.slotKey)
    .maybeSingle()
  if (existingErr) {
    if (isMissingTable(existingErr)) {
      return { skipped: 'table_missing', slot: slot.slotKey }
    }
    throw existingErr
  }
  if (existing?.notice_id || existing?.skipped === 'posted') {
    return { skipped: 'already_posted', slot: slot.slotKey, noticeId: existing.notice_id }
  }

  const window = lookbackWindow(now)
  const { data: rows, error: matchupErr } = await svc
    .from('matchups')
    .select('id, title, right_type, left_votes, right_votes, total_votes, expires_at, status, challenger_forfeit_at, user_id, right_user_id, profiles:user_id(id, nickname), right_profiles:right_user_id(id, nickname)')
    .not('right_type', 'is', null)
    .not('expires_at', 'is', null)
    .gte('expires_at', window.start)
    .lte('expires_at', window.end)
    .order('expires_at', { ascending: false })
    .limit(MATCHUP_POOL_LIMIT)
  if (matchupErr) throw matchupErr

  const postedIds = await loadPostedMatchupIds(svc)
  const picked = pickHottestMatchup(rows, now, postedIds)
  if (!picked) {
    const { error: skipErr } = await svc.from('hottest_matchup_notice_runs').upsert({
      slot_key: slot.slotKey,
      matchup_id: null,
      notice_id: null,
      skipped: 'no_matchup',
      posted_at: now.toISOString(),
    })
    if (skipErr && !isMissingTable(skipErr)) throw skipErr
    return { skipped: 'no_matchup', slot: slot.slotKey }
  }

  const quote = await fetchQuoteForMatchup(svc, picked.matchup.id)
  const copy = buildHottestNoticeCopy({
    matchup: picked.matchup,
    shown: picked.shown,
    quote,
    hour: slot.hour,
  })

  await unpinPreviousHottestNotices(svc)

  const { data: notice, error: insertErr } = await svc
    .from('notices')
    .insert({
      category: 'notice',
      title: copy.title,
      content: copy.content,
      summary: copy.summary,
      author: HOTTEST_NOTICE_AUTHOR,
      is_banner: true,
      is_highlighted: true,
      target_all: true,
      target_tier_id: null,
      target_tier_label: null,
      target_tier_exact: false,
      source: HOTTEST_NOTICE_SOURCE,
    })
    .select('id')
    .single()
  if (insertErr) throw insertErr

  const { error: runErr } = await svc.from('hottest_matchup_notice_runs').upsert({
    slot_key: slot.slotKey,
    matchup_id: picked.matchup.id,
    notice_id: notice.id,
    skipped: 'posted',
    posted_at: now.toISOString(),
  })
  if (runErr) throw runErr

  return {
    skipped: null,
    slot: slot.slotKey,
    noticeId: notice.id,
    matchupId: picked.matchup.id,
    title: copy.title,
    gapPct: picked.gapPct,
  }
}
