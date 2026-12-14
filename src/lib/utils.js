import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export function formatDate(dateStr) {
  const date = new Date(dateStr)
  const now = new Date()
  const diff = now - date
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)

  if (minutes < 1) return '방금 전'
  if (minutes < 60) return `${minutes}분 전`
  if (hours < 24) return `${hours}시간 전`
  if (days < 7) return `${days}일 전`

  return date.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function formatNumber(num) {
  if (num >= 10000) return `${(num / 10000).toFixed(1)}만`
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`
  return num?.toString() || '0'
}

export function calcPercent(a, b) {
  const total = (a || 0) + (b || 0)
  if (total === 0) return { left: 50, right: 50 }
  return {
    left: Math.round(((a || 0) / total) * 100),
    right: Math.round(((b || 0) / total) * 100),
  }
}

// ── 포인트/레벨 시스템 ───────────────────────────────────────────────
export const LEVELS = [
  { level: 1, name: '', min: 0,    emoji: '🌱', color: 'text-gray-500',   bg: 'bg-gray-100'   },
  { level: 2, name: '', min: 100,  emoji: '⚡', color: 'text-blue-500',   bg: 'bg-blue-50'    },
  { level: 3, name: '', min: 300,  emoji: '🔥', color: 'text-green-600',  bg: 'bg-green-50'   },
  { level: 4, name: '', min: 700,  emoji: '⚔️', color: 'text-orange-500', bg: 'bg-orange-50'  },
  { level: 5, name: '', min: 1500, emoji: '🏆', color: 'text-purple-500', bg: 'bg-purple-50'  },
  { level: 6, name: '', min: 3000, emoji: '💎', color: 'text-red-500',    bg: 'bg-red-50'     },
  { level: 7, name: '', min: 6000, emoji: '👑', color: 'text-yellow-600', bg: 'bg-yellow-50'  },
]

export function getLevel(points = 0) {
  for (let i = LEVELS.length - 1; i >= 0; i--) {
    if (points >= LEVELS[i].min) return LEVELS[i]
  }
  return LEVELS[0]
}

export function getLevelProgress(points = 0) {
  const current = getLevel(points)
  const nextIdx = current.level // 0-based index + 1
  if (nextIdx >= LEVELS.length) return { current, next: null, progress: 100 }
  const next = LEVELS[nextIdx]
  const progress = Math.round(((points - current.min) / (next.min - current.min)) * 100)
  return { current, next, progress: Math.min(progress, 100) }
}

export function copyToClipboard(text) {
  const value = String(text ?? '')
  if (!value) return Promise.reject(new Error('empty clipboard text'))

  const writeText = () => {
    if (!navigator.clipboard?.writeText || !window.isSecureContext) {
      return Promise.reject(new Error('clipboard api unavailable'))
    }
    return navigator.clipboard.writeText(value)
  }

  // 한 줄짜리 짧은 주소는 writeText가 앞뒤를 그대로 넣는다.
  // 여러 줄로 긴 글만, 화면 안에서 전체를 선택하는 경로를 먼저 쓴다.
  // (그 경로를 주소에 쓰면 iOS가 마지막 줄만 잡아 share/ 부터 복사된다.)
  const isMobile = typeof navigator !== 'undefined'
    && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
  const singleLineUrl = !/[\r\n]/.test(value) && value.length <= 240
  if (isMobile && !singleLineUrl) {
    return copyToClipboardFallback(value).catch(() => writeText())
  }
  return writeText().catch(() => copyToClipboardFallback(value))
}

/** PNG blob을 클립보드에 복사 (카카오톡 등 이미지 붙여넣기 공유용) */
export async function copyImageToClipboard(blob) {
  if (!blob || typeof navigator === 'undefined' || !navigator.clipboard?.write) {
    return false
  }

  const pngBlob = blob.type === 'image/png' ? blob : new Blob([blob], { type: 'image/png' })

  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': Promise.resolve(pngBlob) }),
    ])
    return true
  } catch {
    return false
  }
}

function copyToClipboardFallback(text) {
  const singleLine = !/[\r\n]/.test(text)
  const el = document.createElement(singleLine ? 'input' : 'textarea')
  el.value = text
  // readonly·화면 밖(-9999px)·줄바꿈이 되면 iOS/인앱 WebView가 마지막 줄(share/ 이후)만 선택한다.
  el.readOnly = false
  el.setAttribute('aria-hidden', 'true')
  if (singleLine) {
    el.type = 'text'
    el.size = Math.max(text.length + 4, 40)
  } else {
    el.setAttribute('wrap', 'off')
    el.cols = Math.max(text.length + 4, 80)
  }
  el.style.cssText = [
    'position:fixed',
    'top:0',
    'left:0',
    'width:auto',
    'min-width:100vw',
    'height:auto',
    'padding:0',
    'margin:0',
    'border:none',
    'outline:none',
    'box-shadow:none',
    'background:transparent',
    'font-size:16px',
    'line-height:1.4',
    'opacity:0',
    'pointer-events:none',
    'white-space:nowrap',
    'overflow:hidden',
  ].join(';')
  document.body.appendChild(el)

  const selection = document.getSelection()
  const previous = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  el.focus({ preventScroll: true })
  el.scrollTop = 0
  el.scrollLeft = 0
  el.select()
  try {
    el.setSelectionRange(0, el.value.length)
  } catch {
    /* 일부 구형 WebView */
  }
  if (el.selectionStart !== 0 || el.selectionEnd !== el.value.length) {
    el.setSelectionRange(0, el.value.length)
  }

  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(el)
  try {
    if (previous && selection) {
      selection.removeAllRanges()
      selection.addRange(previous)
    }
  } catch {
    /* 이전 선택은 복원하지 않아도 복사 결과와는 무관하다 */
  }
  return ok ? Promise.resolve() : Promise.reject(new Error('clipboard fallback failed'))
}
