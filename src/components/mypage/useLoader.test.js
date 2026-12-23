import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { ApiError, http } from '@/api/http'
import { getAccessToken, setAccessToken } from '@/api/token'
import { useLoader } from './useLoader'

let scope
const loaderOf = (fn) => scope.run(() => useLoader(fn))

beforeEach(() => {
  scope = effectScope()
})
afterEach(() => scope.stop())

describe('useLoader 취소', () => {
  it('다시 부르면 앞 요청을 취소하고, 취소된 요청의 실패는 오류로 남기지 않는다', async () => {
    const signals = []
    const loader = loaderOf(({ signal }) => {
      signals.push(signal)
      if (signals.length > 1) return Promise.resolve('새 결과')
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new ApiError(0, 'CANCELED'))))
    })
    const first = loader.load()
    const second = loader.load()
    expect(signals.map((s) => s.aborted)).toEqual([true, false])
    await Promise.all([first, second])
    expect(loader.data.value).toBe('새 결과')
    expect(loader.error.value).toBe(null)
    expect(loader.loading.value).toBe(false)
  })

  it('화면이 사라지면 취소하고 상태를 바꾸지 않는다', async () => {
    let sent
    const loader = loaderOf(({ signal }) => {
      sent = signal
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new ApiError(0, 'CANCELED'))))
    })
    const done = loader.load()
    scope.stop()
    expect(sent.aborted).toBe(true)
    await done
    expect(loader.error.value).toBe(null)
    expect(loader.data.value).toBe(null)
  })

  it('끝난 요청은 그대로 두고, 취소가 아닌 실패는 알린다', async () => {
    const loader = loaderOf(vi.fn().mockResolvedValueOnce(1).mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR')))
    await loader.load()
    await loader.load()
    expect(loader.data.value).toBe(1)
    expect(loader.error.value.code).toBe('INTERNAL_ERROR')
  })
})

describe('useLoader reset', () => {
  it('내용과 오류를 비우고, 진행 중이던 요청의 결과는 버린다', async () => {
    let respond
    const loader = loaderOf(vi.fn().mockResolvedValueOnce(1).mockReturnValueOnce(new Promise((r) => (respond = r))))
    await loader.load()
    const second = loader.load()
    loader.reset()
    expect([loader.data.value, loader.loading.value]).toEqual([null, false])
    respond(2)
    await second
    expect(loader.data.value).toBe(null)
  })
})

describe('토큰 재발급과 겹친 취소', () => {
  const adapter = http.defaults.adapter
  afterEach(() => {
    http.defaults.adapter = adapter
    setAccessToken(null)
  })

  it('재발급을 기다리는 요청을 취소해도 재발급은 끝나고, 다음 요청은 새 토큰으로 나간다', async () => {
    setAccessToken('old')
    const sent = []
    let finishRefresh
    http.defaults.adapter = (config) => {
      const token = config.headers.get('Authorization')
      sent.push({ url: config.url, token, signal: config.signal })
      const reply = (status, data) => ({ status, data, headers: {}, config, statusText: '' })
      if (config.url === '/auth/refresh') {
        return new Promise((resolve) => {
          finishRefresh = () => resolve(reply(200, { success: true, data: { accessToken: 'new' } }))
        })
      }
      if (token === 'Bearer new') return Promise.resolve(reply(200, { success: true, data: config.params.n }))
      return Promise.reject(Object.assign(new Error('401'), { config, response: reply(401, {}) }))
    }
    let n = 0
    const loader = loaderOf(({ signal }) => http.get('/contents', { params: { n: (n += 1) }, signal }))
    const first = loader.load()
    await vi.waitFor(() => expect(finishRefresh).toBeDefined())
    const second = loader.load()
    await flushPromises()
    finishRefresh()
    await Promise.all([first, second])

    const refreshes = sent.filter((r) => r.url === '/auth/refresh')
    expect(refreshes).toHaveLength(1)
    expect(refreshes[0].signal).toBeUndefined()
    expect(getAccessToken()).toBe('new')
    expect(loader.data.value).toBe(2)
    expect(loader.error.value).toBe(null)
    // 취소한 요청은 새 토큰으로 다시 보내지 않는다
    expect(sent.filter((r) => r.token === 'Bearer new')).toHaveLength(1)
  })
})
