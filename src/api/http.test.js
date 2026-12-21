import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, REFRESH_TIMEOUT, http, refreshAccessToken } from './http'
import { getAccessToken, setAccessToken } from './token'

const ok = (data) => ({ status: 200, data: { success: true, code: 'OK', message: 'OK', data } })
const fail = (status, code, message = code) => ({ status, data: { success: false, code, message, data: null } })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 테스트용 axios 어댑터. handler(config) → {status, data} */
function useAdapter(handler) {
  http.defaults.adapter = async (config) => {
    const result = await handler(config)
    if (result instanceof Error) throw result
    const { status, data } = result
    const response = { data, status, statusText: '', headers: {}, config, request: {} }
    if (status >= 200 && status < 300) return response
    throw new AxiosError(`Request failed with status code ${status}`, AxiosError.ERR_BAD_REQUEST, config, {}, response)
  }
}

const authOf = (config) => config.headers.get('Authorization') || null
const pathOf = (config) => config.url

/** navigator.locks 대역: 같은 이름은 한 번에 하나씩 실행 */
function installFakeLocks() {
  const queues = new Map()
  const request = vi.fn((name, _opts, cb) => {
    const prev = queues.get(name) || Promise.resolve()
    const run = prev.then(() => cb())
    queues.set(
      name,
      run.catch(() => {}),
    )
    return run
  })
  Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true })
  return request
}

function removeFakeLocks() {
  delete navigator.locks
}

beforeEach(() => {
  setAccessToken(null)
  localStorage.clear()
})

afterEach(() => {
  removeFakeLocks()
})

