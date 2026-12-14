/**
 * 매치업·페이지 SNS 공유 (웹 + Capacitor 앱)
 *
 * 카카오톡:
 * - localhost dev(브라우저): JS SDK 공유창 (링크는 VITE_SITE_ORIGIN 운영 URL)
 * - victoryspace.net: JS SDK
 * - Capacitor 앱: @capacitor/share (SDK 금지)
 * - 카카오 콘솔: JavaScript SDK 도메인에 http://localhost:5173 등록 필요
 */
import { buildMatchupShareCopy, buildMatchupShareClipText } from './matchupShareCopy'
import {
  buildShareClipText,
  SHARE_CLIP_KAKAO_MATCHUP_TOAST,
  SHARE_CLIP_KAKAO_TOAST,
} from './shareClipText'
import { copyToClipboard } from './utils'
import { getSiteOrigin } from './siteApiBase'
import { fetchMatchupShareBlob } from './matchupShareCompositeBrowser'

/** matchupId → { promise, blob } — 인스타 공유 시 클릭 직후 blob 확보( iOS user gesture ) */
const matchupShareBlobCache = new Map()

function recordShareSuccess(kind = 'matchup') {
  void import('./userShareEvent').then(({ logUserShareEvent }) => logUserShareEvent(kind))
}

const KAKAO_SDK_URL = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.1/kakao.min.js'

let kakaoSdkPromise = null
let kakaoInitKey = null

export async function isNativeCapacitorApp() {
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) return true
    const platform = Capacitor.getPlatform?.()
    return Boolean(platform && platform !== 'web')
  } catch {
    return false
  }
}

/**
 * Capacitor 네이티브 셸 판별 — 개발자 빌드(라이브리로드 등)에서 isNativePlatform()이
 * 예상과 다르게 동작할 수 있어 여러 신호를 함께 확인한다.
 */
function isCapacitorNativeShell() {
  if (typeof window === 'undefined') return false
  const cap = window.Capacitor
  if (!cap) return false
  if (cap.isNativePlatform?.()) return true
  const platform = cap.getPlatform?.()
  // getPlatform()이 'web'이면 브라우저(또는 @capacitor/core만 번들된 PWA)이므로
  // window.Capacitor가 존재해도 네이티브로 취급하지 않는다.
  return Boolean(platform && platform !== 'web')
}

/** iOS 기본 스킴(capacitor://localhost) 등 네이티브 전용 프로토콜 */
function isCapacitorSchemeShell() {
  if (typeof window === 'undefined') return false
  const { protocol } = window.location
  return protocol === 'capacitor:' || protocol === 'ionic:'
}

/** Capacitor androidScheme:https → https://localhost (JS SDK 도메인 등록 불가 → 4011) */
function isCapacitorHttpsLocalhostShell() {
  if (typeof window === 'undefined') return false
  const { protocol, hostname } = window.location
  return protocol === 'https:' && (hostname === 'localhost' || hostname === '127.0.0.1')
}

function isLocalhostHostname() {
  if (typeof window === 'undefined') return false
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1'
}

