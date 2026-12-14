import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, Flame, LayoutTemplate, List, Pencil, MessageCircle, Bell } from 'lucide-react'
import { getAdminNoticesPaged, getAdminPinnedNoticeCandidates } from '../lib/noticeStorage'
import { useAuthStore } from '../store/authStore'
import { canAccessAdmin } from '../lib/adminAuth'
import { cn } from '../lib/utils'
import { LAYOUT_CONTENT_MAX_WIDTH_CLASS } from '../lib/layoutShellClasses'
import { canViewNotice } from '../lib/tiers'
import { NoticeExposureBadge } from '../components/notice/NoticeExposureBadge'
import {
  parseNoticePageParam,
  buildNoticeListSearchParams,
  buildNoticeListSearchString,
} from '../lib/noticeListNav'

/** MZ 파스텔 — 문의·마이페이지 계열 */
const PAGE_BG =
  'bg-transparent'
const SECTION_CARD =
  'rounded-2xl border border-pink-100/60 bg-white/92 shadow-[0_4px_28px_-10px_rgba(244,114,182,0.18)] backdrop-blur-[2px]'
const HEADER_GLASS =
  'bg-gradient-to-b from-white/90 via-rose-50/40 to-fuchsia-50/20 backdrop-blur-md border-b border-pink-100/55'

const FILTER_TABS = [
  { id: 'all', label: '전체' },
  { id: 'notice', label: '공지' },
  { id: 'event', label: '이벤트' },
  { id: 'update', label: '업데이트' },
  { id: 'winner', label: '당첨자' },
]

const PAGE_SIZE = 5

