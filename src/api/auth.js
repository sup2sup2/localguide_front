import { http, refreshAccessToken, withRefreshLock } from './http'

/**
 * 설정된 소셜 로그인 제공자 목록.
 * @returns {Promise<string[]>} 소문자 id 배열. 예: ["kakao", "google"]
 */
export function getProviders() {
  return http.get('/auth/providers')
}

/**
 * 소셜 로그인 시작 주소(브라우저 이동용, axios로 호출하지 않는다).
 * @param {'kakao'|'google'} provider
 * @returns {string}
 */
export function oauthLoginUrl(provider) {
  return `/oauth2/authorization/${encodeURIComponent(provider)}`
}

/**
 * refresh 쿠키로 access 토큰 재발급. 탭 간 직렬화된 공용 함수를 그대로 쓴다.
 * @returns {Promise<{userId: string, accessToken: string}>}
 */
export function refresh() {
  return refreshAccessToken()
}

/**
 * 가입 동의 제출. 둘 다 true면 가입, 둘 다 false면 가입 취소(null 반환).
 * @param {{termsAgreed: boolean, privacyAgreed: boolean}} body
 * @returns {Promise<{userId: string, accessToken: string}|null>}
 */
export function submitAgreements(body) {
  return http.post('/auth/agreements', body, { noAuth: true, skipAuthRetry: true })
}

/**
 * 로그아웃. userId를 주면 X-Masil-Member 헤더로 보내 다른 회원의 쿠키를 지우지 않게 한다.
 * refresh와 같은 락 안에서 보낸다. 진행 중인 refresh가 있으면 그것이 끝난 뒤에 보내므로,
 * 그 refresh가 받은 새 refresh 쿠키까지 서버에서 정리된다.
 * @param {string} [userId]
 * @returns {Promise<null>}
 */
export function logout(userId) {
  const headers = userId ? { 'X-Masil-Member': String(userId) } : undefined
  return withRefreshLock(() =>
    http.post('/auth/logout', null, { headers, noAuth: true, skipAuthRetry: true }),
  )
}
