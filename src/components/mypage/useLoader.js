import { getCurrentScope, onScopeDispose, ref } from 'vue'

/**
 * 한 구역의 불러오기 상태(data, loading, error)를 다룬다.
 * 여러 번 불러도 마지막 요청의 결과만 반영한다.
 * 새로 부르거나 화면이 사라지면 앞 요청의 signal을 취소한다. fn이 signal을 요청에 넘겼을 때만 실제로 끊긴다.
 * 다시 불러오는 동안에는 이전 오류를 남겨 둔다("다시 시도" 버튼이 진행 중 표시를 보이도록).
 * 성공하면 오류를 지운다. reset은 진행 중인 요청을 버리고 처음 상태로 되돌린다.
 * @template T
 * @param {(options: {signal: AbortSignal}) => Promise<T>} fn
 */
export function useLoader(fn) {
  /** @type {import('vue').Ref<T|null>} */
  const data = ref(null)
  const loading = ref(false)
  const error = ref(null)
  /** 마지막으로 보낸 요청. 취소한 요청의 결과와 오류는 이 값과 달라 버려진다 */
  let current = null

  async function load() {
    current?.abort()
    const controller = new AbortController()
    current = controller
    loading.value = true
    try {
      const result = await fn({ signal: controller.signal })
      if (current === controller) {
        data.value = result
        error.value = null
      }
    } catch (e) {
      if (current === controller) error.value = e
    } finally {
      if (current === controller) loading.value = false
    }
  }

  function drop() {
    current?.abort()
    current = null
  }

  function reset() {
    drop()
    data.value = null
    error.value = null
    loading.value = false
  }

  if (getCurrentScope()) onScopeDispose(drop)

  return { data, loading, error, load, reset }
}
