import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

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
  getMyApplications: vi.fn(async () => []),
  getMyRecruits: vi.fn(async () => []),
}))
vi.mock('@/api/verification', () => ({ getMyVerification: vi.fn(async () => ({ verified: false })) }))
// 마이페이지가 관리자인지 확인할 때 부른다
vi.mock('@/api/admin', () => ({ getAdminUsers: vi.fn(async () => emptyPage), runTourSync: vi.fn() }))
vi.mock('@/api/auth', () => ({
  logout: vi.fn(async () => null),
  oauthLoginUrl: (p) => `/oauth2/authorization/${p}`,
}))
// 로그인하면 App이 채팅 실시간 연결과 방 목록 읽기를 시작한다(stores/chat bindToAuth). 실제 연결·요청을 막는다.
vi.mock('@/api/stomp', async () => {
  const { ref } = await import('vue')
  const state = ref('offline')
  return {
    chatSocket: {
      state,
      start: vi.fn(() => {
        state.value = 'connected'
      }),
      stop: vi.fn(() => {
        state.value = 'offline'
      }),
      retry: vi.fn(),
      publish: vi.fn(),
      subscribe: vi.fn(() => () => {}),
    },
    userUpdatesDestination: (id) => `/sub/users/${id}/chat-updates`,
    roomDestination: (id) => `/sub/chat/rooms/${id}`,
    ERRORS_DESTINATION: '/user/queue/errors',
    SEND_DESTINATION: '/pub/chat/messages',
  }
})
// 홈·둘러보기·관광지 상세(contents)가 부르는 공개 API. 실제 요청을 막는다.
const emptyPage = vi.hoisted(() => ({ content: [], page: 1, size: 12, totalElements: 0, totalPages: 0 }))
vi.mock('@/api/contents', () => ({ getContents: vi.fn(async () => emptyPage) }))
vi.mock('@/api/regions', () => ({ getSido: vi.fn(async () => []), getSigungu: vi.fn(async () => []) }))
// 코스·노트 상세는 불러오는 중인 채로 둔다
vi.mock('@/api/courses', async (importOriginal) => ({ ...(await importOriginal()), getCourse: vi.fn(() => new Promise(() => {})) }))
vi.mock('@/api/localPosts', async (importOriginal) => ({ ...(await importOriginal()), getLocalPost: vi.fn(() => new Promise(() => {})) }))
vi.mock('@/api/tourSpots', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    getTourSpot: vi.fn(async (spotId) => ({
      spotId: String(spotId),
      contentId: String(spotId),
      contentTypeId: 12,
      regionCode: '11110',
      regionName: '서울특별시 종로구',
      title: '테스트 관광지',
      addr1: '',
      addr2: '',
      mapx: null,
      mapy: null,
      firstImage: null,
      overview: '',
      overviewUnavailable: true,
      tel: null,
      homepage: null,
    })),
  }
})
vi.mock('@/api/chat', () => ({
  getRooms: vi.fn(async () => []),
  getMessages: vi.fn(),
  markRead: vi.fn(),
  leaveRoom: vi.fn(),
  openDirectRoom: vi.fn(),
}))

const { ApiError, refreshAccessToken } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { setAccessToken } = await import('@/api/token')
const { default: App } = await import('./App.vue')
const { createAppRouter } = await import('./router')
const { useAuthStore } = await import('./stores/auth')
const { useChatBadgeStore } = await import('./stores/chatBadge')
const { createMemoryHistory } = await import('vue-router')
const { chatSocket } = await import('@/api/stomp')
const { getRooms } = await import('@/api/chat')

// 테스트가 실제 WebSocket·XHR을 만들지 않는지 주소와 함께 기록한다(테스트마다 비우고 afterEach에서 확인)
const network = { ws: [], xhr: [] }
const RealWebSocket = globalThis.WebSocket
let xhrSpy
beforeAll(() => {
  globalThis.WebSocket = class RecordingWebSocket {
    constructor(url) {
      network.ws.push(String(url))
      throw new Error('테스트에서 실제 WebSocket을 열면 안 된다')
    }
  }
  xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation((method, url) => {
    network.xhr.push(`${method} ${url}`)
    throw new Error('테스트에서 실제 XHR을 보내면 안 된다')
  })
})
afterAll(() => {
  globalThis.WebSocket = RealWebSocket
  xhrSpy?.mockRestore()
})

// jsdom에는 scrollTo가 없어 라우터 scrollBehavior가 경고를 남긴다
window.scrollTo = vi.fn()

let router
let current = null

beforeEach(() => {
  network.ws.length = 0
  network.xhr.length = 0
  setAccessToken(null)
  vi.mocked(getMe).mockReset()
  vi.mocked(getRooms).mockReset().mockResolvedValue([])
  vi.mocked(chatSocket.start).mockClear()
  vi.mocked(chatSocket.subscribe).mockClear()
})

