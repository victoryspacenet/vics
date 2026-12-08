const COOKIE = 'vics_member'
const COOKIE_MAX_AGE = 60 * 60 * 24 * 400

/** 이 브라우저에서 이메일 회원가입·로그인을 한 적이 있으면 true. */
export function hasMemberDevice() {
  if (typeof document === 'undefined') return false
  return /(?:^|; )vics_member=1(?:;|$)/.test(document.cookie)
}

/** 이메일로 가입한 회원이 이 브라우저를 쓴 것으로 기억한다. */
export function markMemberDevice() {
  if (typeof document === 'undefined') return
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${COOKIE}=1; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${secure}`
  } catch {
    /* ignore */
  }
}
