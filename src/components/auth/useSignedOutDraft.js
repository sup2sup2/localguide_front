import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

/** 로그아웃된 채 쓰던 글을 두고 떠나려 할 때의 질문 */
export const LEAVE_DRAFT = '쓰던 글은 저장되지 않아요. 이 화면을 나가면 사라져요. 나갈까요?'

/**
 * 회원에게만 보이는 입력칸을 보일지. 쓰던 글이 있을 때 로그아웃되면(다른 탭의 로그아웃, 계정 변경, 세션 만료)
 * 글이 사라지지 않게 계속 보이고, 없으면 숨긴다.
 * @param {() => string} text 쓰던 글
 * @returns {import('vue').ComputedRef<boolean>}
 */
export function useMemberForm(text) {
  const auth = useAuthStore()
  const held = ref(false)
  watch(
    () => auth.isLoggedIn,
    (on) => {
      held.value = !on && !!text().trim()
    },
    { flush: 'sync' }, // 입력칸이 한 번이라도 사라지면 글도 사라진다
  )
  return computed(() => auth.isLoggedIn || held.value)
}

/**
 * dirty()인 동안 화면을 떠나거나 새로고침하려 하면 묻는다.
 * @param {() => boolean} dirty
 */
export function useLeaveDraft(dirty) {
  const confirmLeave = () => !dirty() || window.confirm(LEAVE_DRAFT)
  onBeforeRouteLeave(confirmLeave)
  onBeforeRouteUpdate((to, from) => to.path === from.path || confirmLeave())

  function onBeforeUnload(e) {
    if (!dirty()) return
    e.preventDefault()
    e.returnValue = ''
  }
  onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
}