afterEach(async () => {
  await flushPromises()
  current?.unmount()
  current = null
  // 스토어의 토큰 구독을 풀어 다음 테스트에 남지 않게 한다
  useAuthStore().$dispose()
  // 모든 테스트: 실제 WebSocket·XHR을 만들지 않았다(필요한 API 모듈은 위에서 mock한다)
  expect(network).toEqual({ ws: [], xhr: [] })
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
  it('비로그인: 건너뛰기 링크, 주 메뉴 4개, 로그인 버튼', async () => {
    loggedOut()
    const wrapper = await mountAt('/')

    expect(wrapper.find('a.skip-link').attributes('href')).toBe('#main')
    const nav = wrapper.find('nav[aria-label="주 메뉴"]')
    expect(nav.findAll('a').map((a) => a.text())).toEqual(['홈', '마실 코스', '동네 투어', '채팅'])
    expect(nav.find('a[aria-current="page"]').text()).toBe('홈')
    expect(wrapper.find('.app-header__login').text()).toBe('로그인')
    expect(wrapper.text()).toContain('한국관광공사 TourAPI')
  })

  it('회원 전용 화면은 비로그인이면 /login?redirect= 로 보낸다', async () => {
    loggedOut()
    await mountAt('/courses/new')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/courses/new')
  })

  it('마실 코스는 비회원도 로그인 없이 산책 노트 목록으로 본다', async () => {
    loggedOut()
    const wrapper = await mountAt('/courses')
    expect(router.currentRoute.value.fullPath).toBe('/courses')
    expect(document.title).toBe('마실 코스 | Masil')
    expect(wrapper.find('h1').text()).toBe('마실 코스')
    expect(wrapper.find('h2').text()).toContain('현지인이 쓴 산책 노트')
  })

  it('로그인: 닉네임 메뉴(disclosure)와 채팅 안 읽음 배지', async () => {
    vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok'))
    vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
    vi.mocked(getRooms).mockResolvedValue([
      { roomId: '1', roomType: 'DIRECT', otherUser: { userId: '8', nickname: '이웃' }, lastMessageAt: null, unreadCount: 2 },
      { roomId: '2', roomType: 'DIRECT', otherUser: { userId: '9', nickname: '가이드' }, lastMessageAt: null, unreadCount: 1 },
    ])
    const wrapper = await mountAt('/chat')
    await flushPromises()

    // 로그인하면 채팅 연결을 시작하고 내 chat-updates를 구독하며, 방 목록의 안 읽음 합계가 배지가 된다
    expect(chatSocket.start).toHaveBeenCalledTimes(1)
    expect(vi.mocked(chatSocket.subscribe).mock.calls.map((c) => c[0])).toContain('/sub/users/7/chat-updates')
    expect(useChatBadgeStore().unread).toBe(3)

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

describe('주 메뉴와 계정 메뉴', () => {
  it.each(['/coursesabc', '/chatty', '/guidesx', '/postsz', '/courses/1/x'])('없는 주소(%s)에서는 현재 메뉴를 표시하지 않는다', async (path) => {
    loggedOut()
    const wrapper = await mountAt(path)
    expect(wrapper.find('nav a[aria-current="page"]').exists()).toBe(false)
    expect(wrapper.find('nav .is-current').exists()).toBe(false)
  })

  it.each([
    ['/places/12', '홈'],
    ['/explore?source=LOCAL', '홈'],
    ['/courses', '마실 코스'],
    ['/courses/1', '마실 코스'],
    ['/posts/1', '마실 코스'],
  ])('있는 주소(%s)에서는 해당 메뉴(%s)를 표시한다', async (path, label) => {
    loggedOut()
    const wrapper = await mountAt(path)
    expect(wrapper.find('nav a[aria-current="page"]').text()).toBe(label)
  })

  it('/me에서 계정 메뉴의 마이페이지를 누르면 메뉴를 닫고 메뉴 버튼으로 포커스를 돌려준다', async () => {
    vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok'))
    vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
    const wrapper = await mountAt('/me')
    const button = wrapper.find('.user-menu__button')
    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('true')
    await wrapper.find('#user-menu-list a').trigger('click')
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(button.element)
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

describe('본문으로 건너뛰기', () => {
  it('주소와 방문 기록을 바꾸지 않고 main으로 포커스와 화면 위치를 옮긴다', async () => {
    loggedOut()
    const wrapper = await mountAt('/explore?contentTypeId=12')
    const main = document.getElementById('main')
    main.scrollIntoView = vi.fn() // jsdom에는 없다
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    wrapper.find('a.skip-link').element.dispatchEvent(event)
    await flushPromises()
    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(main)
    expect(main.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.fullPath).toBe('/explore?contentTypeId=12')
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
