import { computed, nextTick, ref } from 'vue'

/** 처음에 보일 건수. 넘으면 "더 보기"로 나머지를 모두 펼친다 */
export const FIRST_COUNT = 10

/**
 * 긴 목록을 처음 몇 건만 보인다. 펼친 상태는 지금 방문 기록(history.state)에 두어, 상세를 보고 뒤로 돌아오거나
 * 새로고침해도 보던 위치를 되찾을 수 있게 한다. 링크로 새로 들어오면 다시 접혀 있다.
 * @template T
 * @param {string} name 화면 안에서 목록을 구분하는 이름
 * @param {import('vue').Ref<T[]>} list
 */
export function useShowMore(name, list) {
  const opened = () => window.history.state?.opened || []
  const open = ref(opened().includes(name))
  const shown = computed(() => (open.value ? list.value : list.value.slice(0, FIRST_COUNT)))
  const rest = computed(() => list.value.length - shown.value.length)
  /** <ul>. 펼치면 누른 버튼이 사라지므로 새로 보인 첫 줄로 포커스를 옮긴다 */
  const listEl = ref(null)

  async function showAll() {
    open.value = true
    window.history.replaceState({ ...window.history.state, opened: [...opened(), name] }, '')
    await nextTick()
    listEl.value?.children[FIRST_COUNT]?.querySelector('a')?.focus()
  }

  return { shown, rest, listEl, showAll }
}