export function NoticePage() {
  const navigate = useNavigate()
  const { user, profile } = useAuthStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const filterFromUrl = searchParams.get('filter')
  const filter = FILTER_TABS.some((t) => t.id === filterFromUrl) ? filterFromUrl : 'all'

  const [adminListRows, setAdminListRows] = useState([])
  const [adminTotalCount, setAdminTotalCount] = useState(0)
  const [bannerNotice, setBannerNotice] = useState(null)
  const [listLoading, setListLoading] = useState(true)

  const pageFromUrl = parseNoticePageParam(searchParams.get('page'))
  const totalPages = Math.max(1, Math.ceil(adminTotalCount / PAGE_SIZE))
  const page = Math.min(pageFromUrl, totalPages)

  useEffect(() => {
    let cancelled = false
    const reload = async () => {
      setListLoading(true)
      try {
        const [pinned, pageData] = await Promise.all([
          getAdminPinnedNoticeCandidates({ category: filter, limit: 10, forPublicFeed: true }),
          getAdminNoticesPaged({
            page,
            pageSize: PAGE_SIZE,
            category: filter,
            listOnly: true,
            forPublicFeed: true,
          }),
        ])
        if (cancelled) return
        const prof = profile ?? null
        const visibleRows = pageData.notices.filter((n) => canViewNotice(n, prof))
        const pinnedVisible = pinned.filter((n) => canViewNotice(n, prof))
        const banner =
          pinnedVisible[0] ||
          visibleRows[0] ||
          null
        setBannerNotice(banner)
        const list = banner
          ? visibleRows.filter((n) => n.id !== banner.id)
          : visibleRows
        setAdminListRows(list)
        setAdminTotalCount(pageData.totalCount)
      } catch {
        if (!cancelled) {
          setAdminListRows([])
          setAdminTotalCount(0)
          setBannerNotice(null)
        }
      } finally {
        if (!cancelled) setListLoading(false)
      }
    }
    void reload()
    window.addEventListener('vics:notices:updated', reload)
    return () => {
      cancelled = true
      window.removeEventListener('vics:notices:updated', reload)
    }
  }, [filter, page, profile])

  const handleFilterChange = (newFilter) => {
    setSearchParams(buildNoticeListSearchParams(newFilter, 1))
  }

  const goToPage = (nextPage) => {
    const p = buildNoticeListSearchParams(filter, nextPage)
    setSearchParams(p)
  }

  useEffect(() => {
    if (pageFromUrl <= totalPages) return
    const p = buildNoticeListSearchParams(filter, totalPages)
    setSearchParams(p, { replace: true })
  }, [pageFromUrl, totalPages, filter, setSearchParams])

  const paginatedList = adminListRows
  const listQs = buildNoticeListSearchString(filter, page)

  return (
    <div className={cn('min-h-screen w-full min-w-0 relative overflow-hidden', PAGE_BG)}>
      {/* 앰비언트 배경 */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute -top-32 -left-32 w-80 h-80 rounded-full bg-gradient-radial from-fuchsia-300/20 to-transparent blur-3xl" />
        <div className="absolute top-1/3 -right-20 w-64 h-64 rounded-full bg-gradient-radial from-pink-300/15 to-transparent blur-3xl" />
        <div className="absolute bottom-20 left-1/4 w-56 h-56 rounded-full bg-gradient-radial from-rose-300/12 to-transparent blur-3xl" />
      </div>
      <div className={cn(LAYOUT_CONTENT_MAX_WIDTH_CLASS, 'mx-auto w-full relative z-10')}>
        {/* 헤더 */}
        <div className={cn('sticky top-0 z-10 px-4 py-3 flex items-center gap-2 sm:gap-3 flex-wrap', HEADER_GLASS)}>
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-1 pl-2 pr-3 py-2 -ml-1 rounded-xl bg-gradient-to-r from-fuchsia-50 to-pink-50 border border-pink-200/60 hover:from-fuchsia-100 hover:to-pink-100 transition-all shrink-0 shadow-sm"
            aria-label="뒤로"
          >
            <ChevronLeft size={16} className="text-fuchsia-700" />
            <span className="text-xs font-bold text-fuchsia-700">뒤로</span>
          </button>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-fuchsia-500 to-pink-500 shadow-md shadow-fuchsia-300/40">
              <Bell size={14} className="text-white" />
            </span>
            <h1 className="text-base font-black bg-gradient-to-r from-fuchsia-700 via-pink-600 to-rose-600 bg-clip-text text-transparent tracking-tight">공지사항</h1>
            <span className="text-[10px] font-black text-fuchsia-400/60 uppercase tracking-widest hidden sm:block">Notice</span>
          </div>
          {canAccessAdmin(user) && (
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
              <Link
                to="/admin/notice/list"
                className="flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-2xl border border-sky-200/70 bg-gradient-to-br from-sky-50 to-cyan-50/80 text-sky-900 text-xs font-black hover:border-sky-300 hover:shadow-md transition-all"
                title="공지 목록·삭제"
              >
                <List size={17} className="shrink-0" />
                <span className="hidden sm:inline">목록</span>
              </Link>
              <Link
                to="/admin/notice/popup/list"
                className="flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-2xl border border-violet-200/70 bg-gradient-to-br from-violet-50 to-indigo-50/80 text-violet-800 text-xs font-black hover:border-violet-300 hover:shadow-md transition-all"
                title="팝업 공지"
              >
                <LayoutTemplate size={17} className="shrink-0" />
                <span className="hidden sm:inline">팝업</span>
              </Link>
              <Link
                to="/admin/notice/new"
                className="flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50 to-teal-50/70 text-emerald-900 text-xs font-black hover:border-emerald-300 hover:shadow-md transition-all"
                title="공지 작성"
              >
                <Pencil size={17} className="shrink-0" />
                <span className="hidden sm:inline">작성</span>
              </Link>
              <Link
                to="/admin/inquiry"
                className="flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-2xl border border-amber-200/70 bg-gradient-to-br from-amber-50 to-orange-50/60 text-amber-900 text-xs font-black hover:border-amber-300 hover:shadow-md transition-all"
                title="1:1 문의 관리"
              >
                <MessageCircle size={17} className="shrink-0" />
                <span className="hidden sm:inline">1:1 문의</span>
              </Link>
            </div>
          )}
        </div>

        <div className="px-4 py-4">
          {/* 필터 탭 */}
          <div className="-mx-4 flex flex-wrap justify-center gap-1.5 px-3 mb-6 sm:mx-0 sm:gap-2 sm:px-0 lg:flex-nowrap">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleFilterChange(tab.id)}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-2xl font-black transition-all',
                  'px-2.5 py-2 text-sm',
                  'lg:px-5 lg:py-2.5 lg:text-[15px]',
                  filter === tab.id
                    ? 'bg-gradient-to-br from-fuchsia-600 to-pink-500 text-white shadow-md shadow-fuchsia-300/40 ring-1 ring-white/50 lg:bg-gradient-to-r lg:from-fuchsia-600 lg:via-pink-500 lg:to-rose-500 lg:shadow-[0_6px_16px_-4px_rgba(192,38,211,0.7)]'
                    : 'bg-white/90 text-fuchsia-800/80 border border-pink-200/80 hover:bg-fuchsia-50 hover:border-fuchsia-300/60 lg:bg-white lg:text-fuchsia-950 lg:border-2 lg:border-fuchsia-300 lg:shadow-[0_2px_10px_-2px_rgba(168,85,247,0.55)] lg:hover:border-fuchsia-500 lg:hover:bg-fuchsia-50'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 🔥 지금 가장 핫한 소식 - 배너 */}
          {bannerNotice && (
            <section className="mb-8">
              <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-400 via-rose-500 to-fuchsia-600 shadow-[0_3px_12px_-2px_rgba(244,63,94,0.45)]">
                  <Flame size={16} className="text-white" />
                </span>
                <span className="text-sm font-black bg-gradient-to-r from-orange-600 via-rose-600 to-fuchsia-700 bg-clip-text text-transparent">
                  지금 가장 핫한 소식
                </span>
                <span
                  className={cn(
                    'inline-flex shrink-0 flex-row items-center whitespace-nowrap rounded-lg px-2.5 py-0.5 text-xs font-black [writing-mode:horizontal-tb]',
                    bannerNotice.tagColor,
                  )}
                >
                  {bannerNotice.tag}
                </span>
                <NoticeExposureBadge notice={bannerNotice} />
              </div>
              <Link
                to={`/notice/${bannerNotice.id}${listQs}`}
                className="block rounded-2xl overflow-hidden bg-gradient-to-br from-amber-400 via-fuchsia-500 to-rose-500 shadow-[0_12px_40px_-12px_rgba(244,114,182,0.5)] hover:shadow-[0_16px_52px_-12px_rgba(192,38,211,0.5)] hover:scale-[1.01] transition-all ring-2 ring-white/50"
              >
                <div className="flex flex-col justify-end gap-1.5 px-5 py-4 text-white">
                  <p className="text-base font-black leading-snug drop-shadow-md sm:text-lg">
                    {bannerNotice.title}
                  </p>
                  <p className="text-sm text-white/95 font-semibold leading-snug drop-shadow">
                    {bannerNotice.summary}
                  </p>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span className="text-[10px] font-bold text-white/70">{bannerNotice.date}</span>
                    <ChevronRight size={12} className="text-white/70" />
                  </div>
                </div>
              </Link>
            </section>
          )}

          {/* 최신 게시글 */}
          <section>
            <div className="flex items-center gap-2.5 mb-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-fuchsia-500 to-pink-500 shadow-md shadow-fuchsia-300/40 text-sm">📋</span>
              <span className="text-sm font-black bg-gradient-to-r from-fuchsia-700 via-pink-600 to-rose-600 bg-clip-text text-transparent">최신 게시글</span>
              <span className="ml-auto text-[10px] font-black text-fuchsia-400/50 uppercase tracking-widest">Latest</span>
            </div>
            <div className="space-y-2.5">
              {listLoading ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div
                      key={i}
                      className={cn(SECTION_CARD, 'h-20 animate-pulse bg-gradient-to-r from-fuchsia-50/60 to-pink-50/40')}
                    />
                  ))}
                </div>
              ) : paginatedList.length === 0 ? (
                <div className={cn(SECTION_CARD, 'py-12 text-center space-y-2')}>
                  <p className="text-2xl">📭</p>
                  <p className="text-sm font-bold text-fuchsia-700/60">등록된 공지가 없어요</p>
                </div>
              ) : (
                paginatedList.map((notice) => (
                <Link
                  key={notice.id}
                  to={`/notice/${notice.id}${listQs}`}
                  className={cn(
                    'relative flex items-center gap-3 p-4 rounded-2xl overflow-hidden',
                    'border border-pink-100/70 bg-white/92 shadow-[0_4px_28px_-10px_rgba(244,114,182,0.18)] backdrop-blur-[2px]',
                    'hover:border-fuchsia-300/70 hover:shadow-[0_8px_32px_-10px_rgba(192,38,211,0.28)] hover:-translate-y-0.5',
                    'transition-all duration-200 group'
                  )}
                >
                  {/* 좌측 컬러 액센트 바 */}
                  <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-fuchsia-400 to-pink-500 rounded-l-2xl opacity-60 group-hover:opacity-100 transition-opacity" />
                  <div className="flex-1 min-w-0 pl-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className={`shrink-0 px-2 py-0.5 rounded-lg text-[10px] font-black ${notice.tagColor}`}>
                        {notice.tag}
                      </span>
                      <NoticeExposureBadge notice={notice} />
                      {notice.isHighlighted && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 text-white text-[9px] font-black shadow-sm">
                          NEW
                        </span>
                      )}
                      <p className="text-sm font-bold text-fuchsia-950 truncate group-hover:text-fuchsia-700 transition-colors">
                        {notice.title}
                      </p>
                    </div>
                    <p className="text-xs text-fuchsia-700/50 font-medium">
                      {notice.date} · {notice.author}
                    </p>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-fuchsia-50 to-pink-50/80 border border-pink-100/60 group-hover:from-fuchsia-100 group-hover:to-pink-100 flex items-center justify-center transition-all shrink-0">
                    <ChevronRight size={16} className="text-fuchsia-400 group-hover:text-fuchsia-600 group-hover:translate-x-0.5 transition-all" />
                  </div>
                </Link>
              ))
              )}
            </div>

            {/* 페이지네이션 */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-8">
                <button
                  type="button"
                  onClick={() => goToPage(Math.max(1, page - 1))}
                  disabled={page === 1}
                  className="w-9 h-9 rounded-xl border border-pink-200/80 bg-white/80 flex items-center justify-center text-fuchsia-700 hover:bg-gradient-to-br hover:from-fuchsia-50 hover:to-pink-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
                  aria-label="이전 페이지"
                >
                  <ChevronLeft size={16} />
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const p = page <= 3 ? i + 1 : Math.max(1, page - 2 + i)
                  if (p > totalPages) return null
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => goToPage(p)}
                      className={cn(
                        'w-9 h-9 rounded-xl text-sm font-black transition-all',
                        page === p
                          ? 'bg-gradient-to-br from-fuchsia-600 to-pink-500 text-white shadow-[0_4px_14px_-4px_rgba(192,38,211,0.5)] scale-105 ring-1 ring-white/50'
                          : 'border border-pink-200/80 bg-white/80 text-fuchsia-800 hover:bg-gradient-to-br hover:from-fuchsia-50 hover:to-pink-50 shadow-sm'
                      )}
                    >
                      {p}
                    </button>
                  )
                })}
                <button
                  type="button"
                  onClick={() => goToPage(Math.min(totalPages, page + 1))}
                  disabled={page === totalPages}
                  className="w-9 h-9 rounded-xl border border-pink-200/80 bg-white/80 flex items-center justify-center text-fuchsia-700 hover:bg-gradient-to-br hover:from-fuchsia-50 hover:to-pink-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
                  aria-label="다음 페이지"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </section>

        </div>
      </div>
    </div>
  )
}
