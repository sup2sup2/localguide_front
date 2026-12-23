import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'

vi.mock('./scrollRestore', () => ({
  beginLeave: vi.fn(),
  enterEntry: vi.fn((_path, saved) => saved),
  restoreScroll: vi.fn(),
  saveOnPageHide: vi.fn(),
}))

vi.mock('@/api/users', () => ({ getMe: vi.fn() }))
vi.mock('@/api/http', async (importOriginal) => ({ ...(await importOriginal()), refreshAccessToken: vi.fn() }))

const { ApiError, refreshAccessToken } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { beginLeave, enterEntry, restoreScroll, saveOnPageHide } = await import('./scrollRestore')
const { createAppRouter } = await import('./index')

let router
beforeEach(async () => {
  vi.clearAllMocks()
  router = createAppRouter(createMemoryHistory())
  await router.push('/places/1')
})
afterEach(() => {
  document.title = ''
})

describe('탭 제목', () => {
  it('화면을 옮기면 그 화면의 제목을 쓴다', async () => {
    expect(document.title).toBe('관광지 정보 | Masil')
    await router.push('/courses')
    expect(document.title).toBe('마실 코스 | Masil')
  })

  it('첫 화면이 홈이어도 제목을 넣는다', async () => {
    document.title = ''
    await createAppRouter(createMemoryHistory()).push('/')
    expect(document.title).toBe('Masil - 천천히 걸어야 보이는 동네')
  })

  it('이동을 취소하면 지금 제목을 그대로 둔다', async () => {
    document.title = '경복궁 | Masil'
    router.beforeEach(() => false)
    await router.push('/courses')
    expect(router.currentRoute.value.path).toBe('/places/1')
    expect(document.title).toBe('경복궁 | Masil')
  })

  it('본문 바로가기(#main)로 가도 상세 화면이 넣은 제목을 그대로 둔다', async () => {
    document.title = '경복궁 | Masil'
    await router.push('/places/1#main')
    expect(document.title).toBe('경복궁 | Masil')
    await router.push('/places/2')
    expect(document.title).toBe('관광지 정보 | Masil')
  })
})

describe('스크롤', () => {
  const behave = (...args) => router.options.scrollBehavior(...args)
  const at = (path) => router.resolve(path)

  it('저장된 위치는 내용이 그려진 뒤 옮기도록 맡긴다', async () => {
    expect(behave(at('/courses'), at('/places/1'), { left: 0, top: 900 })).toBe(false)
    expect(enterEntry).toHaveBeenLastCalledWith('/courses', { left: 0, top: 900 })
    expect(restoreScroll).toHaveBeenCalledWith({ left: 0, top: 900 })
  })

  it('되돌리는 중에 떠난 화면이면 따로 남긴 위치를 쓴다', () => {
    vi.mocked(enterEntry).mockReturnValueOnce({ left: 0, top: 1200 })
    expect(behave(at('/guides'), at('/chat'), { left: 0, top: 0 })).toBe(false)
    expect(restoreScroll).toHaveBeenCalledWith({ left: 0, top: 1200 })
  })

  it('이동을 시작할 때와 새로고침할 때 떠날 준비를 하고, 같은 주소로 다시 가면 화면이 바뀐 것으로 보지 않는다', async () => {
    vi.mocked(beginLeave).mockClear()
    await router.push('/courses')
    expect(beginLeave).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('pagehide'))
    expect(saveOnPageHide).toHaveBeenCalled()

    vi.mocked(enterEntry).mockClear()
    await router.push('/courses')
    await Promise.resolve()
    expect(enterEntry).not.toHaveBeenCalled()
  })

  it('새 화면은 맨 위, 쿼리만 바뀌면 그대로, 해시는 그 자리로 간다', () => {
    expect(behave(at('/courses'), at('/'), null)).toEqual({ top: 0 })
    expect(behave(at('/courses?page=2'), at('/courses'), null)).toBe(false)
    expect(behave(at('/courses#main'), at('/courses'), null)).toMatchObject({ el: '#main', behavior: 'smooth' })
    expect(behave(at('/me#courses'), at('/courses/1'), null)).toEqual({ el: '#courses', top: 24, behavior: 'auto' })
    expect(restoreScroll).not.toHaveBeenCalled()
  })
})

describe('회원 전용 화면의 파일', () => {
  /** 로그인 확인의 단계마다 붙잡아 둔 라우터 */
  function setup(load) {
    setActivePinia(createPinia())
    setAccessToken(null)
    const step = {}
    vi.mocked(refreshAccessToken).mockReturnValue(
      new Promise((resolve, reject) => {
        step.member = resolve
        step.signedOut = () => reject(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
      }).then(() => setAccessToken('tok')),
    )
    vi.mocked(getMe).mockReturnValue(
      new Promise((resolve) => (step.me = () => resolve({ userId: '7', nickname: '마실', provider: 'KAKAO' }))),
    )
    const r = createAppRouter(createMemoryHistory())
    for (const { name, components } of r.getRoutes()) {
      if (name === 'mypage') components.default = load
      if (name === 'login') components.default = { template: '<p />' }
    }
    return { r, step }
  }
  afterEach(() => {
    useAuthStore().$dispose()
    setAccessToken(null)
  })

  it('회원인 것을 알면 내 정보를 기다리는 동안 미리 받는다', async () => {
    const load = vi.fn(async () => ({ template: '<p />' }))
    const { r, step } = setup(load)
    const going = r.push('/me')
    await flushPromises()
    expect(load).not.toHaveBeenCalled()
    step.member()
    await flushPromises()
    expect(load).toHaveBeenCalledTimes(1)
    expect(r.currentRoute.value.path).toBe('/')
    step.me()
    await going
    expect(r.currentRoute.value.path).toBe('/me')

    // 확인이 끝난 뒤에는 토큰이 바뀌어도 더 받지 않는다
    load.mockClear()
    setAccessToken('next')
    expect(load).not.toHaveBeenCalled()
  })

  it('비회원이면 받지 않고 로그인 화면으로 보낸다', async () => {
    const load = vi.fn(async () => ({ template: '<p />' }))
    const { r, step } = setup(load)
    const going = r.push('/me')
    step.signedOut()
    await going
    expect(r.currentRoute.value.fullPath).toBe('/login?redirect=/me')
    expect(load).not.toHaveBeenCalled()
  })

  it('미리 받다가 실패해도 알리지 않고, 실제로 옮길 때 다시 받는다', async () => {
    const load = vi.fn(async () => ({ template: '<p />' })).mockRejectedValueOnce(new Error('404'))
    const { r, step } = setup(load)
    const onError = vi.fn()
    r.onError(onError)
    const going = r.push('/me')
    step.member()
    await flushPromises()
    step.me()
    await going
    expect(r.currentRoute.value.path).toBe('/me')
    expect(load).toHaveBeenCalledTimes(2)
    expect(onError).not.toHaveBeenCalled()
  })
})