function getKakaoJsKey() {
  const raw = String(import.meta.env.VITE_KAKAO_JS_KEY || '')
  if (!raw) return ''
  // Netlify/복붙 시 따옴표·개행·제로폭 공백(ZWSP)·BOM이 섞이면 카카오 4011
  const cleaned = raw
    .replace(/^['"]|['"]$/g, '')
    .replace(/[\s\u200B-\u200D\uFEFF]/g, '')
  if (import.meta.env.DEV && cleaned && !/^[0-9a-fA-F]{32}$/.test(cleaned)) {
    console.warn(
      '[kakao-share] VITE_KAKAO_JS_KEY가 일반적인 카카오 키 형식(32자리 16진수)이 아니에요. ' +
        `length=${cleaned.length}. 카카오 콘솔의 "JavaScript 키" 값을 다시 복사해 주세요.`,
    )
  }
  return cleaned
}

function isLocalDevBrowser() {
  return import.meta.env.DEV && isLocalhostHostname()
}

/** Capacitor 스토어 빌드 WebView (https://localhost, DEV=false) */
function isBundledAppLocalhostShell() {
  return !import.meta.env.DEV && isLocalhostHostname()
}

function getKakaoProductionHostnames() {
  const explicit = String(import.meta.env.VITE_KAKAO_SDK_DOMAINS || '').trim()
  if (explicit) {
    return explicit.split(',').map((s) => s.trim()).filter(Boolean)
  }
  const site = getSiteOrigin()
  if (!site) return []
  try {
    return [new URL(site).hostname]
  } catch {
    return []
  }
}

function isNativeOrAppShell() {
  return (
    isCapacitorNativeShell()
    || isCapacitorSchemeShell()
    || isBundledAppLocalhostShell()
    || isCapacitorHttpsLocalhostShell()
  )
}

/** SDK 호출 가능: 운영 웹 또는 npm run dev + localhost (앱 WebView 제외) */
function canUseKakaoJsSdk() {
  if (typeof window === 'undefined') return false
  if (isNativeOrAppShell()) return false
  if (!getKakaoJsKey()) return false
  if (isLocalDevBrowser()) return true
  return isProductionKakaoWebHost()
}

/** 현재 페이지가 카카오 JS SDK를 쓸 수 있는 운영 웹 도메인인지 */
function isProductionKakaoWebHost() {
  if (typeof window === 'undefined') return false
  if (isLocalhostHostname() || isCapacitorNativeShell()) return false
  const host = window.location.hostname
  const allowed = getKakaoProductionHostnames()
  if (!allowed.length) return !isLocalhostHostname()
  return allowed.some((h) => h === host || host === `www.${h}` || h === `www.${host}`)
}

function getPublicShareOrigin() {
  const site = getSiteOrigin()
  if (site) return site.replace(/\/+$/, '')
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin
  return ''
}

const FALLBACK_PUBLIC_ORIGIN = 'https://www.victoryspace.net'

function stripInvisibleChars(value) {
  return String(value || '').replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
}

/** 붙여넣기용 주소 — 줄바꿈·보이지 않는 문자를 빼고, 한 줄의 절대 URL로 맞춘다 */
export function ensureShareableUrl(url) {
  const cleaned = stripInvisibleChars(url).replace(/[\r\n\t]/g, '').trim()
  if (!cleaned) return ''
  if (/^https:\/\//i.test(cleaned)) return cleaned
  if (/^http:\/\//i.test(cleaned)) {
    try {
      const host = new URL(cleaned).hostname
      if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) return cleaned
    } catch {
      /* 상대 경로로 취급 */
    }
    return cleaned.replace(/^http:/i, 'https:')
  }
  const origin = (getPublicShareOrigin() || FALLBACK_PUBLIC_ORIGIN).replace(/\/+$/, '')
  return `${origin}${cleaned.startsWith('/') ? cleaned : `/${cleaned}`}`
}

/** 공유 링크 — VITE_SITE_ORIGIN 기준 운영 URL */
export function resolvePublicShareUrl(url) {
  if (!url || typeof window === 'undefined') return url || ''
  const origin = getPublicShareOrigin()
  try {
    const parsed = new URL(url, window.location.origin)
    if (!origin) return parsed.toString()
    const canonical = new URL(origin)
    const qs = parsed.searchParams.toString()
    return `${canonical.origin}${parsed.pathname}${qs ? `?${qs}` : ''}${parsed.hash}`
  } catch {
    return url
  }
}

/** 랭킹 갤러리 공유 — 랭킹 페이지 URL (항상 /ranking 경로) */
export function getRankingPageShareUrl() {
  if (typeof window === 'undefined') {
    const site = getPublicShareOrigin()
    return site ? `${site}/ranking` : 'https://www.victoryspace.net/ranking'
  }
  const origin = getPublicShareOrigin() || window.location.origin
  try {
    return new URL('/ranking', origin.endsWith('/') ? origin : `${origin}/`).href
  } catch {
    return resolvePublicShareUrl(`${window.location.origin}/ranking`)
  }
}

/** @param {{ rank?: number, nickname?: string, tierName?: string }} opts */
export function buildRankingGalleryShareHeadline(nickname) {
  return nickname ? `${nickname}님의 VICS 랭킹 카드 🏆` : '나의 VICS 랭킹 카드 🏆'
}

export function buildRankingGalleryShareSubline(rank, tierName) {
  return [rank != null ? `#${rank}` : '', tierName || ''].filter(Boolean).join(' · ')
}

/** @param {{ rank?: number, nickname?: string, tierName?: string, cardId?: string }} opts */
export function buildRankingGalleryShareClipText({ nickname, rank, tierName, cardId } = {}) {
  const url = getRankingGallerySharePageUrl({ nickname, rank, tierName, cardId })
  return buildShareClipText({
    headline: buildRankingGalleryShareHeadline(nickname),
    description: buildRankingGalleryShareDescription({ rank, tierName }),
    url,
  })
}

/** @param {{ rank?: number, nickname?: string, tierName?: string }} opts */
export function buildRankingGalleryShareText({ rank, nickname, tierName, cardId } = {}) {
  return buildRankingGalleryShareClipText({ rank, nickname, tierName, cardId })
}

function buildRankingShareQueryString({ nickname, rank, tierName, cardId } = {}) {
  const qs = new URLSearchParams()
  if (rank != null && rank !== '') qs.set('rank', String(rank))
  if (tierName) qs.set('tier', tierName)
  if (nickname) qs.set('nickname', nickname)
  if (cardId) qs.set('sid', String(cardId).slice(0, 12))
  const s = qs.toString()
  return s ? `?${s}` : ''
}

/** 카카오·SNS 링크 미리보기용 공유 URL (OG 주입 — /ranking/share) */
export function getRankingGallerySharePageUrl({ nickname, rank, tierName, cardId } = {}) {
  if (typeof window === 'undefined') {
    const site = getPublicShareOrigin() || 'https://www.victoryspace.net'
    return `${site.replace(/\/+$/, '')}/ranking/share${buildRankingShareQueryString({ nickname, rank, tierName, cardId })}`
  }
  const qs = buildRankingShareQueryString({ nickname, rank, tierName, cardId })
  return resolvePublicShareUrl(`${window.location.origin}/ranking/share${qs}`)
}

/** @param {{ nickname?: string, rank?: number, tierName?: string, thumbnailUrl?: string }} opts */
export function getRankingShareImageUrl({ nickname, rank, tierName, thumbnailUrl } = {}) {
  const origin = getPublicShareOrigin()
  if (!origin) return defaultOgImageUrl()
  const qs = new URLSearchParams()
  if (rank != null && rank !== '') qs.set('rank', String(rank))
  if (tierName) qs.set('tier', tierName)
  if (nickname) qs.set('nickname', nickname)
  if (thumbnailUrl && /^https:\/\//i.test(thumbnailUrl)) qs.set('thumb', thumbnailUrl)
  return `${origin.replace(/\/+$/, '')}/api/ranking-share-image?${qs.toString()}`
}

export function buildRankingGalleryShareDescription({ rank, tierName } = {}) {
  const lines = []
  const sub = buildRankingGalleryShareSubline(rank, tierName)
  if (sub) lines.push(sub)
  lines.push('VictorySpace에서 나도 도전해 보세요 👇')
  return lines.join('\n')
}

function loadKakaoSdkOnce() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.Kakao) return Promise.resolve(window.Kakao)
  if (kakaoSdkPromise) return kakaoSdkPromise
  kakaoSdkPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-kakao-sdk]')
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Kakao))
      existing.addEventListener('error', () => reject(new Error('Kakao SDK')))
      return
    }
    const s = document.createElement('script')
    s.src = KAKAO_SDK_URL
    s.async = true
    s.crossOrigin = 'anonymous'
    s.dataset.kakaoSdk = '1'
    s.onload = () => resolve(window.Kakao)
    s.onerror = () => reject(new Error('Kakao SDK load failed'))
    document.head.appendChild(s)
  })
  return kakaoSdkPromise
}

