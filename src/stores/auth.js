import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref } from 'vue'
import { refreshAccessToken } from '@/api/http'
import { logout as apiLogout, oauthLoginUrl } from '@/api/auth'
import { getMe } from '@/api/users'
import { endSession, getAccessToken, getSessionGeneration, onAccessTokenChange, setAccessToken } from '@/api/token'

// OAuth는 /?login=success 로만 돌아오므로, 로그인 전 있던 위치를 잠시 보관한다.
const REDIRECT_KEY = 'masil-login-redirect'

function session() {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null
  } catch {
    return null
  }
}

/**
 * 앱 안쪽 경로만 허용한다. 외부 주소나 //host 형태는 '/'로 바꾼다.
 * @param {*} path
 * @returns {string}
 */
export function safeRedirect(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) {
    return '/'
  }
  return path
}

export const useAuthStore = defineStore('auth', () => {
  /** @type {import('vue').Ref<{userId: string, nickname: string, provider: string}|null>} */
  const user = ref(null)
  /** 앱 시작 때 로그인 상태 확인이 끝났는지 */
  const ready = ref(false)
  const isLoggedIn = computed(() => user.value !== null)

  let initPromise = null
  let mePromise = null

  /**
   * /users/me를 읽어 user를 채운다. 동시에 여러 번 불려도 요청은 하나만 보낸다.
   * 응답이 오기 전에 로그아웃(토큰 없음)됐으면 user를 채우지 않는다.
   */
  function loadMe() {
    if (!mePromise) {
      const generation = getSessionGeneration()
      mePromise = getMe()
        .then((me) => {
          // 그사이 로그아웃(세대 변경·토큰 없음)됐으면 채우지 않는다
          if (getAccessToken() && getSessionGeneration() === generation) user.value = me
          return user.value
        })
        .finally(() => {
          mePromise = null
        })
    }
    return mePromise
  }

  // 토큰과 로그인 상태를 맞춘다.
  // - 토큰이 사라지면(다른 요청의 refresh가 401로 실패, 세션 만료) user도 비운다.
  // - init이 끝난 뒤 토큰이 생겼는데 user가 없으면(init은 실패했지만 다른 요청의 재시도에서
  //   refresh가 성공한 경우) /users/me를 다시 읽는다. init 진행 중에는 init이 직접 읽는다.
  const stopTokenWatch = onAccessTokenChange((token) => {
    if (!token) {
      if (user.value) user.value = null
      return
    }
    if (!user.value && ready.value) {
      loadMe().catch(() => {
        // 실패하면 다음 기회(새로고침·다음 토큰 변경)에 다시 맞춘다
      })
    }
  })
  onScopeDispose(stopTokenWatch)

  function clearLocal() {
    setAccessToken(null)
    user.value = null
  }

  /**
   * 앱 시작 때 1회: refresh → /users/me. 실패(401 등)는 비로그인으로 처리한다.
   * 여러 번 불러도 한 번만 실행되고 같은 Promise를 돌려준다.
   * @returns {Promise<void>}
   */
  function init() {
    if (!initPromise) {
      initPromise = (async () => {
        try {
          await refreshAccessToken()
          await loadMe()
        } catch {
          clearLocal()
        } finally {
          ready.value = true
        }
      })()
    }
    return initPromise
  }

  /** 내 정보 다시 읽기. @returns {Promise<object>} */
  function refreshMe() {
    return loadMe()
  }

  /**
   * 가입 동의 응답처럼 토큰을 직접 받은 경우 세션을 세우고 내 정보를 읽는다.
   * @param {{userId: string, accessToken: string}} data
   * @returns {Promise<object>} 내 정보
   */
  async function setSession({ userId, accessToken }) {
    // 시작 때의 init(비로그인 판정)이 늦게 끝나 새 세션을 지우지 않도록 먼저 기다린다.
    if (initPromise) await initPromise
    setAccessToken(accessToken)
    user.value = { userId, nickname: '', provider: '' }
    ready.value = true
    return refreshMe()
  }

  /**
   * 소셜 로그인 시작. 페이지를 떠난다.
   * @param {'kakao'|'google'} provider
   * @param {string} [redirect] 로그인 뒤 돌아올 앱 안 경로
   */
  function startLogin(provider, redirect) {
    const store = session()
    if (store) {
      if (redirect && safeRedirect(redirect) !== '/') store.setItem(REDIRECT_KEY, safeRedirect(redirect))
      else store.removeItem(REDIRECT_KEY)
    }
    window.location.href = oauthLoginUrl(provider)
  }

  /**
   * 로그인 전에 보관한 경로를 꺼내고 지운다.
   * @returns {string|null}
   */
  function consumeLoginRedirect() {
    const store = session()
    if (!store) return null
    const v = store.getItem(REDIRECT_KEY)
    store.removeItem(REDIRECT_KEY)
    return v ? safeRedirect(v) : null
  }

  /**
   * 로그아웃. 로컬 상태는 호출 즉시(첫 await 전에) 비우고, 서버 결과와 상관없이 비운 채로 둔다.
   * - endSession()으로 세션 세대를 올려, 이미 출발한 refresh의 늦은 응답이 토큰을 되살리지 못하게 한다.
   * - 서버 로그아웃은 refresh와 같은 락 안에서 보내므로(api/auth.js), 진행 중인 refresh가 받은
   *   새 refresh 쿠키까지 정리된다.
   * @returns {Promise<void>}
   */
  async function logout() {
    const userId = user.value?.userId
    endSession()
    user.value = null
    try {
      await apiLogout(userId)
    } catch {
      // MEMBER_MISMATCH(다른 탭에서 다른 계정으로 로그인)나 네트워크 오류여도 이 탭은 로그아웃한다.
    }
  }

  /**
   * 회원 탈퇴가 끝난 뒤 이 탭의 세션만 정리한다.
   * 서버가 탈퇴 응답에서 refresh 쿠키를 이미 만료했으므로 서버 로그아웃은 다시 보내지 않는다.
   * logout과 같이 endSession()으로 세대를 올려, 늦게 도착한 refresh 응답이 토큰을 되살리지 못하게 한다.
   */
  function clearAfterWithdrawal() {
    endSession()
    user.value = null
  }

  return {
    user,
    ready,
    isLoggedIn,
    init,
    refreshMe,
    setSession,
    startLogin,
    consumeLoginRedirect,
    logout,
    clearAfterWithdrawal,
  }
})