describe('응답 래퍼', () => {
  it('성공 래퍼를 풀어 data만 돌려준다', async () => {
    useAdapter(() => ok({ userId: '1', nickname: '마실' }))
    await expect(http.get('/users/me')).resolves.toEqual({ userId: '1', nickname: '마실' })
  })

  it('data가 null이면 null을 돌려준다', async () => {
    useAdapter(() => ok(null))
    await expect(http.post('/auth/logout', null, { noAuth: true })).resolves.toBeNull()
  })

  it('실패 래퍼는 ApiError(status, code, message)로 던진다', async () => {
    useAdapter(() => fail(404, 'PLACE_NOT_FOUND', '관광지 없음'))
    const err = await http.get('/tour-spots/1').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(404)
    expect(err.code).toBe('PLACE_NOT_FOUND')
    expect(err.message).toBe('관광지 없음')
  })

  it('HTTP 200이어도 success:false면 ApiError로 던진다', async () => {
    useAdapter(() => ({ status: 200, data: { success: false, code: 'INVALID_REQUEST', message: 'x', data: null } }))
    await expect(http.get('/x')).rejects.toMatchObject({ code: 'INVALID_REQUEST' })
  })

  it('응답이 없으면 NETWORK_ERROR', async () => {
    useAdapter((config) => new AxiosError('Network Error', AxiosError.ERR_NETWORK, config))
    await expect(http.get('/x')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' })
  })

  it('blob 요청의 에러 본문도 코드를 읽는다', async () => {
    useAdapter((config) => {
      const blob = new Blob([JSON.stringify({ success: false, code: 'FILE_NOT_FOUND', message: '없음', data: null })], {
        type: 'application/json',
      })
      const response = { data: blob, status: 404, statusText: '', headers: {}, config, request: {} }
      return new AxiosError('404', AxiosError.ERR_BAD_REQUEST, config, {}, response)
    })
    await expect(http.get('/files/1/download', { responseType: 'blob', raw: true })).rejects.toMatchObject({
      status: 404,
      code: 'FILE_NOT_FOUND',
    })
  })
})

describe('Authorization 헤더', () => {
  it('메모리 토큰을 Bearer로 붙이고, noAuth 요청에는 붙이지 않는다', async () => {
    const seen = []
    useAdapter((config) => {
      seen.push([pathOf(config), authOf(config)])
      return ok(null)
    })
    setAccessToken('tok-1')
    await http.get('/users/me')
    await http.post('/auth/logout', null, { noAuth: true })
    expect(seen).toEqual([
      ['/users/me', 'Bearer tok-1'],
      ['/auth/logout', null],
    ])
  })
})

describe('401 → refresh 후 1회 재시도', () => {
  it('refresh로 새 토큰을 받아 원 요청을 새 토큰으로 다시 보낸다', async () => {
    const calls = []
    useAdapter((config) => {
      const path = pathOf(config)
      calls.push([path, authOf(config)])
      if (path === '/auth/refresh') return ok({ userId: '7', accessToken: 'new' })
      return authOf(config) === 'Bearer new' ? ok({ fine: true }) : fail(401, 'UNAUTHORIZED')
    })
    setAccessToken('old')

    await expect(http.get('/users/me')).resolves.toEqual({ fine: true })
    expect(getAccessToken()).toBe('new')
    expect(calls).toEqual([
      ['/users/me', 'Bearer old'],
      ['/auth/refresh', null],
      ['/users/me', 'Bearer new'],
    ])
  })

  it('재시도도 401이면 더 재시도하지 않고 ApiError를 던진다', async () => {
    let refreshCount = 0
    let meCount = 0
    useAdapter((config) => {
      if (pathOf(config) === '/auth/refresh') {
        refreshCount += 1
        return ok({ userId: '7', accessToken: `new-${refreshCount}` })
      }
      meCount += 1
      return fail(401, 'UNAUTHORIZED')
    })
    setAccessToken('old')

    await expect(http.get('/users/me')).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' })
    expect(refreshCount).toBe(1)
    expect(meCount).toBe(2)
  })

  it('refresh가 실패하면 토큰을 비우고 원 요청의 401을 던진다', async () => {
    useAdapter((config) =>
      pathOf(config) === '/auth/refresh' ? fail(401, 'INVALID_REFRESH_TOKEN') : fail(401, 'UNAUTHORIZED'),
    )
    setAccessToken('old')

    await expect(http.get('/users/me')).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' })
    expect(getAccessToken()).toBeNull()
  })

  it('refresh가 네트워크 오류면 토큰을 유지하고 그 오류를 던진다', async () => {
    useAdapter((config) =>
      pathOf(config) === '/auth/refresh'
        ? new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
        : fail(401, 'UNAUTHORIZED'),
    )
    setAccessToken('old')

    await expect(http.get('/users/me')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' })
    expect(getAccessToken()).toBe('old')
  })

  it('refresh가 타임아웃이면 토큰을 유지하고 TIMEOUT을 던진다', async () => {
    useAdapter((config) =>
      pathOf(config) === '/auth/refresh'
        ? new AxiosError('timeout of 60000ms exceeded', AxiosError.ECONNABORTED, config)
        : fail(401, 'UNAUTHORIZED'),
    )
    setAccessToken('old')

    await expect(http.get('/users/me')).rejects.toMatchObject({ code: 'TIMEOUT' })
    expect(getAccessToken()).toBe('old')
  })

  it('refresh가 5xx면 토큰을 유지하고 그 오류를 던진다', async () => {
    useAdapter((config) =>
      pathOf(config) === '/auth/refresh' ? fail(503, 'INTERNAL_ERROR') : fail(401, 'UNAUTHORIZED'),
    )
    setAccessToken('old')

    await expect(http.get('/users/me')).rejects.toMatchObject({ status: 503, code: 'INTERNAL_ERROR' })
    expect(getAccessToken()).toBe('old')
  })

  it.each(['INVALID_REFRESH_TOKEN', 'REFRESH_TOKEN_REUSED', 'UNAUTHORIZED'])(
    'refreshAccessToken이 401 %s 로 실패하면 토큰을 비운다',
    async (code) => {
      useAdapter(() => fail(401, code))
      setAccessToken('old')
      await expect(refreshAccessToken()).rejects.toMatchObject({ status: 401, code })
      expect(getAccessToken()).toBeNull()
    },
  )

  it.each(['/auth/refresh', '/auth/agreements', '/auth/logout'])('%s 의 401은 재시도하지 않는다', async (path) => {
    const calls = []
    useAdapter((config) => {
      calls.push(pathOf(config))
      return fail(401, 'SIGNUP_SESSION_EXPIRED')
    })
    await expect(http.post(path, {})).rejects.toMatchObject({ status: 401 })
    expect(calls).toEqual([path])
  })

  it('401이 아닌 에러는 refresh하지 않는다', async () => {
    const calls = []
    useAdapter((config) => {
      calls.push(pathOf(config))
      return fail(403, 'FORBIDDEN')
    })
    setAccessToken('old')
    await expect(http.get('/courses/1')).rejects.toMatchObject({ status: 403 })
    expect(calls).toEqual(['/courses/1'])
  })
})

describe('refresh 타임아웃', () => {
  it('refresh 요청만 60초, 일반 요청은 기본 15초', async () => {
    const timeouts = {}
    useAdapter((config) => {
      timeouts[pathOf(config)] = config.timeout
      return pathOf(config) === '/auth/refresh' ? ok({ userId: '7', accessToken: 't' }) : ok(null)
    })
    await refreshAccessToken()
    await http.get('/users/me')
    expect(REFRESH_TIMEOUT).toBe(60000)
    expect(timeouts['/auth/refresh']).toBe(60000)
    expect(timeouts['/users/me']).toBe(15000)
  })
})

describe('refresh 직렬화', () => {
  it('동시 요청 여러 개가 401이어도 refresh는 한 번만 보낸다', async () => {
    let refreshCount = 0
    let token = 'new'
    useAdapter(async (config) => {
      if (pathOf(config) === '/auth/refresh') {
        refreshCount += 1
        await sleep(30)
        return ok({ userId: '7', accessToken: token })
      }
      await sleep(5)
      return authOf(config) === `Bearer ${token}` ? ok(pathOf(config)) : fail(401, 'UNAUTHORIZED')
    })
    setAccessToken('old')

    const paths = ['/a', '/b', '/c', '/d', '/e']
    const results = await Promise.all(paths.map((p) => http.get(p)))
    expect(results).toEqual(paths)
    expect(refreshCount).toBe(1)
  })

  it('refresh가 끝난 뒤 늦게 도착한 옛 토큰의 401도 refresh 없이 새 토큰으로 재시도한다', async () => {
    let refreshCount = 0
    useAdapter(async (config) => {
      const path = pathOf(config)
      if (path === '/auth/refresh') {
        refreshCount += 1
        return ok({ userId: '7', accessToken: 'new' })
      }
      if (path === '/slow' && authOf(config) === 'Bearer old') await sleep(40)
      return authOf(config) === 'Bearer new' ? ok(path) : fail(401, 'UNAUTHORIZED')
    })
    setAccessToken('old')

    const results = await Promise.all([http.get('/fast'), http.get('/slow')])
    expect(results).toEqual(['/fast', '/slow'])
    expect(refreshCount).toBe(1)
  })

  it('refreshAccessToken을 동시에 불러도 같은 Promise를 공유한다', async () => {
    let refreshCount = 0
    useAdapter(async () => {
      refreshCount += 1
      await sleep(10)
      return ok({ userId: '7', accessToken: 'shared' })
    })
    const [a, b, c] = await Promise.all([refreshAccessToken(), refreshAccessToken(), refreshAccessToken()])
    expect(refreshCount).toBe(1)
    expect(a).toEqual({ userId: '7', accessToken: 'shared' })
    expect(b).toBe(a)
    expect(c).toBe(a)
  })

  it('Web Locks API가 있으면 masil-refresh 락 안에서 refresh한다', async () => {
    const request = installFakeLocks()
    useAdapter(() => ok({ userId: '7', accessToken: 'locked' }))
    await refreshAccessToken()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][0]).toBe('masil-refresh')
    expect(getAccessToken()).toBe('locked')
  })

  it('Web Locks API가 없으면 localStorage 락을 쓰고 끝나면 푼다', async () => {
    expect(navigator.locks).toBeUndefined()
    let lockSeen = null
    useAdapter(() => {
      lockSeen = localStorage.getItem('lock:masil-refresh')
      return ok({ userId: '7', accessToken: 'fallback' })
    })
    await refreshAccessToken()
    expect(lockSeen).toBeTruthy()
    expect(localStorage.getItem('lock:masil-refresh')).toBeNull()
    expect(getAccessToken()).toBe('fallback')
  })
})