export const DEFAULT_OG_IMAGE_PATH = '/api/site-og-image'

function defaultOgImageUrl() {
  const origin = getPublicShareOrigin()
  return origin ? `${origin.replace(/\/+$/, '')}${DEFAULT_OG_IMAGE_PATH}` : null
}

export function getMatchupShareImageUrl(matchup, _safeMediaUrlFn) {
  if (!matchup?.id) return null
  const origin = getPublicShareOrigin()
  if (!origin) return null
  // A|VS|B 합성 썸네일 (Netlify function)
  return `${origin.replace(/\/+$/, '')}/api/matchup-share-image?matchupId=${encodeURIComponent(matchup.id)}&v=4`
}

/** 카카오·링크 미리보기용 공유 URL (OG 주입 — /matchup/share/:id) */
export function getMatchupSharePageUrl(matchupId) {
  if (!matchupId) return ''
  const id = encodeURIComponent(String(matchupId))
  if (typeof window === 'undefined') {
    const site = getPublicShareOrigin() || FALLBACK_PUBLIC_ORIGIN
    return ensureShareableUrl(`${site.replace(/\/+$/, '')}/matchup/share/${id}`)
  }
  return ensureShareableUrl(resolvePublicShareUrl(`${window.location.origin}/matchup/share/${id}`))
}

/** 매치업 상세 페이지 URL (앱 내 이동·북마크) */
export function getMatchupDetailPageUrl(matchupId) {
  if (!matchupId) return ''
  const id = encodeURIComponent(String(matchupId))
  if (typeof window === 'undefined') {
    const site = getPublicShareOrigin() || 'https://www.victoryspace.net'
    return `${site.replace(/\/+$/, '')}/matchup/${id}`
  }
  return resolvePublicShareUrl(`${window.location.origin}/matchup/${id}`)
}

/** @param {{ matchupId: string, matchup?: object }} opts */
export async function warmMatchupSharePreview({ matchupId, matchup } = {}) {
  const id = matchupId || matchup?.id
  if (!id) return

  const shareUrl = getMatchupSharePageUrl(id)
  const imageUrl = matchup
    ? getMatchupShareImageUrl(matchup)
    : (() => {
        const origin = getPublicShareOrigin()
        return origin
          ? `${origin.replace(/\/+$/, '')}/api/matchup-share-image?matchupId=${encodeURIComponent(String(id))}&v=4`
          : null
      })()

  const tasks = []
  if (shareUrl && /^https:\/\//i.test(shareUrl)) {
    tasks.push(fetch(shareUrl, { mode: 'no-cors', cache: 'no-store' }).catch(() => {}))
  }
  if (imageUrl && /^https:\/\//i.test(imageUrl)) {
    tasks.push(fetch(imageUrl, { mode: 'no-cors', cache: 'no-store' }).catch(() => {}))
  }
  await Promise.allSettled(tasks)
}

const MATCHUP_SHARE_SELECT =
  'id, title, status, left_label, right_label, left_type, right_type, left_text, right_text, is_complete, expires_at, total_votes, challenger_forfeit_at'

async function resolveMatchupForShare(matchupId, matchup) {
  const hasShareFields =
    matchup &&
    (matchup.left_type != null ||
      matchup.title ||
      matchup.left_text ||
      matchup.right_type != null)
  if (hasShareFields) return matchup
  try {
    const { supabase } = await import('./supabase')
    const { data } = await supabase
      .from('matchups')
      .select(MATCHUP_SHARE_SELECT)
      .eq('id', matchupId)
      .maybeSingle()
    return data || matchup || null
  } catch {
    return matchup || null
  }
}

const SHARE_LINK_COPIED_TOAST =
  '링크를 복사했어요. 인스타 스토리 링크 추가에 그대로 붙여 넣으세요'

/** @param {{ matchupId: string, matchup?: object, showToast?: (msg: string, type?: string) => void }} opts */
export async function copyMatchupShareLink({ matchupId, matchup, showToast }) {
  const url = ensureShareableUrl(getMatchupSharePageUrl(matchupId))
  if (!url || !/^https?:\/\//i.test(url) || /[\r\n]/.test(url)) {
    showToast?.('공유 링크를 만들 수 없어요', 'error')
    return false
  }
  // 인스타 스토리 '링크 추가'는 한 줄 URL만 받는다. 제목·설명이 앞에 붙으면
  // 칸이 끝부분만 남겨 share/ 부터 붙여지고 링크가 거절된다.
  // 복사보다 네트워크를 먼저 기다리면 사용자 제스처가 끊긴다. 주소만 바로 복사한다.
  try {
    await copyToClipboard(url)
  } catch {
    showToast?.('복사에 실패했어요. 주소창의 링크를 직접 복사해 주세요', 'error')
    return false
  }
  showToast?.(SHARE_LINK_COPIED_TOAST, 'success')
  const hasShareFields =
    matchup &&
    (matchup.left_type != null ||
      matchup.title ||
      matchup.left_text ||
      matchup.right_type != null)
  void (async () => {
    const resolved = hasShareFields ? matchup : await resolveMatchupForShare(matchupId, matchup)
    await warmMatchupSharePreview({ matchupId, matchup: resolved })
  })()
  return true
}

