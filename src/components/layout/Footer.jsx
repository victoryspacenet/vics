import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { Logo } from '../ui/Logo'
import { useCanAccessAdmin } from '../../lib/adminAuth'
import { LAYOUT_CONTENT_MAX_WIDTH_CLASS } from '../../lib/layoutShellClasses'
import { cn } from '../../lib/utils'

const FOOTER_LINK_CLASS =
  'inline-flex items-center gap-0.5 rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[13px] font-bold text-white no-underline shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-all hover:border-emerald-300/70 hover:bg-white/18 hover:text-white hover:shadow-[0_0_0_2px_rgba(52,211,153,0.28)] active:scale-[0.98] sm:px-3 sm:py-1.5 sm:text-sm lg:text-[15px]'

function FooterLink({ to, href, children }) {
  const inner = (
    <>
      <span>{children}</span>
      <ChevronRight className="h-3 w-3 shrink-0 opacity-80 sm:h-3.5 sm:w-3.5" strokeWidth={2.6} aria-hidden />
    </>
  )
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={FOOTER_LINK_CLASS}>
        {inner}
      </a>
    )
  }
  return (
    <Link to={to} className={FOOTER_LINK_CLASS}>
      {inner}
    </Link>
  )
}

function FooterRow({ title, children }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-2">
      <span className="shrink-0 text-[10px] font-black uppercase tracking-[0.18em] text-emerald-300/90 sm:text-[11px] lg:text-xs">
        {title}
      </span>
      <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">{children}</div>
    </div>
  )
}

const SITEMAP = {
  SERVICE: [
    { label: '매치업 피드', to: '/matchups' },
    { label: '실시간 투표', to: '/' },
    { label: '이벤트/챌린지', to: '/events' },
  ],
  COMMUNITY: [
    { label: '유저 랭킹', to: '/ranking' },
    { label: '명예의 전당', to: '/hall-of-fame' },
    { label: '커뮤니티 가이드', to: '/community-policy' },
  ],
  SUPPORT: [
    { label: '공지사항', to: '/notice' },
    { label: '자주 묻는 질문(FAQ) & 1:1 문의하기', to: '/inquiry' },
  ],
}

const SOCIAL = [
  { label: 'Instagram', icon: '📸', href: 'https://instagram.com' },
  { label: 'Youtube', icon: '📺', href: 'https://youtube.com' },
  { label: '틱톡', icon: '🎵', href: 'https://www.tiktok.com' },
]

export function Footer() {
  const showAdminNav = useCanAccessAdmin()
  const supportLinks = [
    ...SITEMAP.SUPPORT,
    ...(showAdminNav ? [{ label: '관리자', to: '/admin/dashboard' }] : []),
  ]

  return (
    <footer className="bg-gradient-to-b from-[#1e1e1e] via-[#1A1A1A] to-[#111111] text-[#999999] max-lg:pb-[calc(5.25rem+env(safe-area-inset-bottom,0px)+0.75rem)]">
      <div className={cn('mx-auto w-full min-w-0 px-4 py-8 sm:py-10', LAYOUT_CONTENT_MAX_WIDTH_CLASS)}>
        {/* ① 브랜드 슬로건 (가로형) */}
        <div className="flex flex-row items-center gap-3 sm:gap-4 mb-6 pb-4 border-b border-white/10">
          <Link to="/" className="flex items-center gap-2 shrink-0 group">
            <Logo size={40} dark link={false} />
            <span className="font-black text-xl text-white tracking-tight">VictorySpace</span>
          </Link>
          <span className="text-[#999999]">|</span>
          <p className="text-[#999999] text-sm sm:text-base">
            당신의 선택이 승리를 만듭니다.
          </p>
        </div>

        {/* ② 사이트맵 — 칩 버튼으로 클릭 가능함을 분명히 */}
        <div className="flex flex-col gap-3 sm:gap-3.5">
          <FooterRow title="SERVICE">
            {SITEMAP.SERVICE.map((item) => (
              <FooterLink key={item.label} to={item.to}>
                {item.label}
              </FooterLink>
            ))}
          </FooterRow>
          <FooterRow title="COMMUNITY">
            {SITEMAP.COMMUNITY.map((item) => (
              <FooterLink key={item.label} to={item.to}>
                {item.label}
              </FooterLink>
            ))}
          </FooterRow>
          <FooterRow title="SUPPORT">
            {supportLinks.map((item) => (
              <FooterLink key={item.label} to={item.to}>
                {item.label}
              </FooterLink>
            ))}
          </FooterRow>
          <FooterRow title="WITH US">
            {SOCIAL.map((item) => (
              <FooterLink key={item.label} href={item.href}>
                {item.icon} {item.label}
              </FooterLink>
            ))}
          </FooterRow>
          <FooterRow title="INFORMATION">
            <FooterLink to="/privacy">개인정보처리방침</FooterLink>
            <FooterLink to="/terms">이용약관</FooterLink>
            <FooterLink to="/events?from=partner">광고/제휴문의</FooterLink>
          </FooterRow>
        </div>

        {/* ③ 사업자·저작권 */}
        <div className="mt-6 space-y-2 text-xs break-words sm:mt-8 sm:text-sm">
          <p className="text-[#999999]/60">
            Copyright © 2026 VictorySpace Inc. All Rights Reserved.
          </p>
        </div>
      </div>
    </footer>
  )
}
