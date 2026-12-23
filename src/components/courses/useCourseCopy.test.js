import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/http', async (importOriginal) => ({ ...(await importOriginal()), refreshAccessToken: vi.fn() }))
vi.mock('@/api/users', () => ({ getMe: vi.fn(), getMyCourses: vi.fn() }))
vi.mock('@/api/auth', () => ({ logout: vi.fn(async () => null), oauthLoginUrl: (p) => p }))
vi.mock('@/api/courses', () => ({ getCourse: vi.fn(), deleteCourse: vi.fn(), createCourse: vi.fn(), getRoute: vi.fn() }))

const { ApiError, refreshAccessToken } = await import('@/api/http')
const { getMe, getMyCourses } = await import('@/api/users')
const { getCourse, createCourse, getRoute } = await import('@/api/courses')
const { setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { nextHour } = await import('./courseModel')
const { toLocalIsoString } = await import('@/utils/format')
const { default: CourseDetailView } = await import('@/views/courses/CourseDetailView.vue')

const Blank = { template: '<div />' }
const COURSE = {
  courseId: '5',
  title: '부암동 아침 산책',
  editable: false,
  departure: { name: '주민센터', lat: 37.592, lng: 126.963 },
  arrival: { name: '빵집', lat: 37.596, lng: 126.958 },
  departureTime: null,
  travelMode: 'WALK',
  totalDistanceM: 1600,
  totalDurationSec: 2100,
  routePolyline: [
    [126.963, 37.592],
    [126.958, 37.596],
  ],
  stops: [
    { stopOrder: 2, sourceType: 'TMAP', externalPlaceId: 'b', placeName: '계곡', address: null, lat: 37.595, lng: 126.96, legDistanceM: 400, legDurationSec: 900 },
    { stopOrder: 1, sourceType: 'TOUR_API', externalPlaceId: 'a', placeName: '절터', address: '서울 종로구', lat: 37.594, lng: 126.961, legDistanceM: 700, legDurationSec: 600 },
  ],
}
/** 서버에 저장된 복사본 */
const savedFrom = (body, courseId = '9') => ({
  ...body,
  courseId,
  editable: true,
  createdAt: '2026-12-23T10:00:00',
  stops: body.stops.map((s, i) => ({ ...s, stopOrder: i + 1 })),
})

let wrapper = null
let router = null
/** 서버에 있는 코스 */
let server = {}

beforeAll(() => {
  const proto = window.HTMLDialogElement.prototype
  proto.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  proto.close = function close() {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    setTimeout(() => this.dispatchEvent(new Event('close')))
  }
})

beforeEach(() => {
  vi.resetAllMocks()
  server = { 5: COURSE }
  vi.mocked(getCourse).mockImplementation(async (id) => {
    if (!server[id]) throw new ApiError(404, 'NOT_FOUND', 'x')
    return server[id]
  })
  vi.mocked(createCourse).mockImplementation(async (body) => {
    server[9] = savedFrom(body)
    return { courseId: '9' }
  })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useAuthStore().$dispose()
  setAccessToken(null)
  vi.restoreAllMocks()
})

async function mountView({ loggedIn = true } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (loggedIn) {
    setAccessToken('tok')
    vi.mocked(refreshAccessToken).mockResolvedValue({ userId: '7', accessToken: 'tok' })
    vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '마실', provider: 'KAKAO' })
  } else {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
  }
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      ...['/login', '/courses', '/me', '/courses/:courseId/edit'].map((path) => ({ path, component: Blank })),
      { path: '/courses/:courseId', component: CourseDetailView, props: true },
    ],
  })
  await router.push('/courses/5')
  wrapper = mount({ template: '<RouterView />' }, {
    global: { plugins: [pinia, router], stubs: { MapView: { template: '<div />' } } },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

const button = (w, text) => w.findAll('button').find((b) => b.text() === text)
const press = async (w, text = '내 코스로 복사') => {
  await button(w, text).trigger('click')
  await flushPromises()
}
const lost = () => new ApiError(0, 'TIMEOUT', 'x')

describe('내 코스로 복사', () => {
  it('저장된 값을 그대로 새 코스로 저장하고, 경로를 다시 계산하지 않는다', async () => {
    const w = await mountView()
    await press(w)

    expect(createCourse).toHaveBeenCalledTimes(1)
    const body = vi.mocked(createCourse).mock.calls[0][0]
    expect(body).toEqual({
      title: COURSE.title,
      departure: COURSE.departure,
      arrival: COURSE.arrival,
      departureTime: toLocalIsoString(nextHour()),
      travelMode: 'WALK',
      stops: [COURSE.stops[1], COURSE.stops[0]].map(({ stopOrder: _order, ...rest }) => rest),
      totalDistanceM: 1600,
      totalDurationSec: 2100,
      routePolyline: COURSE.routePolyline,
    })
    expect(getRoute).not.toHaveBeenCalled()

    expect(router.currentRoute.value.path).toBe('/courses/9')
    const notice = w.find('.detail__copied')
    expect(notice.attributes('role')).toBe('status')
    expect(notice.text()).toContain('내 코스로 복사했어요.')
    expect(notice.find('a').attributes('href')).toBe('/me#courses')
    expect(button(w, '내 코스로 복사')).toBeUndefined()

    // 다시 들어오면 안내하지 않고, 원본은 또 복사할 수 있다
    await router.push('/courses/5')
    await flushPromises()
    await router.push('/courses/9')
    await flushPromises()
    expect(w.find('.detail__copied').exists()).toBe(false)
    await router.push('/courses/5')
    await flushPromises()
    await press(w)
    expect(createCourse).toHaveBeenCalledTimes(2)
    expect(getMyCourses).not.toHaveBeenCalled()
  })

  it('경로선과 구간 값이 없는 옛 코스, 긴 제목도 저장할 수 있는 본문이 된다', async () => {
    server[5] = {
      ...COURSE,
      title: '가'.repeat(120),
      totalDistanceM: 0,
      totalDurationSec: 0,
      routePolyline: null,
      stops: COURSE.stops.map((s) => ({ ...s, legDistanceM: null, legDurationSec: null })),
    }
    const w = await mountView()
    await press(w)
    const body = vi.mocked(createCourse).mock.calls[0][0]
    expect(body.title).toBe('가'.repeat(100))
    expect(body.routePolyline).toBeNull()
    expect(body.stops.map((s) => [s.legDistanceM, s.legDurationSec])).toEqual([[null, null], [null, null]])
    expect([body.totalDistanceM, body.totalDurationSec]).toEqual([0, 0])
  })

  it('비회원에게는 보던 화면으로 돌아오는 로그인 링크를 보인다', async () => {
    const w = await mountView({ loggedIn: false })
    const link = w.findAll('a').find((a) => a.text().startsWith('내 코스로 복사'))
    expect(link.attributes('href')).toBe('/login?redirect=/courses/5')
    expect(createCourse).not.toHaveBeenCalled()
  })

  it('두 번 눌러도 한 번만 저장한다', async () => {
    const w = await mountView()
    const el = button(w, '내 코스로 복사').element
    el.click()
    el.click()
    await flushPromises()
    expect(createCourse).toHaveBeenCalledTimes(1)
  })

  it('그사이 원본이 지워지거나 비공개가 됐으면 저장하지 않고 이유를 알린다', async () => {
    const w = await mountView()
    delete server[5]
    await press(w)
    expect(w.find('[role=alert]').text()).toBe('원본 코스가 지워졌거나 비공개로 바뀌어 복사할 수 없어요.')
    expect(createCourse).not.toHaveBeenCalled()
    expect(document.activeElement.textContent.trim()).toBe('내 코스로 복사')
  })

  it('응답이 끊긴 뒤 다시 누르면 저장된 복사본을 찾아, 또 만들지 않고 연다', async () => {
    vi.mocked(createCourse).mockImplementationOnce(async (body) => {
      server[9] = savedFrom(body)
      throw lost()
    })
    vi.mocked(getMyCourses).mockImplementation(async () => [{ courseId: '9', title: COURSE.title, stopCount: 2 }])
    const w = await mountView()
    await press(w)
    expect(w.find('[role=alert]').text()).toContain('저장됐는지 알 수 없어요')

    delete server[5] // 원본이 사라져도 앞에서 저장된 것은 찾는다
    await press(w)
    expect(w.find('dialog[open]').text()).toContain('새로 만들지 않고 이 코스를 열어요')
    await press(w, '네, 이 코스예요')
    expect(createCourse).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/courses/9')
  })

  it('저장 결과를 모르는 채 나가려 하면 확인하고, 다른 코스에는 앞 코스의 내용을 보내지 않는다', async () => {
    vi.mocked(createCourse).mockRejectedValueOnce(lost())
    server[6] = { ...COURSE, courseId: '6', title: '다른 코스' }
    const w = await mountView()
    await press(w)

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await router.push('/courses/6')
    expect(router.currentRoute.value.path).toBe('/courses/5')
    confirm.mockReturnValue(true)
    await router.push('/courses/6')
    await flushPromises()
    await press(w)
    expect(vi.mocked(createCourse).mock.lastCall[0].title).toBe('다른 코스')
    expect(getMyCourses).not.toHaveBeenCalled()
  })

  it('저장하는 중에 나가면 늦게 온 결과가 화면을 옮기지 않는다', async () => {
    let finish
    vi.mocked(createCourse).mockReturnValueOnce(new Promise((r) => (finish = r)))
    const w = await mountView()
    await press(w)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await router.push('/courses')
    finish({ courseId: '9' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/courses')
  })

  it('로그인이 풀리면 이유와 로그인하는 길을 보이고, 저절로 다시 보내지 않는다', async () => {
    vi.mocked(createCourse).mockImplementationOnce(async () => {
      setAccessToken(null)
      throw new ApiError(401, 'UNAUTHORIZED', 'x')
    })
    const w = await mountView()
    await press(w)
    expect(w.find('[role=alert]').text()).toContain('로그아웃돼 복사하지 못했어요')
    expect(w.findAll('a').find((a) => a.text().startsWith('내 코스로 복사')).attributes('href')).toContain('/login')
    expect(createCourse).toHaveBeenCalledTimes(1)
  })

  it('저장하는 중에 로그아웃되면 비공개인 새 코스로 옮기지 않는다', async () => {
    let finish
    vi.mocked(createCourse).mockReturnValueOnce(new Promise((r) => (finish = r)))
    const w = await mountView()
    await press(w)
    setAccessToken(null)
    await flushPromises()
    finish({ courseId: '9' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/courses/5')
    expect(w.find('h1').text()).toBe(COURSE.title)
  })

  it('다른 계정으로 바뀌어 거절되면, 쓰던 내용이 없는 화면에 맞게 알린다', async () => {
    vi.mocked(createCourse).mockImplementationOnce(async () => {
      setAccessToken(null)
      throw new ApiError(401, 'ACCOUNT_CHANGED', 'x')
    })
    const w = await mountView()
    await press(w)
    const text = w.find('[role=alert]').text()
    expect(text).toContain('다른 계정으로 로그인해 요청을 보내지 않았어요')
    expect(text).not.toContain('쓰던 내용')
  })

  it('회원이 바뀌면 앞 회원의 결과를 모르는 저장을 이어받지 않는다', async () => {
    vi.mocked(createCourse).mockRejectedValueOnce(lost())
    const w = await mountView()
    await press(w)
    useAuthStore().user = { userId: '8', nickname: '다른', provider: 'KAKAO' }
    await flushPromises()
    await press(w)
    expect(getMyCourses).not.toHaveBeenCalled()
    expect(createCourse).toHaveBeenCalledTimes(2)
  })

  it('원본을 확인하는 동안 회원이 바뀌면 저장하지 않는다', async () => {
    const w = await mountView()
    let finish
    vi.mocked(getCourse).mockReturnValueOnce(new Promise((r) => (finish = r)))
    await press(w)
    useAuthStore().user = { userId: '8', nickname: '다른', provider: 'KAKAO' }
    await flushPromises()
    finish(COURSE)
    await flushPromises()
    expect(createCourse).not.toHaveBeenCalled()
  })

  it('원본을 확인하는 동안 나가면 저장하지 않는다', async () => {
    const w = await mountView()
    let finish
    vi.mocked(getCourse).mockReturnValueOnce(new Promise((r) => (finish = r)))
    await press(w)
    const confirm = vi.spyOn(window, 'confirm')
    await router.push('/courses')
    finish(COURSE)
    await flushPromises()
    expect(confirm).not.toHaveBeenCalled()
    expect(createCourse).not.toHaveBeenCalled()
  })

  it('복사본의 상세로 옮기지 못했으면, 다시 눌러 또 만들지 않고 연다', async () => {
    const w = await mountView()
    const unblock = router.beforeEach(() => false)
    await press(w)
    expect(router.currentRoute.value.path).toBe('/courses/5')
    unblock()
    await press(w)
    expect(router.currentRoute.value.path).toBe('/courses/9')
    expect(createCourse).toHaveBeenCalledTimes(1)
  })

  it('눌렀을 때 내 코스로 확인되면 복사하지 않는다', async () => {
    const w = await mountView()
    server[5] = { ...COURSE, editable: true }
    await press(w)
    expect(w.find('[role=alert]').text()).toBe('내가 만든 코스라 복사하지 않아도 돼요.')
    expect(createCourse).not.toHaveBeenCalled()
  })
})