function resolveHttpsShareImageUrl(imageUrl) {
  const candidates = [imageUrl, defaultOgImageUrl()].filter(Boolean)
  for (const raw of candidates) {
    if (typeof raw === 'string' && /^https:\/\//i.test(raw)) return raw
  }
  return null
}

/** 카카오 피드 공유용 — 링크·이미지는 https 운영 도메인 권장 */
function getKakaoFeedShareOrigin() {
  const site = getSiteOrigin()
  if (site && /^https:\/\//i.test(site)) return site
  if (typeof window !== 'undefined' && /^https:\/\//i.test(window.location.origin)) {
    if (!isLocalhostHostname()) return window.location.origin
  }
  return ''
}

function validateKakaoSdkSharePayload({ url, imageUrl }) {
  const jsKey = getKakaoJsKey()
  if (!jsKey) return { ok: false, reason: 'no-key' }
  if (isNativeOrAppShell()) return { ok: false, reason: 'app-shell' }

  const feedOrigin = getKakaoFeedShareOrigin()
  if (!feedOrigin) {
    return { ok: false, reason: 'no-https-origin' }
  }

  const shareUrl = resolvePublicShareUrl(url)
  if (!shareUrl || !/^https:\/\//i.test(shareUrl)) {
    return { ok: false, reason: 'http-share-url' }
  }

  const img = resolveHttpsShareImageUrl(imageUrl)
  if (!img) return { ok: false, reason: 'http-image-url' }

  return { ok: true, shareUrl, imageUrl: img }
}

function resolveShareImageUrl(imageUrl) {
  return imageUrl || defaultOgImageUrl()
}

async function resolveShareBlob({ imageUrl, matchup, safeMediaUrlFn }) {
  return fetchMatchupShareBlob({
    imageUrl: resolveShareImageUrl(imageUrl),
    matchup,
    safeMediaUrlFn,
    baseOrigin: getPublicShareOrigin(),
  })
}

/**
 * VS 합성 JPEG 미리 생성 — 도전자 모집·인스타 공유 모달 열릴 때 호출
 * @returns {Promise<Blob|null>}
 */
export function warmMatchupShareBlob({ matchup, safeMediaUrlFn, imageUrl } = {}) {
  if (!matchup?.id) return Promise.resolve(null)
  const key = String(matchup.id)
  const existing = matchupShareBlobCache.get(key)
  if (existing?.promise) return existing.promise

  const resolvedImageUrl = imageUrl ?? getMatchupShareImageUrl(matchup, safeMediaUrlFn)
  const ctx = { imageUrl: resolvedImageUrl, matchup, safeMediaUrlFn }

  const promise = resolveShareBlob(ctx)
    .then((blob) => {
      if (!blob || blob.size < 500) throw new Error('invalid share blob')
      matchupShareBlobCache.set(key, { promise: Promise.resolve(blob), blob })
      return blob
    })
    .catch((err) => {
      matchupShareBlobCache.delete(key)
      throw err
    })

  matchupShareBlobCache.set(key, { promise, blob: null })
  return promise
}

export function isMatchupShareBlobReady(matchupId) {
  if (!matchupId) return false
  return Boolean(matchupShareBlobCache.get(String(matchupId))?.blob)
}

async function resolveShareBlobCached(ctx) {
  const id = ctx.matchup?.id
  if (id) {
    const entry = matchupShareBlobCache.get(String(id))
    if (entry?.blob) return entry.blob
    if (entry?.promise) return entry.promise
  }
  return warmMatchupShareBlob(ctx)
}

async function blobToShareFile(blob) {
  return new File([blob], 'vics-matchup-vs.jpg', { type: blob.type || 'image/jpeg' })
}

function blobToDataUri(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error || new Error('blob read failed'))
    reader.readAsDataURL(blob)
  })
}

const NATIVE_GALLERY_ALBUM_NAME = 'VICS'

/** Android: 앱 전용 앨범(`VICS`)이 없으면 만들고 identifier를 반환. iOS는 앨범 없이도 저장 가능. */
async function ensureNativeGalleryAlbumId(Media, Capacitor) {
  if (Capacitor.getPlatform() !== 'android') return undefined
  const findAlbum = async () => {
    const { albums } = await Media.getAlbums()
    const { path: albumsPath } = await Media.getAlbumsPath()
    return albums.find(
      (a) => a.name === NATIVE_GALLERY_ALBUM_NAME && a.identifier.startsWith(albumsPath),
    )
  }
  const existing = await findAlbum()
  if (existing) return existing.identifier
  await Media.createAlbum({ name: NATIVE_GALLERY_ALBUM_NAME })
  const created = await findAlbum()
  return created?.identifier
}

/**
 * Capacitor 네이티브 앱(WebView)에서는 `<a download>`·`navigator.share` 파일 첨부가
 * 안정적으로 동작하지 않아, 사진첩(카메라 롤)에 직접 저장한다 (`@capacitor-community/media`).
 * 웹(모바일 브라우저·PC)에서는 지원되지 않으므로 호출 전 네이티브 여부를 확인해야 한다.
 * @param {Blob} blob
 * @param {{ fileName?: string }} [opts]
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
export async function saveImageBlobToNativeGallery(blob, { fileName = 'vics-matchup-vs', useAppAlbum = false } = {}) {
  try {
    const [{ Media }, { Capacitor }] = await Promise.all([
      import('@capacitor-community/media'),
      import('@capacitor/core'),
    ])
    const dataUri = await blobToDataUri(blob)
    const albumIdentifier = useAppAlbum
      ? await ensureNativeGalleryAlbumId(Media, Capacitor)
      : undefined
    await Media.savePhoto({
      path: dataUri,
      fileName,
      ...(albumIdentifier ? { albumIdentifier } : {}),
    })
    return { ok: true }
  } catch (e) {
    console.warn('[socialShare] saveImageBlobToNativeGallery failed', e)
    return { ok: false, reason: e?.code || e?.message || 'save-failed' }
  }
}

export function isMobileShareDevice() {
  if (typeof navigator === 'undefined') return false
  return isIosDevice() || isAndroidDevice()
}

/** 모바일 브라우저 — Web Share(이미지 저장) 또는 download fallback */
export async function saveImageBlobToMobileWebGallery(blob, { fileName = 'vics-matchup-vs.jpg' } = {}) {
  const file = await blobToShareFile(blob)
  const payload = { files: [file] }

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      if (!navigator.canShare || navigator.canShare(payload)) {
        await navigator.share(payload)
        return { ok: true, method: 'mobile-web-share' }
      }
    } catch (e) {
      if (e?.name === 'AbortError') return { ok: false, reason: 'cancelled' }
    }
  }

  try {
    const dataUri = await blobToDataUri(blob)
    const link = document.createElement('a')
    link.href = dataUri
    link.download = fileName.endsWith('.jpg') ? fileName : `${fileName}.jpg`
    link.rel = 'noopener'
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    return { ok: true, method: 'download' }
  } catch {
    /* data URI download blocked — object URL fallback (Android 등) */
  }

  let objectUrl = ''
  try {
    objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = fileName.endsWith('.jpg') ? fileName : `${fileName}.jpg`
    link.rel = 'noopener'
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5000)
    return { ok: true, method: 'object-url-download' }
  } catch (e) {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    return { ok: false, reason: e?.message || 'download-failed' }
  }
}

