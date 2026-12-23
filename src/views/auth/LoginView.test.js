import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({ getMe: vi.fn() }))
vi.mock('@/api/auth', () => ({
  getProviders: vi.fn(),
  logout: vi.fn(async () => null),
  oauthLoginUrl: (p) => `/oauth2/authorization/${p}`,
}))

const { ApiError, refreshAccessToken } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { getProviders } = await import('@/api/auth')
const { setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { default: LoginView } = await import('./LoginView.vue')

const Blank = { template: '<div />' }
let wrapper = null

async function mountAt(path) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/me', component: Blank },
      { path: '/login', component: LoginView },
    ],
  })
  await router.push(path)
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router, auth: useAuthStore() }
}

beforeEach(() => {
  setAccessToken(null)
  sessionStorage.clear()
  vi.mocked(getProviders).mockReset()
  vi.mocked(getMe).mockReset()
  vi.mocked(refreshAccessToken).mockReset()
  vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useAuthStore().$dispose()
})

describe('LoginView', () => {
  it('서버가 준 제공자 중 아는 것만 버튼으로 보여 준다', async () => {
    vi.mocked(getProviders).mockResolvedValue(['kakao', 'google', 'naver'])
    const { wrapper: w } = await mountAt('/login')
    const buttons = w.findAll('.provider-btn')
    expect(buttons.map((b) => b.text())).toEqual(['카카오로 계속하기', 'Google로 계속하기'])
  })

  it('구글만 설정돼 있으면 구글 버튼만 보인다', async () => {
    vi.mocked(getProviders).mockResolvedValue(['google'])
    const { wrapper: w } = await mountAt('/login')
    expect(w.findAll('.provider-btn').map((b) => b.text())).toEqual(['Google로 계속하기'])
  })

  describe('앱 안에서 연 화면', () => {
    const openIn = (agent) => vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(agent)
    afterEach(() => vi.restoreAllMocks())

    it.each([
      [['kakao', 'google'], '카카오로 로그인해 주세요.'],
      [['google'], '브라우저에서 열어 주세요.'],
    ])('%j: Google 버튼에 안내를 잇고 버튼은 막지 않는다', async (list, ending) => {
      openIn('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 KAKAOTALK 11.5.0')
      vi.mocked(getProviders).mockResolvedValue(list)
      const { wrapper: w } = await mountAt('/login')
      const google = w.find('.provider-btn--google')
      const notice = w.find(`#${google.attributes('aria-describedby')}`)
      expect(notice.text()).toMatch(/^이 앱 안에서는 Google 로그인이 막힐 수 있어요\./)
      expect(notice.text().endsWith(ending)).toBe(true)
      expect(google.attributes('disabled')).toBeUndefined()
    })

    it.each([
      ['일반 브라우저', 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1', ['kakao', 'google']],
      ['Google을 쓰지 않음', 'KAKAOTALK 11.5.0', ['kakao']],
    ])('%s이면 안내가 없다', async (_, agent, list) => {
      openIn(agent)
      vi.mocked(getProviders).mockResolvedValue(list)
      const { wrapper: w } = await mountAt('/login')
      expect(w.text()).not.toContain('막힐 수 있어요')
      expect(w.find('[aria-describedby]').exists()).toBe(false)
    })
  })

  it('버튼을 누르면 쿼리의 redirect와 함께 startLogin을 부르고, 다시 눌러도 한 번만 부른다', async () => {
    vi.mocked(getProviders).mockResolvedValue(['kakao', 'google'])
    const { wrapper: w, auth } = await mountAt('/login?redirect=/me')
    const start = vi.spyOn(auth, 'startLogin').mockImplementation(() => {})
    await w.find('.provider-btn--kakao').trigger('click')
    await w.find('.provider-btn--kakao').trigger('click')
    await w.find('.provider-btn--google').trigger('click')
    expect(start).toHaveBeenCalledTimes(1)
    expect(start).toHaveBeenCalledWith('kakao', '/me')
  })

  it('?error=oauth 이면 실패 안내를 role=alert로 보여 준다', async () => {
    vi.mocked(getProviders).mockResolvedValue(['kakao'])
    const { wrapper: w } = await mountAt('/login?error=oauth')
    const alert = w.find('.login__alert')
    expect(alert.exists()).toBe(true)
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toContain('로그인하지 못했어요')
  })

  it('error 쿼리가 없으면 실패 안내가 없다', async () => {
    vi.mocked(getProviders).mockResolvedValue(['kakao'])
    const { wrapper: w } = await mountAt('/login')
    expect(w.find('.login__alert').exists()).toBe(false)
  })

  it('제공자를 못 불러오면 오류와 다시 시도 버튼을 보이고, 다시 시도하면 버튼이 나온다', async () => {
    vi.mocked(getProviders).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
    const { wrapper: w } = await mountAt('/login')
    expect(w.find('[role="alert"]').text()).toContain('서버에 연결할 수 없어요')

    let answer
    vi.mocked(getProviders).mockReturnValueOnce(new Promise((r) => (answer = r)))
    await w.find('.error-notice button').trigger('click')
    // 다시 불러오는 동안에는 오류 상자가 남고 다시 시도 버튼이 진행 중으로 보인다
    const retry = w.find('.error-notice button')
    expect(retry.exists()).toBe(true)
    expect(retry.attributes('aria-busy')).toBe('true')

    answer(['kakao'])
    await flushPromises()
    expect(w.find('.error-notice').exists()).toBe(false)
    expect(w.findAll('.provider-btn')).toHaveLength(1)
  })

  it('로그인 상태 확인이 끝나기 전에는 버튼 대신 로딩을 보인다', async () => {
    vi.mocked(getProviders).mockResolvedValue(['kakao'])
    vi.mocked(refreshAccessToken).mockReturnValue(new Promise(() => {}))
    const { wrapper: w } = await mountAt('/login')
    expect(w.find('.provider-btn').exists()).toBe(false)
    expect(w.find('.login__providers [role="status"]').exists()).toBe(true)
  })

  it('이미 로그인한 상태면 redirect로 바로 옮긴다', async () => {
    vi.mocked(getProviders).mockResolvedValue(['kakao'])
    vi.mocked(refreshAccessToken).mockImplementation(async () => {
      setAccessToken('tok')
      return { userId: '7', accessToken: 'tok' }
    })
    vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
    const { router } = await mountAt('/login?redirect=/me')
    expect(router.currentRoute.value.fullPath).toBe('/me')
  })

  it('로그인한 상태에서 redirect가 로그인 화면이면 홈으로 간다', async () => {
    vi.mocked(getProviders).mockResolvedValue(['kakao'])
    vi.mocked(refreshAccessToken).mockImplementation(async () => {
      setAccessToken('tok')
      return { userId: '7', accessToken: 'tok' }
    })
    vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
    const { router } = await mountAt('/login?redirect=' + encodeURIComponent('/login?error=oauth'))
    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  it('로그인한 상태에서 바깥 주소 redirect는 무시하고 홈으로 간다', async () => {
    vi.mocked(getProviders).mockResolvedValue(['kakao'])
    vi.mocked(refreshAccessToken).mockImplementation(async () => {
      setAccessToken('tok')
      return { userId: '7', accessToken: 'tok' }
    })
    vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
    const { router } = await mountAt('/login?redirect=//evil.example.com')
    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  describe('소셜 로그인 화면에서 뒤로 와 되살아난 화면(bfcache)', () => {
    const comeBack = (persisted = true) => {
      const event = new Event('pageshow')
      Object.defineProperty(event, 'persisted', { value: persisted })
      window.dispatchEvent(event)
    }
    const signedIn = () => {
      vi.mocked(refreshAccessToken).mockImplementation(async () => {
        setAccessToken('tok')
        return { userId: '7', accessToken: 'tok' }
      })
      vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
    }
    const realLocation = window.location
    let reload

    beforeEach(() => {
      vi.mocked(getProviders).mockResolvedValue(['kakao', 'google'])
      reload = vi.fn()
      Object.defineProperty(window, 'location', { value: { href: '', reload }, configurable: true })
    })
    afterEach(() => {
      Object.defineProperty(window, 'location', { value: realLocation, configurable: true })
    })

    it('그사이 로그인됐으면 로그인 전 화면으로 옮긴다', async () => {
      const { router, auth } = await mountAt('/login?redirect=/me')
      signedIn()
      comeBack()
      await flushPromises()
      expect(auth.isLoggedIn).toBe(true)
      expect(router.currentRoute.value.fullPath).toBe('/me')
    })

    it('로그인하지 않고 왔으면 버튼을 바로 다시 쓸 수 있고 화면은 그대로다', async () => {
      const { wrapper: w, router } = await mountAt('/login?redirect=/me')
      await w.find('.provider-btn--kakao').trigger('click')
      expect(w.find('.provider-btn--google').attributes('disabled')).toBeDefined()
      let fail
      vi.mocked(refreshAccessToken).mockReturnValue(new Promise((_, reject) => (fail = reject)))
      comeBack()
      await flushPromises()
      expect(w.find('.provider-btn--google').attributes('disabled')).toBeUndefined() // 확인을 기다리지 않는다
      fail(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/login?redirect=/me')
      expect(w.find('[role="alert"]').exists()).toBe(false)
      expect(reload).not.toHaveBeenCalled()
    })

    it('다른 회원으로 로그인됐으면 문서를 새로 연다', async () => {
      const { router } = await mountAt('/login?redirect=/me')
      vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'ACCOUNT_CHANGED', 'x'))
      comeBack()
      await flushPromises()
      expect(reload).toHaveBeenCalledTimes(1)
      expect(router.currentRoute.value.fullPath).toBe('/login?redirect=/me')
    })

    it('확인하는 동안 또 뒤로 갔으면 그 화면을 그대로 두고 로그인 상태만 맞춘다', async () => {
      const { router, auth } = await mountAt('/login?redirect=/me')
      let answer
      vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
      vi.mocked(refreshAccessToken).mockReturnValue(
        new Promise((r) => (answer = r)).then(() => setAccessToken('tok')),
      )
      comeBack()
      await router.push('/')
      answer()
      await flushPromises()
      expect(auth.isLoggedIn).toBe(true)
      expect(router.currentRoute.value.fullPath).toBe('/')
    })

    it('확인하는 동안 로그인 버튼을 다시 눌렀으면 끼어들지 않는다', async () => {
      const { wrapper: w, router } = await mountAt('/login?redirect=/me')
      let answer
      vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
      vi.mocked(refreshAccessToken).mockReturnValue(
        new Promise((r) => (answer = r)).then(() => setAccessToken('tok')),
      )
      comeBack()
      await flushPromises()
      await w.find('.provider-btn--kakao').trigger('click')
      answer()
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/login?redirect=/me')
    })

    it('되살아난 것이 아니면(첫 표시) 다시 확인하지 않는다', async () => {
      await mountAt('/login')
      vi.mocked(refreshAccessToken).mockClear()
      comeBack(false)
      await flushPromises()
      expect(refreshAccessToken).not.toHaveBeenCalled()
    })
  })

  describe('소셜 로그인을 취소하거나 실패하고 돌아온 화면', () => {
    beforeEach(() => vi.mocked(getProviders).mockResolvedValue(['kakao']))
    const KEY = 'masil-login-redirect'

    it('보관한 주소를 이어받아 다시 로그인해도 그 주소로 돌아간다', async () => {
      sessionStorage.setItem(KEY, '/me?tab=1')
      const { wrapper: w, router, auth } = await mountAt('/login?error=oauth')
      expect(router.currentRoute.value.query).toEqual({ error: 'oauth', redirect: '/me?tab=1' })
      expect(w.find('.login__alert').exists()).toBe(true)
      const start = vi.spyOn(auth, 'startLogin').mockImplementation(() => {})
      await w.find('.provider-btn--kakao').trigger('click')
      expect(start).toHaveBeenCalledWith('kakao', '/me?tab=1')
    })

    it('보관한 주소가 바깥 주소면 쓰지 않는다', async () => {
      sessionStorage.setItem(KEY, '//evil.example.com')
      const { wrapper: w, router, auth } = await mountAt('/login?error=oauth')
      expect(router.currentRoute.value.fullPath).not.toContain('evil')
      const start = vi.spyOn(auth, 'startLogin').mockImplementation(() => {})
      await w.find('.provider-btn--kakao').trigger('click')
      expect(String(start.mock.calls[0][1])).not.toContain('evil')
    })

    it('실패 표시가 없거나 주소에 redirect가 있으면 보관한 주소를 쓰지 않는다', async () => {
      sessionStorage.setItem(KEY, '/me')
      const first = await mountAt('/login')
      expect(first.router.currentRoute.value.fullPath).toBe('/login')
      first.wrapper.unmount()
      const second = await mountAt('/login?error=oauth&redirect=/')
      expect(second.router.currentRoute.value.query.redirect).toBe('/')
    })

    it('이미 로그인한 상태면 이어받은 주소로 옮긴다', async () => {
      sessionStorage.setItem(KEY, '/me')
      vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok'))
      vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
      const { router } = await mountAt('/login?error=oauth')
      expect(router.currentRoute.value.fullPath).toBe('/me')
    })
  })
})
