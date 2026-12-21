import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({
  getMe: vi.fn(),
  checkNickname: vi.fn(),
  updateNickname: vi.fn(),
  getMyCourses: vi.fn(async () => []),
  getMyPosts: vi.fn(async () => []),
}))
vi.mock('@/api/verification', () => ({ getMyVerification: vi.fn(async () => ({ verified: false })) }))
vi.mock('@/api/auth', () => ({
  logout: vi.fn(async () => null),
  oauthLoginUrl: (p) => `/oauth2/authorization/${p}`,
}))

const { ApiError, refreshAccessToken } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { setAccessToken } = await import('@/api/token')
const { default: App } = await import('./App.vue')
const { createAppRouter } = await import('./router')
const { useAuthStore } = await import('./stores/auth')
const { useChatBadgeStore } = await import('./stores/chatBadge')
const { createMemoryHistory } = await import('vue-router')

// jsdom에는 scrollTo가 없어 라우터 scrollBehavior가 경고를 남긴다
window.scrollTo = vi.fn()

let router
let current = null

beforeEach(() => {
  setAccessToken(null)
  vi.mocked(getMe).mockReset()
})

afterEach(() => {
  current?.unmount()
  current = null
  // 스토어의 토큰 구독을 풀어 다음 테스트에 남지 않게 한다
  useAuthStore().$dispose()
})

// 테스트마다 새 pinia와 새 라우터(memory history)로 앱을 띄운다.
async function mountAt(path) {
  const pinia = createPinia()
  setActivePinia(pinia)
  router = createAppRouter(createMemoryHistory())
  // 마운트 전에 이동을 끝내 둬야 app.use(router)가 '/'로 첫 이동을 하지 않는다
  await router.push(path)
  const wrapper = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await router.isReady()
  await useAuthStore().init()
  await flushPromises()
  current = wrapper
  return wrapper
}

const loggedOut = () =>
  vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))

describe('레이아웃', () => {
  it('비로그인: 건너뛰기 링크, 주 메뉴 3개, 로그인 버튼', async () => {
    loggedOut()
    const wrapper = await mountAt('/')

    expect(wrapper.find('a.skip-link').attributes('href')).toBe('#main')
    const nav = wrapper.find('nav[aria-label="주 메뉴"]')
    expect(nav.findAll('a').map((a) => a.text())).toEqual(['둘러보기', '산책 코스', '채팅'])
    expect(nav.find('a[aria-current="page"]').text()).toBe('둘러보기')
    expect(wrapper.find('.app-header__login').text()).toBe('로그인')
    expect(wrapper.text()).toContain('한국관광공사 TourAPI')
  })

  it('회원 전용 화면은 비로그인이면 /login?redirect= 로 보낸다', async () => {
    loggedOut()
    await mountAt('/courses/new')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/courses/new')
  })

  it('로그인: 닉네임 메뉴(disclosure)와 채팅 안 읽음 배지', async () => {
    vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok'))
    vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
    const wrapper = await mountAt('/chat')
    useChatBadgeStore().setUnread(3)
    await flushPromises()

    expect(wrapper.find('.app-header__login').exists()).toBe(false)
    const button = wrapper.find('.user-menu__button')
    expect(button.text()).toContain('마실')
    expect(button.attributes('aria-haspopup')).toBeUndefined()
    expect(button.attributes('aria-controls')).toBe('user-menu-list')
    expect(button.attributes('aria-expanded')).toBe('false')
    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('#user-menu-list').text()).toContain('마이페이지')
    expect(wrapper.find('.app-header__badge').text()).toBe('3')
    expect(wrapper.find('nav a[aria-current="page"]').text()).toContain('채팅')
  })

  it('없는 경로는 NotFound 화면과 홈 링크', async () => {
    loggedOut()
    const wrapper = await mountAt('/no/such/page')
    expect(wrapper.find('h1').text()).toBe('찾는 길이 없어요')
    expect(wrapper.find('.not-found a').attributes('href')).toBe('/')
    expect(document.title).toContain('페이지를 찾을 수 없음')
  })
})

describe('로그인 링크의 redirect', () => {
  it('login=success 쿼리는 빼고 나머지 쿼리는 유지한다', async () => {
    loggedOut()
    const wrapper = await mountAt('/places/12?a=1&login=success')
    const href = wrapper.find('.app-header__login').attributes('href')
    const target = router.resolve(href)
    expect(target.path).toBe('/login')
    expect(target.query.redirect).toBe('/places/12?a=1')
  })

  it('/?login=success 에서는 redirect 없이 /login', async () => {
    loggedOut()
    const wrapper = await mountAt('/?login=success')
    expect(wrapper.find('.app-header__login').attributes('href')).toBe('/login')
  })
})

describe('화면 이동 때 포커스', () => {
  it('첫 진입은 main으로 옮기지 않고, 다른 화면으로 이동하면 main#main으로 옮긴다', async () => {
    loggedOut()
    await mountAt('/')
    const main = document.getElementById('main')
    expect(document.activeElement).not.toBe(main)

    await router.push('/places/12')
    await flushPromises()
    expect(document.activeElement).toBe(main)
  })

  it('같은 path에서 쿼리만 바뀌면 포커스를 옮기지 않는다', async () => {
    loggedOut()
    const wrapper = await mountAt('/explore')
    const loginLink = wrapper.find('.app-header__login').element
    loginLink.focus()
    expect(document.activeElement).toBe(loginLink)

    await router.push('/explore?contentTypeId=12')
    await flushPromises()
    expect(document.activeElement).toBe(loginLink)
  })
})

describe('로그아웃 뒤 포커스', () => {
  const loggedIn = () => {
    vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok'))
    vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
  }

  async function logoutFromMenu(wrapper) {
    await wrapper.find('.user-menu__button').trigger('click')
    const logoutButton = wrapper.findAll('#user-menu-list button').find((b) => b.text() === '로그아웃')
    logoutButton.element.focus()
    await logoutButton.trigger('click')
    await flushPromises()
  }

  it('공개 화면에서는 새로 나타난 로그인 링크로 옮긴다', async () => {
    loggedIn()
    const wrapper = await mountAt('/explore')
    await logoutFromMenu(wrapper)

    const login = wrapper.find('.app-header__login')
    expect(login.exists()).toBe(true)
    expect(document.activeElement).toBe(login.element)
    expect(router.currentRoute.value.path).toBe('/explore')
  })

  it('회원 전용 화면에서는 홈으로 이동하고 main으로 옮긴다', async () => {
    loggedIn()
    const wrapper = await mountAt('/me')
    expect(router.currentRoute.value.path).toBe('/me')
    await logoutFromMenu(wrapper)

    expect(router.currentRoute.value.path).toBe('/')
    expect(document.activeElement).toBe(document.getElementById('main'))
  })
})