export async function isNativeGallerySaveContext() {
  return isNativeOrAppShell() || await isNativeCapacitorApp()
}

/**
 * 인스타 공유 — VS 합성 이미지를 갤러리(카메라 롤)에 저장한 뒤 인스타 앱 스토리/게시 화면으로 연다.
 * (모바일 브라우저·Capacitor 앱 공통 — Web Share 파일 첨부 우회)
 */
async function shareViaInstagramGalleryFlow({
  shareImageCtx,
  url,
  notify,
  preferStory = true,
}) {
  const bareUrl = ensureShareableUrl(url)
  const copyBareUrl = () => {
    if (!bareUrl || !/^https?:\/\//i.test(bareUrl) || /[\r\n]/.test(bareUrl)) {
      return Promise.reject(new Error('bad share url'))
    }
    return copyToClipboard(bareUrl)
  }

  let blob
  try {
    blob = await resolveShareBlobCached(shareImageCtx)
  } catch (e) {
    console.warn('[socialShare] instagram image resolve failed', e)
    try {
      await copyBareUrl()
      notify('링크는 복사됐어요. 이미지 생성에 실패했어요 — 다시 시도해 주세요 📋', 'info')
    } catch {
      notify('이미지 생성에 실패했어요. 다시 시도해 주세요', 'error')
    }
    return
  }

  let linkCopied = false
  try {
    await copyBareUrl()
    linkCopied = true
  } catch {
    linkCopied = false
  }

  const fileName = 'vics-matchup-vs'
  let imageSaved = false
  const isNative = await isNativeGallerySaveContext()

  if (isNative) {
    const saved = await saveImageBlobToNativeGallery(blob, { fileName, useAppAlbum: false })
    imageSaved = saved.ok
    if (!saved.ok) {
      console.warn('[socialShare] native gallery save failed', saved.reason)
    }
  } else if (isMobileShareDevice()) {
    const saved = await saveImageBlobToMobileWebGallery(blob, { fileName: `${fileName}.jpg` })
    imageSaved = saved.ok
    if (!saved.ok && saved.reason !== 'cancelled') {
      console.warn('[socialShare] mobile web gallery save failed', saved.reason)
    }
    if (saved.reason === 'cancelled') return
  } else {
    try {
      await saveShareImageToDevice(shareImageCtx)
      imageSaved = true
    } catch {
      imageSaved = false
    }
  }

  if (imageSaved) {
    if (isNative) {
      notify('VS 합성 이미지를 사진첩에 저장했어요! 인스타에서 방금 저장한 사진을 선택해 올려 주세요 📸', 'success')
    } else if (isMobileShareDevice()) {
      notify(
        isIosDevice()
          ? '「이미지 저장」을 선택한 뒤, 인스타 앱을 열어 스토리·게시물에 올려 주세요 📸 (링크도 복사됨)'
          : '공유 창에서 이미지를 저장한 뒤, 인스타 앱을 직접 열어 스토리·게시물에 올려 주세요 📸 (링크도 복사됨)',
        linkCopied ? 'success' : 'info',
      )
    } else {
      notify(
        linkCopied
          ? 'VS 합성 이미지(다운로드) + 링크 복사 완료! 인스타 새 게시물에 올려 주세요 📸'
          : 'VS 합성 이미지(다운로드) 완료! 링크는 주소창 URL을 복사해 주세요 📸',
        linkCopied ? 'success' : 'info',
      )
    }

    // Capacitor 앱만 저장 직후 인스타 딥링크 — 모바일 Chrome 등은 저장 UI 전환을 막음
    if (isNative) {
      const postSaveDelayMs = isIosDevice() ? 1200 : 700
      await new Promise((resolve) => setTimeout(resolve, postSaveDelayMs))
      void tryOpenInstagramApp({ preferStory })
    }
    recordShareSuccess('matchup')
    return
  }

  if (linkCopied) {
    notify('링크는 복사됐어요. 이미지 저장만 실패했어요 — 다시 눌러 주세요 📋', 'info')
  } else {
    try {
      await copyBareUrl()
      notify('이미지 저장에 실패했어요. 링크만 복사했습니다 — 다시 시도해 주세요 📋', 'info')
    } catch {
      notify('이미지 저장에 실패했어요. 다시 시도해 주세요', 'error')
    }
  }
}

/** 모바일 네이티브 공유 시 VS 합성 JPEG 첨부 (인스타·페북·X 앱 등) */
async function tryNativeShareWithImage({ safeTitle, url, imageUrl, matchup, safeMediaUrlFn, notify }) {
  if (typeof navigator === 'undefined' || !navigator.share) return false
  try {
    const blob = await resolveShareBlob({ imageUrl, matchup, safeMediaUrlFn })
    const file = await blobToShareFile(blob)
    const payload = { text: `${safeTitle}\n${url}`, files: [file] }
    if (navigator.canShare && !navigator.canShare(payload)) return false
    await navigator.share(payload)
    notify('공유했어요')
    recordShareSuccess('matchup')
    return true
  } catch {
    return false
  }
}

async function saveShareImageToDevice({ imageUrl, matchup, safeMediaUrlFn }) {
  const blob = await resolveShareBlob({ imageUrl, matchup, safeMediaUrlFn })
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = 'vics-matchup-vs.jpg'
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(objectUrl), 3000)
}

