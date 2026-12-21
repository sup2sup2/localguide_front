import { effectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/http'
import { useRoutePlanner } from './useRoutePlanner'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

let scope = null
function setup(options) {
  scope = effectScope()
  return scope.run(() => useRoutePlanner(options))
}

afterEach(() => {
  scope?.stop()
  scope = null
  vi.useRealTimers()
})

describe('useRoutePlanner', () => {
  it('기다리는 동안 다시 부르면 요청은 마지막 것 하나만 간다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const request = vi.fn(async (body) => ({ legs: [], body }))
    const p = setup({ request, delay: 300 })
    p.schedule({ n: 1 }, 'k1')
    p.schedule({ n: 2 }, 'k2')
    p.schedule({ n: 3 }, 'k3')
    expect(p.status.value).toBe('loading')
    await vi.advanceTimersByTimeAsync(300)
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][0]).toEqual({ n: 3 })
    expect(p.isFreshFor('k3')).toBe(true)
    expect(p.isFreshFor('k1')).toBe(false)
  })

  it('늦게 온 응답과 끊긴 요청의 실패는 버린다', async () => {
    const first = deferred()
    const second = deferred()
    const request = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const p = setup({ request, delay: 0 })
    p.schedule({}, 'k1')
    p.schedule({}, 'k2')
    expect(request.mock.calls[0][1].signal.aborted).toBe(true)

    second.resolve({ id: 2 })
    await Promise.resolve()
    first.reject(new ApiError(0, 'CANCELED', 'x'))
    await new Promise((r) => setTimeout(r))
    expect(p.status.value).toBe('ok')
    expect(p.result.value).toEqual({ id: 2 })
    expect(p.key.value).toBe('k2')
  })

  it('실패하면 error 상태가 되고, set()은 진행 중인 요청을 버린다', async () => {
    const pending = deferred()
    const request = vi.fn().mockRejectedValueOnce(new ApiError(404, 'ROUTE_NOT_FOUND', 'x')).mockReturnValueOnce(pending.promise)
    const p = setup({ request, delay: 0 })
    p.schedule({}, 'k1')
    await new Promise((r) => setTimeout(r))
    expect(p.status.value).toBe('error')
    expect(p.error.value.code).toBe('ROUTE_NOT_FOUND')

    p.schedule({}, 'k2')
    p.set({ id: 'saved' }, 'k3')
    pending.resolve({ id: 'late' })
    await new Promise((r) => setTimeout(r))
    expect(p.result.value).toEqual({ id: 'saved' })
    expect(p.isFreshFor('k3')).toBe(true)
  })
})
