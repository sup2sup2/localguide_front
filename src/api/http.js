// axios 인스턴스와 공통 처리
// - 응답 래퍼 {success, code, message, data}를 풀어 data만 돌려준다.
// - 실패는 ApiError(status, code, message)로 던진다.
// - 요청마다 메모리의 access 토큰을 Authorization: Bearer로 붙인다.
// - 401이면 refresh 후 원 요청을 1회 재시도한다. (refresh, agreements, logout 자신은 재시도하지 않음)
// - refresh로 받은 회원이 이 탭의 화면을 쓰던 회원과 다르면(다른 탭에서 다른 계정으로 로그인) 그 토큰을 쓰지 않고
//   ACCOUNT_CHANGED로 끝낸다. 화면에 남은 글이 다른 회원의 이름으로 저장되지 않게 한다.
// - refresh는 같은 탭에서는 진행 중인 Promise를 공유하고, 탭 간에는 락으로 직렬화한다.

import axios from 'axios'
import { getAccessToken, getMember, getSessionGeneration, setAccessToken, setMember } from './token'
import { withCrossTabLock } from './lock'

export const API_BASE = '/api/v1'
const REFRESH_URL = '/auth/refresh'
const REFRESH_LOCK = 'masil-refresh'

// 재시도하면 안 되는 경로. 쿠키·임시 세션으로 동작하고, 401이 곧 최종 결과다.
const NO_RETRY_PATHS = ['/auth/refresh', '/auth/agreements', '/auth/logout']

export class ApiError extends Error {
  /**
   * @param {number} status HTTP 상태. 네트워크 오류는 0
   * @param {string} code 백엔드 에러 코드 또는 NETWORK_ERROR, TIMEOUT, CANCELED, UNKNOWN
   * @param {string} message 서버 메시지(개발용). 화면 문구는 errors.js의 messageOf를 쓴다
   * @param {*} [cause]
   */
  constructor(status, code, message, cause) {
    super(message || code)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    if (cause) this.cause = cause
  }
}

/** @param {*} e */
export function isApiError(e) {
  return e instanceof ApiError
}

/** 요청이 AbortController 등으로 취소됐는지 */
export function isCanceled(e) {
  return e instanceof ApiError && e.code === 'CANCELED'
}

export const http = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 15000,
})

function pathOf(config) {
  return (config.url || '').split('?')[0]
}

function isNoRetry(config) {
  return config.skipAuthRetry === true || NO_RETRY_PATHS.includes(pathOf(config))
}

http.interceptors.request.use((config) => {
  // noAuth: refresh·agreements·logout처럼 쿠키로만 동작하는 요청. 만료 Bearer로 401이 나는 것을 막는다.
  const token = config.noAuth ? null : getAccessToken()
  config._sentToken = token
  config._generation = getSessionGeneration()
  config._member = getMember()
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

async function readErrorBody(data) {
  // responseType: 'blob' 요청의 에러 본문은 Blob으로 온다.
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      return JSON.parse(await data.text())
    } catch {
      return null
    }
  }
  if (typeof data === 'string') {
    try {
      return JSON.parse(data)
    } catch {
      return null
    }
  }
  return data && typeof data === 'object' ? data : null
}

/** axios 에러를 ApiError로 바꾼다. */
export async function toApiError(error) {
  if (error instanceof ApiError) return error
  if (axios.isCancel(error) || error?.code === 'ERR_CANCELED') {
    return new ApiError(0, 'CANCELED', '요청이 취소됐습니다.', error)
  }
  const res = error?.response
  if (!res) {
    if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
      return new ApiError(0, 'TIMEOUT', '응답 시간이 초과됐습니다.', error)
    }
    return new ApiError(0, 'NETWORK_ERROR', error?.message || '네트워크 오류', error)
  }
  const body = await readErrorBody(res.data)
  const code = body?.code || (res.status === 401 ? 'UNAUTHORIZED' : 'UNKNOWN')
  return new ApiError(res.status, code, body?.message || error.message, error)
}

// refresh만 타임아웃을 넉넉히 둔다.
// 서버가 refresh 토큰을 회전하고 응답(Set-Cookie)을 보내기 전에 클라이언트가 먼저 끊으면,
// 브라우저는 새 쿠키를 받지 못하고 옛 쿠키를 그대로 가진다. 다음 refresh가 그 옛 쿠키로 나가면
// 서버는 재사용(REFRESH_TOKEN_REUSED)으로 보고 로그인 세션 전체를 폐기한다.
export const REFRESH_TIMEOUT = 60000

let refreshInFlight = null

function sessionEndedError() {
  return new ApiError(401, 'SESSION_ENDED', '로그아웃된 세션의 refresh 결과를 버렸습니다.')
}

