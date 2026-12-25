/** 자주 쓰는 기능·일정·혜택 브리핑 (앱 내 알림 + 이메일) */

export const HIGHLIGHTS_TYPE = 'highlights'

export const ATTENDANCE_POINTS = 10
export const ATTENDANCE_STREAK_BONUS = 70
export const POINTS_VOTER_HIT = 25

export const HIGHLIGHTS_SHORTCUTS = [
  { id: 'matchups', label: '매치업', path: '/matchups' },
  { id: 'create', label: '만들기', path: '/matchups', action: 'create' },
  { id: 'attendance', label: '출석', path: '/mypage' },
  { id: 'rewards', label: '리워드', path: '/rewards' },
  { id: 'ranking', label: '랭킹', path: '/ranking' },
]

export function kstDateKey(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000)
  const y = kst.getUTCFullYear()
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0')
  const d = String(kst.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function kstHour(date = new Date()) {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).getUTCHours()
}

/** 한국시간 오전 9시 이후부터 그날 슬롯을 보낸다. */
export function highlightsSlotIsOpen(date = new Date()) {
  return kstHour(date) >= 9
}

export function buildHighlightsCopy({ endingCount = 0, attendanceDue = false } = {}) {
  const ending = Math.max(0, Math.floor(Number(endingCount) || 0))
  const scheduleBits = []
  if (attendanceDue) scheduleBits.push('오늘 출석이 아직이에요')
  if (ending > 0) scheduleBits.push(`24시간 안 마감 ${ending}건`)
  if (!scheduleBits.length) scheduleBits.push('지금 바로 매치업·출석을 확인해 보세요')

  const benefitLine = `출석 +${ATTENDANCE_POINTS}P · 7일 연속 +${ATTENDANCE_STREAK_BONUS}P · 투표 적중 +${POINTS_VOTER_HIT}P`

  return {
    title: '오늘 빅스 한눈에',
    body: `${scheduleBits.join(' · ')}. ${benefitLine}`,
    emailSubject: '[빅스] 오늘 일정·혜택 한눈에',
    scheduleLine: scheduleBits.join(' · '),
    benefitLine,
    shortcutLine: '바로가기: 매치업 · 만들기 · 출석 · 리워드 · 랭킹',
  }
}

export function buildHighlightsEmailText({ siteOrigin, copy, endingTitles = [] } = {}) {
  const origin = String(siteOrigin || 'https://www.victoryspace.net').replace(/\/$/, '')
  const titleLines = (Array.isArray(endingTitles) ? endingTitles : [])
    .map((t) => String(t || '').trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((t) => `- ${t}`)

  const lines = [
    '회원님, 오늘 빅스에서 바로 확인할 내용입니다.',
    '',
    copy?.shortcutLine || '',
    `일정: ${copy?.scheduleLine || ''}`,
    `혜택: ${copy?.benefitLine || ''}`,
  ]
  if (titleLines.length) {
    lines.push('', '마감 임박 매치업:')
    lines.push(...titleLines)
  }
  lines.push(
    '',
    `매치업 ${origin}/matchups`,
    `출석·마이 ${origin}/mypage`,
    `리워드 ${origin}/rewards`,
    '',
    '이메일 브리핑은 마이페이지에서 끌 수 있어요.',
  )
  return lines.filter((line, i) => line !== '' || i === 1).join('\n')
}
