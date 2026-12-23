// Access 토큰 저장소 (메모리 전용).
// http.js와 stores/auth.js가 서로를 import하지 않도록 이 모듈만 공유한다.

let accessToken = null
const listeners = new Set()

// 세션 세대 번호. 로그아웃하면 1 늘린다.
// 로그아웃 전에 출발한 refresh·요청의 응답이 늦게 도착해도, 세대가 다르면 그 결과를 버려
// 로그인 상태가 되살아나지 않게 한다(http.js).
let generation = 0

/** @returns {number} 현재 세션 세대 */
export function getSessionGeneration() {
  return generation
}

/** 세션을 끝낸다: 세대를 올리고 토큰을 비운다. */
export function endSession() {
  generation += 1
  setAccessToken(null)
}

// 이 탭의 화면을 쓰던 회원. 로그아웃하거나 세션이 끝나도 남겨 둔다.
// 화면에 남은 글이 다른 회원의 이름으로 저장되지 않게, refresh로 받은 회원과 비교한다(http.js).
let member = null

/** @returns {string|null} */
export function getMember() {
  return member
}

/** @param {string|null} userId 로그인한 회원. 새 로그인이면 앞 회원을 대신한다 */
export function setMember(userId) {
  member = userId == null ? null : String(userId)
}

/** @returns {string|null} 현재 access 토큰 */
export function getAccessToken() {
  return accessToken
}

/**
 * access 토큰을 바꾸고 구독자에게 알린다. null이면 비로그인 상태.
 * @param {string|null} token
 * @param {import('./errors').ApiError} [reason] 토큰을 비운 이유. 화면에 알릴 것이 있을 때만 넘긴다(계정 변경)
 */
export function setAccessToken(token, reason) {
  const next = token || null
  if (next === accessToken) return
  accessToken = next
  listeners.forEach((fn) => {
    try {
      fn(next, reason)
    } catch (e) {
      console.error(e)
    }
  })
}

/**
 * 토큰 변경 구독.
 * @param {(token: string|null, reason?: import('./errors').ApiError) => void} fn
 * @returns {() => void} 구독 해제 함수
 */
export function onAccessTokenChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