const INSTAGRAM_WEB_FALLBACK = 'https://www.instagram.com/'

function isIosDevice() {
  return typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent)
}

function isAndroidDevice() {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
}

/** @param {{ preferStory?: boolean }} opts — story-camera vs feed camera */
function getInstagramAppUrl({ preferStory = true } = {}) {
  if (isAndroidDevice()) {
    const path = preferStory ? 'story-camera' : 'camera'
    const fallback = encodeURIComponent(INSTAGRAM_WEB_FALLBACK)
    return `intent://${path}/#Intent;package=com.instagram.android;scheme=instagram;S.browser_fallback_url=${fallback};end`
  }
  if (isIosDevice()) {
    return preferStory ? 'instagram://story-camera' : 'instagram://camera'
  }
  return INSTAGRAM_WEB_FALLBACK
}

/**
 * 합성/스토리 이미지 저장 후 인스타 앱 딥링크 — 미설치·실패 시 웹 fallback
 * @param {{ preferStory?: boolean, fallbackMs?: number }} opts
 */
export async function tryOpenInstagramApp({ preferStory = true, fallbackMs = 1600 } = {}) {
  if (typeof window === 'undefined') return

  const isMobile = isIosDevice() || isAndroidDevice()
  if (!isMobile) {
    window.open(INSTAGRAM_WEB_FALLBACK, '_blank', 'noopener,noreferrer')
    return
  }

  let appUrl = getInstagramAppUrl({ preferStory })
  // Capacitor WebView: intent:// 대신 instagram:// scheme
  if (await isNativeGallerySaveContext()) {
    appUrl = preferStory ? 'instagram://story-camera' : 'instagram://camera'
  }

  let cleared = false
  const clear = () => {
    if (cleared) return
    cleared = true
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', onHide)
    window.removeEventListener('pagehide', clear)
  }
  const onHide = () => {
    if (document.hidden) clear()
  }

  const timer = window.setTimeout(() => {
    clear()
    window.open(INSTAGRAM_WEB_FALLBACK, '_blank', 'noopener,noreferrer')
  }, fallbackMs)

  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', clear)

  try {
    window.location.assign(appUrl)
  } catch {
    clear()
    window.open(INSTAGRAM_WEB_FALLBACK, '_blank', 'noopener,noreferrer')
  }
}

async function tryCapacitorShare({ url, notify }) {
  try {
    const { Share } = await import('@capacitor/share')
    await Share.share({ url, dialogTitle: '공유하기' })
    notify('공유했어요')
    recordShareSuccess('matchup')
    return true
  } catch (e) {
    const msg = String(e?.message || e || '')
    if (/cancel/i.test(msg)) return true
    return false
  }
}

function kakaoSdkSkipMessage(reason) {
  switch (reason) {
    case 'no-key':
      return '카카오 JavaScript 키가 없어요. .env.local에 VITE_KAKAO_JS_KEY를 넣고 dev 서버를 재시작해 주세요.'
    case 'app-shell':
      return '앱에서는 카카오톡을 선택해 링크를 공유해 주세요.'
    case 'no-https-origin':
      return '로컬에서는 VITE_SITE_ORIGIN=https://www.victoryspace.net 을 .env.local에 설정해야 카카오 공유가 됩니다.'
    case 'http-share-url':
    case 'http-image-url':
      return '공유 링크·썸네일은 https 운영 URL이 필요해요. VITE_SITE_ORIGIN을 확인해 주세요.'
    default:
      return '카카오 공유창을 열지 못했어요. 링크 복사로 공유해 주세요.'
  }
}

function isKakao4011Error(err) {
  const text = `${err?.code ?? ''} ${err?.message ?? ''} ${String(err ?? '')}`
  return /4011|wrong appKey|잘못.*앱 키|invalid.*app key/i.test(text)
}

function getCapacitorDebugInfo() {
  if (typeof window === 'undefined') return { hasGlobal: false }
  const cap = window.Capacitor
  if (!cap) return { hasGlobal: false }
  return {
    hasGlobal: true,
    isNativePlatform: (() => {
      try { return Boolean(cap.isNativePlatform?.()) } catch { return 'error' }
    })(),
    platform: (() => {
      try { return cap.getPlatform?.() } catch { return 'error' }
    })(),
  }
}

function logKakaoShareDiagnostics(context, extra = {}) {
  if (typeof window === 'undefined') return
  const key = getKakaoJsKey()
  // eslint-disable-next-line no-console
  console.info('[kakao-share]', context, {
    origin: window.location.origin,
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    canUseSdk: canUseKakaoJsSdk(),
    isAppShell: isNativeOrAppShell(),
    capacitor: getCapacitorDebugInfo(),
    keyLength: key.length,
    keyLooksValid: /^[0-9a-fA-F]{32}$/.test(key),
    keyPrefix: key ? `${key.slice(0, 6)}…${key.slice(-4)}` : '(empty)',
    shareOrigin: getPublicShareOrigin(),
    ...extra,
  })
}

function ensureKakaoInitialized(Kakao, jsKey) {
  if (Kakao.isInitialized() && kakaoInitKey === jsKey) return
  if (Kakao.isInitialized() && typeof Kakao.cleanup === 'function') {
    try {
      Kakao.cleanup()
    } catch {
      /* ignore */
    }
  }
  Kakao.init(jsKey)
  kakaoInitKey = jsKey
}

