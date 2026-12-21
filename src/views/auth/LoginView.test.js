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
})
