import { ref } from 'vue'

/**
 * 한 구역의 불러오기 상태(data, loading, error)를 다룬다.
 * 여러 번 불러도 마지막 요청의 결과만 반영한다.
 * 다시 불러오는 동안에는 이전 오류를 남겨 둔다("다시 시도" 버튼이 진행 중 표시를 보이도록).
 * 성공하면 오류를 지운다.
 * @template T
 * @param {() => Promise<T>} fn
 */
export function useLoader(fn) {
  /** @type {import('vue').Ref<T|null>} */
  const data = ref(null)
  const loading = ref(false)
  const error = ref(null)
  let seq = 0

  async function load() {
    const id = ++seq
    loading.value = true
    try {
      const result = await fn()
      if (id === seq) {
        data.value = result
        error.value = null
      }
    } catch (e) {
      if (id === seq) error.value = e
    } finally {
      if (id === seq) loading.value = false
    }
  }

  return { data, loading, error, load }
}
