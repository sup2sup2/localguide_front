import { onScopeDispose, ref, shallowRef } from 'vue'
import { getRoute } from '@/api/courses'
import { isCanceled } from '@/api/http'
import { ROUTE_DEBOUNCE_MS } from './courseModel'

/**
 * 경로 계산 상태. 마지막으로 요청한 입력의 결과만 반영한다.
 * - 새 요청을 시작하거나 cancel()하면 요청 순번을 올리고 진행 중인 요청을 AbortController로 끊는다.
 *   끊지 못하고 늦게 도착한 응답도 순번이 달라 버린다.
 * - schedule()은 delay만큼 기다렸다가 보낸다. 그사이 다시 부르면 앞의 예약은 취소된다.
 * - key는 결과(또는 진행 중인 요청)가 어떤 입력에 대한 것인지 나타낸다(courseModel.routeKey).
 * @param {{request?: Function, delay?: number}} [options]
 */
export function useRoutePlanner({ request = getRoute, delay = ROUTE_DEBOUNCE_MS } = {}) {
  /** @type {import('vue').ShallowRef<object|null>} Route */
  const result = shallowRef(null)
  /** @type {import('vue').Ref<string|null>} */
  const key = ref(null)
  /** idle: 계산 전, loading: 기다리는 중·요청 중, ok: 결과 있음, error: 실패 */
  const status = ref('idle')
  const error = ref(null)

  let seq = 0
  let timer = null
  let controller = null

  function cancel() {
    seq += 1
    if (timer) clearTimeout(timer)
    timer = null
    controller?.abort()
    controller = null
  }

  /** 입력이 계산할 수 없는 상태가 되면 비운다. */
  function reset() {
    cancel()
    result.value = null
    key.value = null
    status.value = 'idle'
    error.value = null
  }

  /** 이미 아는 결과(저장된 경로, optimize 응답)를 그대로 쓴다. */
  function set(route, routeKeyValue) {
    cancel()
    result.value = route
    key.value = routeKeyValue
    status.value = 'ok'
    error.value = null
  }

  /**
   * @param {object} body RouteReq
   * @param {string} routeKeyValue
   * @param {{immediate?: boolean}} [options] immediate: 기다리지 않고 바로 보낸다(다시 계산 버튼)
   */
  function schedule(body, routeKeyValue, { immediate = false } = {}) {
    cancel()
    const id = seq
    result.value = null
    key.value = routeKeyValue
    status.value = 'loading'
    error.value = null

    const run = async () => {
      timer = null
      const ctrl = new AbortController()
      controller = ctrl
      try {
        const route = await request(body, { signal: ctrl.signal })
        if (id !== seq) return
        result.value = route
        status.value = 'ok'
      } catch (e) {
        if (id !== seq || isCanceled(e)) return
        error.value = e
        status.value = 'error'
      } finally {
        if (controller === ctrl) controller = null
      }
    }

    if (immediate || delay <= 0) run()
    else timer = setTimeout(run, delay)
  }

  /** 이 입력(routeKey)에 맞는 결과가 있는지 */
  function isFreshFor(routeKeyValue) {
    return status.value === 'ok' && result.value != null && routeKeyValue != null && key.value === routeKeyValue
  }

  onScopeDispose(cancel)

  return { result, key, status, error, schedule, set, reset, cancel, isFreshFor }
}
