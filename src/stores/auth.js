import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { refreshAccessToken } from '@/api/http'
import { logout as apiLogout, oauthLoginUrl } from '@/api/auth'
import { getMe } from '@/api/users'
import { openSessionChannel } from '@/api/sessionSync'
import { endSession, getAccessToken, getSessionGeneration, onAccessTokenChange, setAccessToken, setMember } from '@/api/token'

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
  /** 이 탭에서 직접 로그아웃했는지. 세션 만료나 다른 탭의 로그아웃과 구분한다. 다시 로그인하면 풀린다 */
  const signedOutHere = ref(false)
  /**
   * 로그아웃된 이유를 알려야 할 때의 오류(ACCOUNT_CHANGED). 로그아웃되면 화면이 앞 회원의 내용과 오류를 비우므로
   * SignedOutNotice가 여기서 읽는다. 다시 로그인하면 비운다
   */
  const signedOutError = shallowRef(null)
  watch(
    isLoggedIn,
    (on) => {
      if (!on) return
      signedOutHere.value = false
      signedOutError.value = null
    },
    { flush: 'sync' },
  )

  let initPromise = null
  let mePromise = null
  /** 이 탭이 누구인지 확인하는 동안 다른 탭에서 로그아웃한 회원. 확인이 끝나면 비운다 */
  const endedElsewhere = new Set()

  // 다른 탭에서 같은 회원이 로그아웃·탈퇴하면 이 탭도 로그아웃 상태로 바꾼다. 세션이 만료됐을 때처럼
  // 화면은 옮기지 않으므로 쓰던 내용은 남는다. 서버 로그아웃은 그 탭이 보냈으므로 다시 보내지 않는다.
  const sessionChannel = openSessionChannel((userId) => {
    if (user.value) {
      if (String(user.value.userId) === userId) endLocal()
    } else if (!ready.value || mePromise) {
      endedElsewhere.add(userId)
    }
  })
  onScopeDispose(sessionChannel.close)

  function endLocal() {
    endSession()
    user.value = null
  }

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
          if (getAccessToken() && getSessionGeneration() === generation) {
            if (endedElsewhere.has(String(me.userId))) endLocal()
            else user.value = me
          }
          return user.value
        })
        .finally(() => {
          mePromise = null
          endedElsewhere.clear()
        })
    }
    return mePromise
  }

  // 토큰과 로그인 상태를 맞춘다.
  // - 토큰이 사라지면(다른 요청의 refresh가 401로 실패, 세션 만료) user도 비운다.
  // - init이 끝난 뒤 토큰이 생겼는데 user가 없으면(init은 실패했지만 다른 요청의 재시도에서
  //   refresh가 성공한 경우) /users/me를 다시 읽는다. init 진행 중에는 init이 직접 읽는다.
  const stopTokenWatch = onAccessTokenChange((token, reason) => {
    if (!token) {
      if (user.value && reason) signedOutError.value = reason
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
          endedElsewhere.clear()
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
   * 로그아웃된 탭에서 다시 로그인됐는지 확인한다. 다른 탭에서 같은 회원으로 로그인했으면 이어서 쓴다.
   * 아직이면 401, 다른 회원이면 ACCOUNT_CHANGED로 던진다(http.js).
   */
  async function recheck() {
    await refreshAccessToken()
    await loadMe()
  }

  /**
   * 가입 동의 응답처럼 토큰을 직접 받은 경우 세션을 세우고 내 정보를 읽는다.
   * @param {{userId: string, accessToken: string}} data
   * @returns {Promise<object>} 내 정보
   */
  async function setSession({ userId, accessToken }) {
    // 시작 때의 init(비로그인 판정)이 늦게 끝나 새 세션을 지우지 않도록 먼저 기다린다.
    if (initPromise) await initPromise
    setMember(userId)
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
   * - 서버 로그아웃을 락에 먼저 줄 세운 뒤 다른 탭에 알린다. 알림을 받은 탭의 refresh가 앞서 나가
   *   로그인을 되살리지 못하게 한다.
   * @returns {Promise<void>}
   */
  async function logout() {
    const userId = user.value?.userId
    signedOutHere.value = true
    endLocal()
    try {
      const done = apiLogout(userId)
      if (userId) sessionChannel.announceLogout(userId)
      await done
    } catch {
      // MEMBER_MISMATCH(다른 탭에서 다른 계정으로 로그인)나 네트워크 오류여도 이 탭은 로그아웃한다.
    }
  }

  /**
   * 회원 탈퇴가 끝난 뒤 이 탭의 세션을 정리하고 다른 탭에 알린다.
   * 서버가 탈퇴 응답에서 refresh 쿠키를 이미 만료했으므로 서버 로그아웃은 다시 보내지 않는다.
   * logout과 같이 endSession()으로 세대를 올려, 늦게 도착한 refresh 응답이 토큰을 되살리지 못하게 한다.
   */
  function clearAfterWithdrawal() {
    const userId = user.value?.userId
    endLocal()
    if (userId) sessionChannel.announceLogout(userId)
  }

  return {
    user,
    ready,
    isLoggedIn,
    signedOutHere,
    signedOutError,
    init,
    refreshMe,
    recheck,
    setSession,
    startLogin,
    consumeLoginRedirect,
    logout,
    clearAfterWithdrawal,
  }
})