function accountChangedError() {
  return new ApiError(401, 'ACCOUNT_CHANGED', '이 화면을 쓰던 회원과 지금 로그인한 회원이 다릅니다.')
}

/** @param {number} generation refresh를 시작한 때의 세션 세대 */
async function doRefresh(generation) {
  const ended = () => getSessionGeneration() !== generation
  // 락을 기다리는 동안 로그아웃됐으면 보내지 않는다
  if (ended()) throw sessionEndedError()
  let data
  try {
    data = await http.post(REFRESH_URL, null, {
      noAuth: true,
      skipAuthRetry: true,
      timeout: REFRESH_TIMEOUT,
    })
  } catch (e) {
    // 세션이 실제로 끝난 경우(401: INVALID_REFRESH_TOKEN, REFRESH_TOKEN_REUSED, UNAUTHORIZED 등)에만
    // 토큰을 비운다. 네트워크 오류·타임아웃·5xx는 일시적일 수 있으므로 토큰과 로그인 상태를 유지한다.
    // 그사이 세대가 바뀌었으면 지금 토큰은 다른 세션의 것이므로 건드리지 않는다.
    if (e?.status === 401 && !ended()) setAccessToken(null)
    throw e
  }
  // 응답이 오기 전에 로그아웃됐으면 새 토큰을 버린다. (이 응답으로 브라우저가 받은 새 refresh 쿠키는
  // 같은 락 뒤에 줄 선 로그아웃 요청(api/auth.js logout)이 지운다.)
  if (ended()) throw sessionEndedError()
  const member = getMember()
  if (member && data?.userId != null && String(data.userId) !== member) {
    const reason = accountChangedError()
    setAccessToken(null, reason) // 이 탭은 로그아웃 상태가 된다
    throw reason
  }
  if (data?.userId != null) setMember(data.userId)
  setAccessToken(data?.accessToken || null)
  return data
}

/**
 * refresh 쿠키로 새 access 토큰을 받는다. 같은 탭의 동시 호출은 하나의 요청을 공유하고,
 * 탭 간에는 navigator.locks(미지원 시 localStorage 락)로 한 번에 하나만 보낸다.
 * 성공하면 토큰 저장소를 갱신한다. 실패하면 ApiError를 던지고, 401일 때만 토큰을 비운다.
 * 시작한 뒤 로그아웃(세션 세대 변경)됐으면 결과를 버리고 401 SESSION_ENDED를 던진다.
 * 다른 회원의 토큰이 오면 버리고 401 ACCOUNT_CHANGED를 던진다.
 * @returns {Promise<{userId: string, accessToken: string}>}
 */
export function refreshAccessToken() {
  if (!refreshInFlight) {
    const generation = getSessionGeneration()
    refreshInFlight = withCrossTabLock(REFRESH_LOCK, () => doRefresh(generation)).finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

/**
 * refresh와 같은 락 안에서 작업을 실행한다. 로그아웃처럼 refresh 쿠키를 다루는 요청이
 * 진행 중인 refresh와 겹치지 않고, 그 refresh가 받은 새 쿠키까지 정리하도록 할 때 쓴다.
 * @template T
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
export function withRefreshLock(task) {
  return withCrossTabLock(REFRESH_LOCK, task)
}

http.interceptors.response.use(
  (response) => {
    if (response.config.raw) return response.data
    const body = response.data
    if (body && typeof body === 'object' && 'success' in body) {
      if (body.success === false) {
        throw new ApiError(response.status, body.code || 'UNKNOWN', body.message)
      }
      return body.data ?? null
    }
    return body
  },
  async (error) => {
    const config = error?.config
    const apiError = await toApiError(error)

    // 로그아웃 전에 보낸 요청의 401이면 refresh로 세션을 되살리지 않는다
    const sameSession = config?._generation === getSessionGeneration()

    if (apiError.status === 401 && config && sameSession && !config._retried && !isNoRetry(config)) {
      config._retried = true
      const current = getAccessToken()
      // 다른 요청이 이미 refresh를 끝내 토큰이 바뀌었으면 refresh 없이 새 토큰으로 재시도한다.
      if (!(current && current !== config._sentToken)) {
        try {
          await refreshAccessToken()
        } catch (refreshError) {
          if (refreshError?.code === 'ACCOUNT_CHANGED') throw refreshError
          // 세션 만료(401)면 원 요청의 401을 그대로 알린다.
          // 네트워크 오류·타임아웃·5xx면 그 원인을 알린다(토큰은 유지됨).
          throw refreshError?.status === 401 ? apiError : refreshError
        }
      }
      // 보낸 뒤에 이 탭이 다른 계정으로 로그인했다
      if (config._member && config._member !== getMember()) throw accountChangedError()
      return http.request(config)
    }
    throw apiError
  },
)
