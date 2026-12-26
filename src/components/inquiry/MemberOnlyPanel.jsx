import { cn } from '../../lib/utils'

export function MemberOnlyPanel({ title, description, onLogin, className }) {
  return (
    <div className={cn('px-4 py-16 text-center', className)}>
      <p className="text-lg font-black tracking-tight text-fuchsia-950">{title}</p>
      <p className="mt-2 text-sm font-medium leading-relaxed text-fuchsia-800/70">
        {description || '로그인 한 회원만 이용할 수 있어요.'}
      </p>
      <button
        type="button"
        onClick={onLogin}
        className="mt-6 inline-flex min-h-12 items-center justify-center rounded-2xl bg-gradient-to-r from-lime-400 via-emerald-400 to-teal-500 px-8 py-3 text-base font-black text-[#0f1f0f] shadow-md shadow-emerald-300/35 ring-1 ring-white/50 transition hover:brightness-105 active:scale-95"
      >
        로그인
      </button>
    </div>
  )
}
