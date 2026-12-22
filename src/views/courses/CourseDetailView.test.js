import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({ getMe: vi.fn() }))
vi.mock('@/api/auth', () => ({ logout: vi.fn(async () => null), oauthLoginUrl: (p) => `/oauth2/authorization/${p}` }))
vi.mock('@/api/courses', () => ({ getCourse: vi.fn(), deleteCourse: vi.fn() }))

const { ApiError, refreshAccessToken } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { getCourse, deleteCourse } = await import('@/api/courses')
const { setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { default: CourseDetailView } = await import('./CourseDetailView.vue')

const Blank = { template: '<div />' }
// 지도만 props를 받는 대역으로 바꾼다(Leaflet 없이). 좌표 변환(geo)은 실제 함수를 쓴다.
const MapStub = {
  name: 'MapView',
  props: ['markers', 'polyline', 'height', 'label', 'fitPadding'],
  template: '<div class="map-stub" role="region" :aria-label="label"></div>',
}
let wrapper = null

const COURSE = {
  courseId: '5',
  title: '부암동 아침 산책',
  editable: true,
  departure: { name: '부암동 주민센터', lat: 37.592, lng: 126.963 },
  arrival: { name: '능금나무길 빵집', lat: 37.596, lng: 126.958 },
  departureTime: '2026-12-21T09:00:00',
  travelMode: 'WALK',
  totalDistanceM: 1600,
  totalDurationSec: 2100,
  routePolyline: [
    [126.963, 37.592],
    [126.958, 37.596],
  ],
  stops: [
    { stopOrder: 2, sourceType: 'TMAP', externalPlaceId: 'b', placeName: '백사실계곡', address: null, lat: 37.595, lng: 126.96, legDistanceM: 400, legDurationSec: 900 },
    { stopOrder: 1, sourceType: 'TMAP', externalPlaceId: 'a', placeName: '백석동천 터', address: '서울 종로구', lat: 37.594, lng: 126.961, legDistanceM: 700, legDurationSec: 600 },
  ],
  createdAt: '2026-12-20T09:00:00',
  updatedAt: '2026-12-20T09:00:00',
}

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
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', component: Blank },
      { path: '/courses', component: Blank },
      { path: '/courses/:courseId', component: CourseDetailView, props: true },
      { path: '/courses/:courseId/edit', component: Blank },
    ],
  })
  await router.push('/courses/5')
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router], stubs: { MapView: MapStub } }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router }
}

beforeEach(() => {
  vi.mocked(getCourse).mockReset()
  vi.mocked(deleteCourse).mockReset()
  vi.mocked(refreshAccessToken).mockReset()
  vi.mocked(getMe).mockReset()
  document.title = ''
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useAuthStore().$dispose()
  setAccessToken(null)
})

