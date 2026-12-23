// 같은 브라우저의 탭 두 개. 모듈을 따로 불러 탭마다 토큰과 스토어를 갖게 하고, BroadcastChannel은 흉내 낸다.
import { flushPromises } from '@vue/test-utils'
import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ME = { userId: '7', nickname: '마실', provider: 'KAKAO' }
const OTHER = { userId: '8', nickname: '이웃', provider: 'GOOGLE' }

let channels
let sent
class FakeChannel {
  constructor(name) {
    this.name = name
    channels.add(this)
  }

  postMessage(data) {
    sent.push(data)
    for (const c of channels) if (c !== this && c.name === this.name) c.onmessage?.({ data: structuredClone(data) })
  }

  close() {
    channels.delete(this)
  }
}

const tabs = []

/** @param {{me: object, refresh?: () => Promise<any>}} options */
async function openTab({ me, refresh = async () => {} }) {
  vi.resetModules()
  const { createPinia } = await import('pinia')
  const { http } = await import('@/api/http')
  const token = await import('@/api/token')
  const { useAuthStore } = await import('./auth')
  const calls = []
  http.defaults.adapter = async (config) => {
    calls.push(config.url)
    let data = null
    if (config.url === '/auth/refresh') {
      await refresh()
      data = { userId: me.userId, accessToken: `secret-${me.userId}` }
    } else if (config.url === '/users/me') data = me
    return { data: { success: true, code: 'OK', message: 'OK', data }, status: 200, statusText: '', headers: {}, config, request: {} }
  }
  const tab = { auth: useAuthStore(createPinia()), token, calls }
  tabs.push(tab)
  return tab
}

beforeEach(() => {
  channels = new Set()
  sent = []
  localStorage.clear()
  vi.stubGlobal('BroadcastChannel', FakeChannel)
})

afterEach(() => {
  for (const { auth } of tabs.splice(0)) auth.$dispose()
  expect(channels.size).toBe(0)
  vi.unstubAllGlobals()
})

/** 그 탭의 회원 전용 요청은 401이고, refresh하면 cookie()의 회원으로 토큰이 나온다 */
function serveMember(tab, http, cookie) {
  const saved = []
  http.defaults.adapter = async (config) => {
    const auth = config.headers.get('Authorization')
    const respond = (status, data, code = 'OK') => {
      const response = { data: { success: status < 300, code, message: code, data }, status, statusText: '', headers: {}, config, request: {} }
      if (status < 300) return response
      throw new AxiosError('fail', AxiosError.ERR_BAD_REQUEST, config, {}, response)
    }
    if (config.url === '/auth/refresh') return respond(200, { userId: cookie(), accessToken: `fresh-${cookie()}` })
    if (config.url === '/users/me') return respond(200, cookie() === '7' ? ME : OTHER)
    if (!auth?.includes('fresh')) return respond(401, null, 'UNAUTHORIZED')
    saved.push(auth)
    return respond(200, null)
  }
  return saved
}

