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

/** @returns {string|null} 현재 access 토큰 */
export function getAccessToken() {
  return accessToken
}

/**
 * access 토큰을 바꾸고 구독자에게 알린다. null이면 비로그인 상태.
 * @param {string|null} token
 */
export function setAccessToken(token) {
  const next = token || null
  if (next === accessToken) return
  accessToken = next
  listeners.forEach((fn) => {
    try {
      fn(next)
    } catch (e) {
      console.error(e)
    }
  })
}

/**
 * 토큰 변경 구독.
 * @param {(token: string|null) => void} fn
 * @returns {() => void} 구독 해제 함수
 */
export function onAccessTokenChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
