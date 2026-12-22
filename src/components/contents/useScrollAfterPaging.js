import { watch } from 'vue'

/**
 * 쪽을 넘긴 뒤 결과의 처음으로 스크롤한다. 불러오는 동안에는 문서가 짧아 자리가 어긋나므로 결과가 그려진 뒤에 한다.
 * 뒤로 가기나 첫 진입에서는 부르지 않으므로 라우터의 위치 복원과 겹치지 않는다.
 * @param {{loading: import('vue').Ref<boolean>, key: import('vue').Ref<string>, scroll: () => void}} options
 *   key는 지금 조건. 기다리는 사이 조건이 또 바뀌면 스크롤하지 않는다
 * @returns {(key: string) => void} 쪽을 넘기기 직전에, 넘긴 뒤의 조건으로 부른다
 */
export function useScrollAfterPaging({ loading, key, scroll }) {
  let waiting = null
  watch(
    loading,
    (busy) => {
      if (busy || waiting === null) return
      const arrived = waiting === key.value
      waiting = null
      if (arrived) scroll()
    },
    { flush: 'post' },
  )
  return (nextKey) => {
    waiting = nextKey
  }
}