async function runKakaoFeedSdkShare({
  safeTitle,
  description = '',
  url,
  imageUrl,
  buttonTitle = '보러 가기',
  notify,
}) {
  const jsKey = getKakaoJsKey()
  if (!jsKey || !canUseKakaoJsSdk()) return { ok: false, reason: 'sdk-unavailable' }

  const payload = validateKakaoSdkSharePayload({ url, imageUrl })
  if (!payload.ok) {
    return { ok: false, reason: payload.reason }
  }

  logKakaoShareDiagnostics('before-send', { shareUrl: payload.shareUrl, imageUrl: payload.imageUrl })
  try {
    const Kakao = await loadKakaoSdkOnce()
    ensureKakaoInitialized(Kakao, jsKey)
    if (!Kakao.isInitialized()) {
      return { ok: false, reason: 'init-failed' }
    }
    await Kakao.Share.sendDefault({
      objectType: 'feed',
      content: {
        title: safeTitle,
        description: description || '',
        imageUrl: payload.imageUrl,
        link: { mobileWebUrl: payload.shareUrl, webUrl: payload.shareUrl },
      },
      buttons: [{ title: buttonTitle, link: { mobileWebUrl: payload.shareUrl, webUrl: payload.shareUrl } }],
    })
    return { ok: true }
  } catch (e) {
    // 항상(운영 포함) 출력 — 콘솔에서 실제 code·msg를 확인해 카카오 콘솔 설정과 대조
    console.error('[kakao-share] sendDefault failed', {
      code: e?.code,
      message: e?.message,
      raw: e,
    })
    logKakaoShareDiagnostics('after-fail', { shareUrl: payload.shareUrl, imageUrl: payload.imageUrl })
    if (isKakao4011Error(e)) {
      notify?.(
        '카카오 4011: 앱 키가 잘못됐거나(REST API 키 등) 해당 앱에서 "카카오톡 공유" 제품이 비활성화 상태일 수 있어요. 브라우저 콘솔의 [kakao-share] 로그를 확인해 주세요.',
        'error',
      )
      return { ok: false, reason: '4011' }
    }
    return { ok: false, reason: 'sdk-error' }
  }
}

export async function warmRankingSharePreview({ sharePageUrl, imageUrl } = {}) {
  const tasks = []
  if (sharePageUrl && /^https:\/\//i.test(sharePageUrl)) {
    tasks.push(fetch(sharePageUrl, { mode: 'no-cors', cache: 'no-store' }).catch(() => {}))
  }
  if (imageUrl && /^https:\/\//i.test(imageUrl)) {
    tasks.push(fetch(imageUrl, { mode: 'no-cors', cache: 'no-store' }).catch(() => {}))
  }
  await Promise.allSettled(tasks)
}

/**
 * 매치업 상세 카카오 공유와 동일 — SDK → Web Share → 클립(제목·설명·URL) 폴백
 */
async function shareKakaoWithClipFallback({
  safeTitle,
  description = '',
  url,
  imageUrl,
  buttonTitle = '보러 가기',
  clipText,
  showToast,
  recordKind = 'matchup',
  copyToast = SHARE_CLIP_KAKAO_TOAST,
}) {
  const notify = (msg, type = 'success') => showToast?.(msg, type)
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  const resolvedClip =
    clipText || buildShareClipText({ headline: safeTitle, description, url })

  const copyLink = async (hint) => {
    try {
      await copyToClipboard(resolvedClip)
      notify(hint || copyToast)
      recordShareSuccess(recordKind)
    } catch {
      notify('복사에 실패했어요. 주소창의 링크를 직접 복사해 주세요', 'error')
    }
  }

  const tryWebShare = async () => {
    if (!navigator.share) return false
    // clip 안에 이미 제목과 URL이 들어 있다. title·url을 함께 넘기면 카톡이 앞뒤로 덧붙여
    // "제목 - 제목 … URL URL" 처럼 중복되므로 text 하나만 넘긴다.
    const payload = { text: resolvedClip }
    try {
      if (navigator.canShare && !navigator.canShare(payload)) return false
      await navigator.share(payload)
      notify('공유했어요')
      recordShareSuccess(recordKind)
      return true
    } catch (e) {
      if (e?.name === 'AbortError') return true
      return false
    }
  }

  const trySdk = () =>
    runKakaoFeedSdkShare({
      safeTitle,
      description,
      url,
      imageUrl,
      buttonTitle,
      notify,
    })

  const handleSdkFallback = async (sdk, copyHint) => {
    if (sdk.ok) {
      recordShareSuccess(recordKind)
      return true
    }
    if (sdk.reason === '4011') {
      await copyLink(copyHint || '운영 링크를 복사했어요. JavaScript 키를 확인한 뒤 dev 서버를 재시작해 주세요 📋')
      return true
    }
    if (['no-key', 'no-https-origin', 'http-share-url', 'http-image-url', 'app-shell'].includes(sdk.reason)) {
      notify?.(kakaoSdkSkipMessage(sdk.reason), 'info')
      await copyLink(copyHint)
      return true
    }
    return false
  }

  const isNative = isNativeOrAppShell() || (await isNativeCapacitorApp())
  logKakaoShareDiagnostics('kakao-share-start', { isNative, isMobile })

  if (isNative) {
    if (await tryCapacitorShare({ url, notify })) {
      recordShareSuccess(recordKind)
      return
    }
    if (isMobile && (await tryWebShare())) return
    await copyLink('링크를 복사했어요. 카카오톡에 붙여넣어 주세요 📋')
    return
  }

  if (!isMobile) {
    const sdk = await trySdk()
    if (await handleSdkFallback(sdk, '운영 링크를 복사했어요. 키 수정 후 dev 서버를 재시작해 주세요 📋')) return
  }

  if (isMobile && (await tryWebShare())) return

  const sdk = await trySdk()
  if (await handleSdkFallback(sdk, copyToast)) return

  await copyLink(
    isLocalDevBrowser()
      ? '공유창을 열지 못했어요. 운영 링크를 복사했습니다 — JavaScript 키·http://localhost:5173 등록을 확인해 주세요 📋'
      : copyToast,
  )
}

/**
 * @param {'kakao'|'facebook'|'twitter'|'instagram'} platform
 * @param {{ title: string, url: string, imageUrl?: string | null, matchup?: object, safeMediaUrlFn?: (url: string) => string, showToast?: (msg: string, type?: string) => void }} opts
 */
