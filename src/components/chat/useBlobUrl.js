import { onBeforeUnmount, ref, watch } from 'vue'
import { downloadBlob } from '@/api/files'

/**
 * fileId의 파일을 Bearer 요청으로 받아 blob: URL로 만든다(<img src>에 쓸 수 있게).
 * fileId가 바뀌거나 컴포넌트가 사라지면 진행 중인 요청을 취소하고 URL을 해제한다.
 * @param {() => string|null} source fileId를 돌려주는 함수
 */
export function useBlobUrl(source) {
  const url = ref('')
  const loading = ref(false)
  const error = ref(null)
  let controller = null

  function release() {
    controller?.abort()
    controller = null
    if (url.value) {
      URL.revokeObjectURL(url.value)
      url.value = ''
    }
  }

  async function load() {
    release()
    const id = source()
    error.value = null
    if (!id) {
      loading.value = false
      return
    }
    const ctrl = new AbortController()
    controller = ctrl
    loading.value = true
    try {
      const blob = await downloadBlob(id, { signal: ctrl.signal })
      if (controller !== ctrl) return
      url.value = URL.createObjectURL(blob)
    } catch (e) {
      if (controller === ctrl) error.value = e
    } finally {
      if (controller === ctrl) {
        loading.value = false
        controller = null
      }
    }
  }

  watch(source, load, { immediate: true })
  onBeforeUnmount(release)

  return { url, loading, error, reload: load }
}
