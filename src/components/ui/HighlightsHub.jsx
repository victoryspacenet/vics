import { useEffect, useState } from 'react'
import { CalendarCheck, Gift, Plus, Sparkles, Swords, Trophy } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { fetchHighlightsSnapshot } from '../../lib/highlightsDigest'
import { ATTENDANCE_POINTS, ATTENDANCE_STREAK_BONUS, POINTS_VOTER_HIT } from '../../lib/highlightsCopy'

const ACTION_ICONS = {
  matchups: Swords,
  create: Plus,
  attendance: CalendarCheck,
  rewards: Gift,
  ranking: Trophy,
}

export function HighlightsHub({ userId, onNavigate }) {
  const openCreateDrawer = useUIStore((s) => s.openCreateDrawer)
  const [snap, setSnap] = useState({ attendanceDue: false, endingCount: 0, shortcuts: [] })

  useEffect(() => {
    let cancelled = false
    if (!userId) return undefined
    fetchHighlightsSnapshot(userId).then((next) => {
      if (!cancelled) setSnap(next)
    })
    return () => {
      cancelled = true
    }
  }, [userId])

  const scheduleBits = []
  if (snap.attendanceDue) scheduleBits.push('출석 가능')
  if (snap.endingCount > 0) scheduleBits.push(`마감 임박 ${snap.endingCount}`)
  if (!scheduleBits.length) scheduleBits.push('지금 바로 확인해 보세요')

  return (
    <div className="border-b border-pink-100 bg-gradient-to-br from-white via-fuchsia-50/70 to-cyan-50/80 px-3 py-2 sm:py-3">
      <p className="mb-2 flex items-center gap-1 text-[11px] font-black uppercase tracking-wide text-fuchsia-700/80">
        <Sparkles size={12} strokeWidth={2.4} />
        바로가기 · 일정 · 혜택
      </p>
      <div className="flex flex-wrap gap-1.5">
        {(snap.shortcuts || []).map((item) => {
          const Icon = ACTION_ICONS[item.id] || Sparkles
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.action === 'create') {
                  onNavigate(null)
                  openCreateDrawer()
                  return
                }
                onNavigate(item.path)
              }}
              className="inline-flex items-center gap-1 rounded-full border border-fuchsia-200/80 bg-white/90 px-2.5 py-1 text-[11px] font-black text-fuchsia-800 shadow-sm hover:border-fuchsia-300 hover:bg-white"
            >
              <Icon size={11} strokeWidth={2.4} />
              {item.label}
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-[12px] font-bold leading-snug text-fuchsia-900/80">
        오늘 {scheduleBits.join(' · ')}
      </p>
      <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-fuchsia-700/65">
        출석 +{ATTENDANCE_POINTS}P · 7일 연속 +{ATTENDANCE_STREAK_BONUS}P · 투표 적중 +{POINTS_VOTER_HIT}P
      </p>
    </div>
  )
}