export async function shareMatchupToSns(platform, opts) {
  const { title, url: rawUrl, imageUrl, matchup, safeMediaUrlFn, showToast } = opts
  const url = resolvePublicShareUrl(rawUrl)
  const enc = encodeURIComponent
  const shareCopy = matchup ? buildMatchupShareCopy(matchup, { title }) : null
  const safeTitle = (shareCopy?.ogTitle || title || 'VICS 매치업').trim()
  const shareDescription = (shareCopy?.ogDescription || opts.description || '').trim()
  const notify = (msg, type = 'success') => showToast?.(msg, type)
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  const shareImageCtx = { imageUrl, matchup, safeMediaUrlFn }

  const copyLink = async (hint) => {
    try {
      const clipText =
        matchup
          ? buildMatchupShareClipText({ matchup, url })
          : buildShareClipText({ headline: safeTitle, description: shareDescription, url })
      await copyToClipboard(clipText)
      notify(hint || SHARE_CLIP_KAKAO_MATCHUP_TOAST)
      recordShareSuccess('matchup')
    } catch {
      notify('복사에 실패했어요. 주소창의 링크를 직접 복사해 주세요', 'error')
    }
  }

  switch (platform) {
    case 'kakao': {
      await shareKakaoWithClipFallback({
        safeTitle,
        description: shareDescription,
        url,
        imageUrl,
        buttonTitle: '매치업 보기',
        clipText: matchup
          ? buildMatchupShareClipText({ matchup, url })
          : buildShareClipText({ headline: safeTitle, description: shareDescription, url }),
        showToast,
        recordKind: 'matchup',
        copyToast: SHARE_CLIP_KAKAO_MATCHUP_TOAST,
      })
      return
    }
    case 'facebook': {
      if (isMobile && await tryNativeShareWithImage({ safeTitle, url, notify, ...shareImageCtx })) return
      window.open(
        `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
        '_blank',
        'noopener,noreferrer,width=600,height=460',
      )
      notify('링크 미리보기에 VS 합성 썸네일이 표시돼요')
      return
    }
    case 'twitter': {
      if (isMobile && await tryNativeShareWithImage({ safeTitle, url, notify, ...shareImageCtx })) return
      const text = `${safeTitle}\n${url}`
      window.open(
        `https://x.com/intent/post?text=${enc(text)}`,
        '_blank',
        'noopener,noreferrer,width=550,height=420',
      )
      notify('게시 후 카드 미리보기에 VS 합성 썸네일이 표시돼요')
      return
    }
    case 'instagram': {
      await shareViaInstagramGalleryFlow({
        shareImageCtx,
        url,
        notify,
        preferStory: true,
      })
      return
    }
    default:
      await copyLink()
  }
}

/**
 * 랭킹 갤러리 — 링크 카드(OG) 공유
 * 카카오 JS SDK(4011) 없이 URL 공유·복사만 사용 → 채팅에 붙이면 클릭 가능한 미리보기 카드
 * @param {{ nickname?: string, rank?: number, tierName?: string, thumbnailUrl?: string, showToast?: (msg: string, type?: string) => void }} opts
 */
export async function shareRankingGallery({ nickname, rank, tierName, cardId, showToast }) {
  const safeTitle = buildRankingGalleryShareHeadline(nickname)
  const description = buildRankingGalleryShareDescription({ rank, tierName })
  const sharePageUrl = getRankingGallerySharePageUrl({ nickname, rank, tierName, cardId })
  const imageUrl = getRankingShareImageUrl({ nickname, rank, tierName })
  const clipText = buildRankingGalleryShareClipText({ nickname, rank, tierName, cardId })

  await warmRankingSharePreview({ sharePageUrl, imageUrl })

  await shareKakaoWithClipFallback({
    safeTitle,
    description,
    url: sharePageUrl,
    imageUrl,
    buttonTitle: '랭킹 보기',
    clipText,
    showToast,
    recordKind: 'ranking',
    copyToast: SHARE_CLIP_KAKAO_TOAST,
  })
}

/**
 * OG 미리보기 + 클릭 가능한 URL 공유 (성향 리포트·랭킹 등)
 * @param {{
 *   title: string,
 *   description?: string,
 *   url: string,
 *   imageUrl?: string,
 *   buttonTitle?: string,
 *   shareFile?: File | null,
 *   showToast?: (msg: string, type?: string) => void,
 *   recordKind?: string,
 * }} opts
 */
export async function shareClickableLinkCard({
  title,
  description = '',
  url: rawUrl,
  imageUrl,
  buttonTitle = '보러 가기',
  shareFile = null,
  showToast,
  recordKind = 'tendency',
}) {
  const url = resolvePublicShareUrl(rawUrl)
  const safeTitle = (title || 'VictorySpace').trim()
  const notify = (msg, type = 'success') => showToast?.(msg, type)
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  const ogImage = imageUrl
    ? resolvePublicShareUrl(imageUrl)
    : resolvePublicShareUrl(`${getPublicShareOrigin()}${DEFAULT_OG_IMAGE_PATH}`)
  const clipText = buildShareClipText({ headline: safeTitle, description, url })

  if (shareFile && isMobile && typeof navigator !== 'undefined' && navigator.share) {
    // clipText가 제목·URL을 이미 포함 → title·url 중복 전달 금지
    const payload = { text: clipText, files: [shareFile] }
    try {
      if (!navigator.canShare || navigator.canShare(payload)) {
        await navigator.share(payload)
        notify('이미지와 링크가 공유됐어요!')
        recordShareSuccess(recordKind)
        return
      }
    } catch (e) {
      if (e?.name === 'AbortError') return
    }
  }

  await shareKakaoWithClipFallback({
    safeTitle,
    description,
    url,
    imageUrl: ogImage,
    buttonTitle,
    clipText,
    showToast,
    recordKind,
    copyToast: SHARE_CLIP_KAKAO_TOAST,
  })
}

/** @param {File} file @param {string} [filename] */
export function downloadShareFile(file, filename) {
  if (!file || typeof document === 'undefined') return
  const objectUrl = URL.createObjectURL(file)
  try {
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = filename || file.name || 'vics-share.png'
    anchor.rel = 'noopener'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