describe('CourseDetailView', () => {
  it('제목, 요약, 지도, 출발→경유지→도착 순서와 구간을 보여 준다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    const { w } = await mountView()

    expect(getCourse).toHaveBeenCalledWith('5')
    expect(w.find('h1').text()).toBe('부암동 아침 산책')
    expect(document.title).toBe('부암동 아침 산책 | Masil')
    const facts = w.find('.facts').text()
    expect(facts).toContain('이동 수단도보')
    expect(facts).toContain('1.6km')
    expect(facts).toContain('약 35분')
    expect(facts).toContain('2곳')
    expect(facts).toContain('2026.12.21 09:00')

    const list = w.find('ol.stops')
    expect(list.attributes('role')).toBe('list')
    const items = w.findAll('ol.stops > li')
    expect(items.map((li) => li.find('.stop__badge').text())).toEqual(['출발', '1', '2', '도착'])
    // 원형 배지는 보조기기에 숨기고, 뜻을 밝힌 sr 문구를 읽힌다
    expect(items.every((li) => li.find('.stop__badge').attributes('aria-hidden') === 'true')).toBe(true)
    expect(items.map((li) => li.find('.stop__marker .sr-only').text())).toEqual([
      '출발지:',
      '1번째 경유지:',
      '2번째 경유지:',
      '도착지:',
    ])
    expect(items[1].text()).toContain('백석동천 터')
    expect(items[1].text()).toContain('700m, 10분')
    expect(items[2].text()).toContain('백사실계곡')
    expect(items[2].text()).toContain('400m, 15분')
    // 도착지 구간 = 총합 - 경유지 구간
    expect(items[3].text()).toContain('500m, 10분')

    // 지도 영역 이름은 MapView 하나만 붙인다
    expect(w.findAll('[aria-label="코스 지도"]')).toHaveLength(1)
    const map = w.findComponent({ name: 'MapView' })
    expect(map.props('polyline')).toEqual([
      [37.592, 126.963],
      [37.596, 126.958],
    ])
    expect(map.props('markers').map((m) => m.variant)).toEqual(['start', 'default', 'default', 'end'])
    expect(map.props('markers')[1].label).toBe('1')

    const edit = w.findAll('a').find((a) => a.text() === '수정')
    expect(edit.attributes('href')).toBe('/courses/5/edit')
  })

  it('작성자가 아니면(editable false) 수정·삭제를 보이지 않는다', async () => {
    vi.mocked(getCourse).mockResolvedValue({ ...COURSE, editable: false, departureTime: null })
    const { w } = await mountView()
    expect(w.findAll('a').some((a) => a.text() === '수정')).toBe(false)
    expect(w.findAll('button').some((b) => b.text() === '삭제')).toBe(false)
    expect(w.find('.facts').text()).not.toContain('출발 시각')
  })

  it('404면 볼 수 없는 코스 안내와, 비로그인이면 로그인 링크를 보여 준다', async () => {
    vi.mocked(getCourse).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'))
    const { w } = await mountView({ loggedIn: false })
    expect(w.find('h1').text()).toBe('볼 수 없는 코스예요')
    const login = w.findAll('a').find((a) => a.text() === '로그인하기')
    expect(login.attributes('href')).toBe('/login?redirect=/courses/5')
  })

  it('코스 번호가 아닌 주소(400)도 볼 수 없는 코스로 안내한다', async () => {
    vi.mocked(getCourse).mockRejectedValue(new ApiError(400, 'INVALID_REQUEST', 'x'))
    const { w } = await mountView()
    expect(w.find('h1').text()).toBe('볼 수 없는 코스예요')
    expect(w.findAll('a').some((a) => a.text() === '내 코스 목록')).toBe(true)
  })

  it('로그인 상태의 404에는 로그인 링크 대신 내 코스 목록 링크를 보여 준다', async () => {
    vi.mocked(getCourse).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'))
    const { w } = await mountView()
    expect(w.findAll('a').some((a) => a.text() === '로그인하기')).toBe(false)
    expect(w.findAll('a').some((a) => a.text() === '내 코스 목록')).toBe(true)
  })

  it('삭제를 확인하면 지우고 목록으로 간다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    vi.mocked(deleteCourse).mockResolvedValue(null)
    const { w, router } = await mountView()

    await w.findAll('button').find((b) => b.text() === '삭제').trigger('click')
    await flushPromises()
    expect(w.find('dialog').element.open).toBe(true)
    expect(deleteCourse).not.toHaveBeenCalled()

    await w.findAll('dialog button').find((b) => b.text() === '지우기').trigger('click')
    await flushPromises()
    expect(deleteCourse).toHaveBeenCalledWith('5')
    expect(router.currentRoute.value.fullPath).toBe('/courses')
  })

  it('글에 연결된 코스(COURSE_IN_USE)면 지우지 않고 이유를 알린다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    vi.mocked(deleteCourse).mockRejectedValue(new ApiError(409, 'COURSE_IN_USE', 'x'))
    const { w, router } = await mountView()

    await w.findAll('button').find((b) => b.text() === '삭제').trigger('click')
    await flushPromises()
    await w.findAll('dialog button').find((b) => b.text() === '지우기').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/courses/5')
    expect(w.find('[role="alert"]').text()).toContain('글에 연결된 코스라 지울 수 없어요')
    expect(w.find('dialog').element.open).toBe(false)
  })
})
