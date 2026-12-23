import { onScopeDispose, ref, watch } from 'vue'

/** 화면에 들어오기 전에 미리 받을 거리 */
const MARGIN = '200px'

/**
 * 요소가 화면 가까이 온 적이 있는지. 한 번 참이 되면 바뀌지 않는다.
 * IntersectionObserver가 없으면 처음부터 참이고, 인쇄할 때도 모두 참이 된다.
 * @param {import('vue').Ref<Element|null>} target
 */
export function useNearViewport(target) {
  const near = ref(typeof IntersectionObserver === 'undefined')
  let observer = null

  function stop() {
    observer?.disconnect()
    observer = null
    window.removeEventListener('beforeprint', reach)
  }

  function reach() {
    near.value = true
    stop()
  }

  watch(
    target,
    (el) => {
      stop()
      if (!el || near.value) return
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) reach()
        },
        { rootMargin: MARGIN },
      )
      observer.observe(el)
      window.addEventListener('beforeprint', reach)
    },
    { immediate: true, flush: 'post' },
  )
  onScopeDispose(stop)

  return near
}
