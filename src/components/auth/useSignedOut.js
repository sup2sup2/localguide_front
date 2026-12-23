import { computed, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'

/**
 * 회원 전용 화면에 있는 동안 로그인이 풀렸을 때(세션 만료, 다른 탭의 로그아웃)의 처리.
 * 화면은 loggedIn일 때만 내용을 보이고, signedOut이면 SignedOutNotice를 보인다.
 * 직접 로그아웃했을 때는 곧 다른 화면으로 가므로 둘 다 아니다.
 * @param {{load: () => void, clear: () => void}} options
 *   clear: 앞 회원의 내용을 비운다. 회원이 바뀔 때마다 부른다. load: 다시 로그인되면 새로 읽는다
 */
export function useSignedOut({ load, clear }) {
  const auth = useAuthStore()
  watch(
    () => (auth.user ? String(auth.user.userId) : null),
    (id) => {
      clear()
      if (id) load()
    },
  )
  return {
    loggedIn: computed(() => auth.isLoggedIn),
    signedOut: computed(() => !auth.isLoggedIn && !auth.signedOutHere),
  }
}
