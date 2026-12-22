import { onBeforeUnmount, onMounted, watch } from 'vue'

/** 대화방이 화면을 덮는 조건. ChatRoomView.vue의 전체 화면 @media와 같아야 한다(좁은 화면, 가로로 눕힌 휴대폰) */
export const FULLSCREEN_QUERY = '(max-width: 640px), (max-height: 500px)'
/** 대화방이 화면을 덮을 때 가려지는 앱 영역(App.vue의 AppHeader, AppFooter 루트) */
export const COVERED_SELECTORS = ['.app-header', '.app-footer']

/**
 * 화면 크기가 query에 맞고 active일 때 selectors 요소에 inert를 준다.
 * 모바일에서 대화방이 position: fixed로 화면을 덮으면 가려진 헤더·푸터가
 * 탭 순서와 보조기기 가상 커서에 남는다. inert로 둘 다에서 뺀다.
 * 이 함수가 붙인 inert만 떼고, 원래 inert였던 요소는 건드리지 않는다.
 * @param {() => boolean} active
 * @param {{query?: string, selectors?: string[]}} [options]
 */
export function useInertOutside(active, { query = FULLSCREEN_QUERY, selectors = COVERED_SELECTORS } = {}) {
  /** @type {Set<Element>} */
  const applied = new Set()
  let mql = null

  function release() {
    for (const el of applied) el.removeAttribute('inert')
    applied.clear()
  }

  function apply() {
    const on = !!active() && !!mql?.matches
    if (!on) {
      release()
      return
    }
    for (const selector of selectors) {
      const el = document.querySelector(selector)
      if (!el || applied.has(el) || el.hasAttribute('inert')) continue
      el.setAttribute('inert', '')
      applied.add(el)
    }
  }

  onMounted(() => {
    mql = typeof window.matchMedia === 'function' ? window.matchMedia(query) : null
    mql?.addEventListener?.('change', apply)
    apply()
  })

  watch(active, apply)

  onBeforeUnmount(() => {
    mql?.removeEventListener?.('change', apply)
    mql = null
    release()
  })
}
