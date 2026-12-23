import { ref, watch } from 'vue'

/**
 * 다시 불러오는 동안 결과 자리의 직전 높이를 지킨다. 목록이 사라지며 문서가 짧아져 보던 위치가 밀리는 것을 막는다.
 * 끝나면(결과 없음, 오류 포함) 바로 풀어 빈 자리를 남기지 않는다.
 * @param {import('vue').Ref<HTMLElement|null>} box
 * @param {import('vue').Ref<boolean>} loading
 * @returns {import('vue').Ref<{minHeight: string}|undefined>} box의 :style에 묶는다
 */
export function useHeldHeight(box, loading) {
  const held = ref(undefined)
  watch(
    loading,
    (busy) => {
      const height = busy ? box.value?.offsetHeight : 0
      held.value = height ? { minHeight: `${height}px` } : undefined
    },
    { flush: 'sync' }, // 앞 목록이 화면에서 사라지기 전에 잰다
  )
  return held
}
