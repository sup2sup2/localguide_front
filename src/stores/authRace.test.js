// 로그아웃과 refresh의 경쟁. 목(mock) 없이 http.js·token.js·api/auth.js·스토어를 그대로 쓰고
// axios 어댑터만 바꿔 서버 응답 시점을 조절한다.
import { flushPromises } from '@vue/test-utils'
import { AxiosError } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/api/http'
import { getAccessToken, getSessionGeneration, setAccessToken } from '@/api/token'
import { useAuthStore } from './auth'

const ME = { userId: '7', nickname: '마실', provider: 'KAKAO' }
const ok = (data) => ({ status: 200, data: { success: true, code: 'OK', message: 'OK', data } })
const fail = (status, code) => ({ status, data: { success: false, code, message: code, data: null } })

function deferred() {
  let resolve
  const promise = new Promise((r) => (resolve = r))
  return { promise, resolve }
}

/** 서버 흉내. 요청 기록(log)과, 두 번째 refresh 응답을 붙잡아 두는 gate를 쓴다. */
function installServer() {
  const log = []
  const state = { refreshCount: 0, secondRefreshGate: deferred(), secondRefreshArrived: deferred() }
  http.defaults.adapter = async (config) => {
    const path = config.url
    const auth = config.headers.get('Authorization') || null
    let result
    if (path === '/auth/refresh') {
      state.refreshCount += 1
      log.push(`refresh#${state.refreshCount}:sent`)
      if (state.refreshCount === 1) {
        result = ok({ userId: '7', accessToken: 'tok1' })
      } else {
        state.secondRefreshArrived.resolve()
        await state.secondRefreshGate.promise // 응답이 늦게 도착
        log.push(`refresh#${state.refreshCount}:responded`)
        result = ok({ userId: '7', accessToken: `tok${state.refreshCount}` })
      }
    } else if (path === '/auth/logout') {
      log.push(`logout:${config.headers.get('X-Masil-Member')}`)
      result = ok(null)
    } else if (path === '/users/me') {
      log.push(`me:${auth}`)
      result = auth ? ok(ME) : fail(401, 'UNAUTHORIZED')
    } else {
      // 회원 전용 API: tok1은 만료된 것으로 친다
      log.push(`${path}:${auth}`)
      result = auth && auth !== 'Bearer tok1' ? ok({ path }) : fail(401, 'UNAUTHORIZED')
    }
    const response = { data: result.data, status: result.status, statusText: '', headers: {}, config, request: {} }
    if (result.status < 300) return response
    throw new AxiosError('fail', AxiosError.ERR_BAD_REQUEST, config, {}, response)
  }
  return { log, state }
}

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
}

beforeEach(() => {
  setActivePinia(createPinia())
  setAccessToken(null)
  localStorage.clear()
})

afterEach(() => {
  useAuthStore().$dispose()
  delete navigator.locks
})

describe.each([
  ['Web Locks', installFakeLocks],
  ['localStorage 대체 락', () => {}],
])('로그아웃과 늦은 refresh 응답 (%s)', (_name, setupLocks) => {
  it('로그아웃 전에 출발한 refresh의 늦은 응답은 버리고, user도 되살아나지 않는다', async () => {
    setupLocks()
    const { log, state } = installServer()
    const auth = useAuthStore()
    await auth.init()
    expect(auth.user).toEqual(ME)
    expect(getAccessToken()).toBe('tok1')

    // 1. 만료된 tok1로 보낸 요청이 401 → 재시도 경로에서 refresh#2가 나가 있음
    const request = http.get('/courses/1')
    await state.secondRefreshArrived.promise

    // 2. 그동안 로그아웃: 로컬 상태는 즉시 비워진다
    const generationBefore = getSessionGeneration()
    const loggingOut = auth.logout()
    expect(auth.user).toBeNull()
    expect(getAccessToken()).toBeNull()
    expect(getSessionGeneration()).toBe(generationBefore + 1)

    // 3. 늦게 refresh 응답 도착
    state.secondRefreshGate.resolve()
    await expect(request).rejects.toMatchObject({ status: 401 })
    await loggingOut
    await flushPromises()

    // 4. 토큰·user가 되살아나지 않는다
    expect(getAccessToken()).toBeNull()
    expect(auth.user).toBeNull()
    expect(auth.isLoggedIn).toBe(false)
    // /users/me는 init 때 한 번뿐, 버려진 토큰으로 원 요청을 재시도하지도 않는다
    expect(log.filter((l) => l.startsWith('me:'))).toEqual(['me:Bearer tok1'])
    expect(log.filter((l) => l.startsWith('/courses/1'))).toEqual(['/courses/1:Bearer tok1'])
    // 서버 로그아웃은 늦은 refresh 응답 뒤에 나가므로, 그 refresh가 받은 새 쿠키까지 정리된다
    expect(log.indexOf('logout:7')).toBeGreaterThan(log.indexOf('refresh#2:responded'))
  })

  it('로그아웃 전에 보낸 요청이 로그아웃 뒤 401을 받아도 refresh를 보내지 않는다', async () => {
    setupLocks()
    const { log } = installServer()
    const auth = useAuthStore()
    await auth.init()

    const gate = deferred()
    const original = http.defaults.adapter
    http.defaults.adapter = async (config) => {
      if (config.url === '/slow') {
        await gate.promise
        const response = { data: fail(401, 'UNAUTHORIZED').data, status: 401, statusText: '', headers: {}, config, request: {} }
        throw new AxiosError('fail', AxiosError.ERR_BAD_REQUEST, config, {}, response)
      }
      return original(config)
    }

    const request = http.get('/slow')
    await flushPromises()
    await auth.logout()
    gate.resolve()

    await expect(request).rejects.toMatchObject({ status: 401 })
    await flushPromises()
    expect(log.filter((l) => l.startsWith('refresh#'))).toEqual(['refresh#1:sent'])
    expect(getAccessToken()).toBeNull()
    expect(auth.user).toBeNull()
  })
})