describe('refresh 쿠키가 다른 회원의 것일 때', () => {
  it.each([
    ['로그아웃된 탭', true],
    ['토큰이 만료된 탭', false],
  ])('%s의 쓰기 요청을 다른 계정으로 보내지 않는다', async (_, loggedOut) => {
    const a = await openTab({ me: ME })
    const b = await openTab({ me: ME })
    const { http } = await import('@/api/http')
    const { messageOf } = await import('@/api/errors')
    await Promise.all([a.auth.init(), b.auth.init()])
    let owner = '8'
    const saved = serveMember(b, http, () => owner)
    if (loggedOut) await a.auth.logout()
    const results = await Promise.allSettled([http.post('/local-posts', {}), http.post('/files', {}), http.post('/local-posts', {})])
    for (const r of results) expect(r.reason).toMatchObject({ status: 401, code: 'ACCOUNT_CHANGED' })
    await expect(http.post('/local-posts', {})).rejects.toMatchObject({ code: 'ACCOUNT_CHANGED' }) // 다시 눌러도 같다
    expect(saved).toEqual([])
    expect(b.auth.isLoggedIn).toBe(false)
    expect(b.token.getAccessToken()).toBeNull()
    expect(messageOf('ACCOUNT_CHANGED')).toContain('다른 계정')
    // 이미 로그아웃된 탭은 요청한 화면이 오류를 직접 받는다
    expect(b.auth.signedOutError?.code).toBe(loggedOut ? undefined : 'ACCOUNT_CHANGED')

    // 같은 회원이 다시 로그인했으면 이어서 쓸 수 있다
    owner = '7'
    await http.post('/local-posts', {})
    await flushPromises()
    expect(saved).toEqual(['Bearer fresh-7'])
    expect(b.auth.user).toEqual(ME)
    expect(b.auth.signedOutError).toBeNull()
  })

  it('요청을 보낸 뒤 이 탭이 다른 계정으로 로그인했으면 그 요청을 새 계정으로 다시 보내지 않는다', async () => {
    const tab = await openTab({ me: ME })
    const { http } = await import('@/api/http')
    await tab.auth.init()
    const saved = serveMember(tab, http, () => '8')
    const serve = http.defaults.adapter
    let release
    const gate = new Promise((r) => (release = r))
    http.defaults.adapter = async (config) => {
      if (config.url === '/local-posts') await gate
      return serve(config)
    }
    const request = http.post('/local-posts', {}).catch((e) => e)
    await flushPromises()
    await tab.auth.setSession({ userId: '8', accessToken: 'fresh-8' })
    release()
    expect((await request).code).toBe('ACCOUNT_CHANGED')
    expect(saved).toEqual([])
    expect(tab.auth.user).toEqual(OTHER)
  })
})

describe('다른 탭의 로그아웃', () => {
  it.each([
    ['로그아웃', (auth) => auth.logout()],
    ['탈퇴', (auth) => auth.clearAfterWithdrawal()],
  ])('%s하면 같은 회원의 다른 탭도 로그아웃 상태가 된다', async (_, end) => {
    const a = await openTab({ me: ME })
    const b = await openTab({ me: ME })
    await Promise.all([a.auth.init(), b.auth.init()])
    const generation = b.token.getSessionGeneration()
    await end(a.auth)
    expect(b.auth.isLoggedIn).toBe(false)
    expect(b.token.getAccessToken()).toBeNull()
    expect(b.token.getSessionGeneration()).toBe(generation + 1) // 보내 둔 요청이 로그인을 되살리지 못한다
    expect(b.calls).not.toContain('/auth/logout')
    expect(sent).toEqual([{ type: 'logout', userId: '7' }])
    expect(JSON.stringify([sent, { ...localStorage }, { ...sessionStorage }])).not.toContain('secret')
  })

  it('다른 계정으로 로그인한 탭은 그대로 둔다', async () => {
    const a = await openTab({ me: ME })
    const b = await openTab({ me: OTHER })
    await Promise.all([a.auth.init(), b.auth.init()])
    await a.auth.logout()
    expect(b.auth.user).toEqual(OTHER)
    expect(b.token.getAccessToken()).toBe('secret-8')
  })

  it('누구인지 확인하는 중에 알림이 와도 그 회원이면 로그인되지 않고, 다른 회원이면 로그인된다', async () => {
    const a = await openTab({ me: ME })
    await a.auth.init()
    let release
    const gate = new Promise((r) => (release = r))
    const same = await openTab({ me: ME, refresh: () => gate })
    const other = await openTab({ me: OTHER })
    const starting = [same.auth.init(), other.auth.init()]
    await flushPromises()
    const ending = a.auth.logout()
    release()
    await Promise.all([...starting, ending])
    expect(same.auth.ready).toBe(true)
    expect(same.auth.isLoggedIn).toBe(false)
    expect(same.token.getAccessToken()).toBeNull()
    expect(other.auth.user).toEqual(OTHER)
  })

  it('로그아웃 상태에서 받은 알림은 다음 로그인을 막지 않는다', async () => {
    const a = await openTab({ me: ME })
    const b = await openTab({ me: ME })
    await Promise.all([a.auth.init(), b.auth.init()])
    await b.auth.logout()
    await a.auth.setSession({ userId: '7', accessToken: 'new' })
    expect(a.auth.user).toEqual(ME)
  })

  it('BroadcastChannel이 없는 브라우저에서도 이 탭은 로그아웃한다', async () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    const a = await openTab({ me: ME })
    await a.auth.init()
    await a.auth.logout()
    expect(a.auth.isLoggedIn).toBe(false)
  })
})
