import { cn } from '../../lib/utils'
import { getCloseRaceBadge } from '../../lib/closeRaceBadge'

const SIZE_CLASS = {
  md: 'px-2 py-0.5 text-[11px]',
  lg: 'px-2.5 py-1 text-xs',
}

/** 득표율이 45% vs 55% 이내인 진행 중 매치업 카드 뱃지 */
export function CloseRaceBadge({ matchup, className, size = 'md' }) {
  const badge = getCloseRaceBadge(matchup)
  if (!badge) return null

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border font-black tracking-wide',
        SIZE_CLASS[size] || SIZE_CLASS.md,
        badge.kind === 'gap'
          ? 'border-rose-300/80 bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-[0_1px_8px_rgba(244,63,94,0.35)]'
          : 'border-orange-200/90 bg-orange-50 text-orange-700',
        className,
      )}
    >
      {badge.label}
    </span>
  )
}
