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
      { path: '/me', component: Blank },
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

  it('삭제를 확인하면 지우고 마이페이지의 코스 구역으로 간다', async () => {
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
    expect(router.currentRoute.value.fullPath).toBe('/me#courses')
  })

  it('삭제의 403은 지우지 못한 것으로 알린다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    vi.mocked(deleteCourse).mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'x'))
    const { w, router } = await mountView()
    await w.findAll('button').find((b) => b.text() === '삭제').trigger('click')
    await w.findAll('dialog button').find((b) => b.text() === '지우기').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/courses/5')
    expect(w.find('.detail__error').text()).toContain('권한이 없어요')
  })

  it('이미 지워진 코스(404)면 지운 것으로 보고 마이페이지의 코스 구역으로 간다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    vi.mocked(deleteCourse).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'))
    const { w, router } = await mountView()
    await w.findAll('button').find((b) => b.text() === '삭제').trigger('click')
    await w.findAll('dialog button').find((b) => b.text() === '지우기').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/me#courses')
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

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const button = (w, text) => w.findAll('button').find((b) => b.text() === text)

describe('로그인 상태가 바뀐 뒤', () => {
  it('첫 진입에서는 한 번만 읽고, 읽기 전에도 불러오는 중으로 보인다', async () => {
    const course = deferred()
    vi.mocked(getCourse).mockReturnValue(course.promise)
    const { w } = await mountView()
    expect(w.find('[aria-busy="true"]').exists()).toBe(true)
    course.resolve(COURSE)
    await flushPromises()
    expect(getCourse).toHaveBeenCalledTimes(1)
  })

  it('비공개 코스는 로그아웃하면 바로 사라지고 볼 수 없는 코스로 안내한다', async () => {
    vi.mocked(getCourse).mockResolvedValueOnce(COURSE)
    const { w } = await mountView()
    await button(w, '삭제').trigger('click')
    const again = deferred()
    vi.mocked(getCourse).mockReturnValue(again.promise)
    await useAuthStore().logout()
    await flushPromises()
    expect(w.text()).not.toContain('부암동 아침 산책')
    expect(button(w, '삭제')).toBeUndefined()
    again.reject(new ApiError(404, 'NOT_FOUND', 'x'))
    await flushPromises()
    expect(getCourse).toHaveBeenCalledTimes(2)
    expect(w.find('h1').text()).toBe('볼 수 없는 코스예요')
    expect(w.findAll('a').find((a) => a.text() === '로그인하기').attributes('href')).toBe('/login?redirect=/courses/5')
  })

  it('공개 글에 연결된 코스는 로그아웃해도 보이고 수정·삭제만 사라진다. 열려 있던 확인 창은 닫는다', async () => {
    vi.mocked(getCourse).mockResolvedValueOnce(COURSE).mockResolvedValue({ ...COURSE, editable: false })
    const { w } = await mountView()
    await button(w, '삭제').trigger('click')
    await useAuthStore().logout()
    await flushPromises()
    expect(w.find('h1').text()).toBe('부암동 아침 산책')
    expect(button(w, '삭제')).toBeUndefined()
    expect(w.find('dialog').element.open).toBe(false)
  })

  it.each([
    ['UNAUTHORIZED', '로그인'],
    ['ACCOUNT_CHANGED', '다른 계정'],
  ])('지우다가 %s가 나면 다시 읽은 코스와 함께 이유를 보인다', async (code, text) => {
    vi.mocked(getCourse).mockResolvedValueOnce(COURSE).mockResolvedValue({ ...COURSE, editable: false })
    vi.mocked(deleteCourse).mockImplementation(async () => {
      setAccessToken(null)
      throw new ApiError(401, code, 'x')
    })
    const { w } = await mountView()
    await button(w, '삭제').trigger('click')
    await button(w, '지우기').trigger('click')
    await flushPromises()
    expect(w.find('h1').text()).toBe('부암동 아침 산책')
    expect(w.find('.detail__error').text()).toContain(text)
  })
})

describe('비공개 코스가 사라졌을 때', () => {
  const signOutOf = (error) => {
    vi.mocked(getCourse).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'))
    setAccessToken(null, error)
  }

  it('탭 제목에 코스 이름을 남기지 않는다', async () => {
    vi.mocked(getCourse).mockResolvedValueOnce(COURSE)
    await mountView()
    expect(document.title).toContain(COURSE.title)
    const reload = deferred()
    vi.mocked(getCourse).mockReturnValue(reload.promise)
    setAccessToken(null)
    await flushPromises()
    expect(document.title).toBe('코스 보기 | Masil')
    reload.reject(new ApiError(404, 'NOT_FOUND', 'x'))
    await flushPromises()
    expect(document.title).toBe('볼 수 없는 코스예요 | Masil')
  })

  it('계정이 바뀐 것이 이유면 알리고, 다시 로그인하면 사라진다', async () => {
    vi.mocked(getCourse).mockResolvedValueOnce(COURSE)
    const { w } = await mountView()
    signOutOf(new ApiError(401, 'ACCOUNT_CHANGED', 'x'))
    await flushPromises()
    expect(w.find('h1').text()).toBe('볼 수 없는 코스예요')
    expect(w.find('[role="alert"]').text()).toContain('다른 계정')
    expect(w.find('[role="alert"]').text()).not.toContain('보내지 않았어요') // 보낸 요청이 없다
    useAuthStore().user = { userId: '9', nickname: '', provider: '' }
    await flushPromises()
    expect(w.find('h1').text()).toBe('볼 수 없는 코스예요')
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })

  it('지우다 계정이 바뀐 것을 알았으면 그 이유를 한 번만 보이고, 로그아웃한 뒤 온 다른 오류는 보이지 않는다', async () => {
    const answer = deferred()
    for (const known of [true, false]) {
      vi.mocked(getCourse).mockReset().mockResolvedValueOnce(COURSE)
      vi.mocked(deleteCourse).mockImplementation(async () => {
        const e = new ApiError(401, 'ACCOUNT_CHANGED', 'x')
        if (!known) return answer.promise
        signOutOf(e)
        throw e
      })
      const { w } = await mountView()
      await button(w, '삭제').trigger('click')
      await button(w, '지우기').trigger('click')
      if (!known) {
        signOutOf()
        answer.reject(new ApiError(500, 'INTERNAL_ERROR', 'x'))
      }
      await flushPromises()
      expect(w.find('h1').text()).toBe('볼 수 없는 코스예요')
      expect(w.findAll('[role="alert"]')).toHaveLength(known ? 1 : 0)
      w.unmount()
      wrapper = null
    }
  })
})

describe('응답을 기다리는 중에 나가기', () => {
  it('코스를 읽는 중에 나가면 옮겨 간 화면의 탭 제목을 바꾸지 않는다', async () => {
    const course = deferred()
    vi.mocked(getCourse).mockReturnValue(course.promise)
    const { router } = await mountView()
    await router.push('/courses')
    await flushPromises()
    document.title = '내 코스 | Masil'
    course.resolve(COURSE)
    await flushPromises()
    expect(document.title).toBe('내 코스 | Masil')
  })

  async function deletingCourse() {
    const request = deferred()
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    vi.mocked(deleteCourse).mockReturnValue(request.promise)
    const mounted = await mountView()
    await button(mounted.w, '삭제').trigger('click')
    await button(mounted.w, '지우기').trigger('click')
    await flushPromises()
    return { ...mounted, request }
  }

  it('지우는 중에 나가면 늦은 응답이 목록으로 데려가지 않는다', async () => {
    const { router, request } = await deletingCourse()
    await router.push('/login')
    request.resolve(null)
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('다음 화면을 받는 동안 지워졌는데 받지 못해 남으면, 지운 코스를 계속 보이지 않는다', async () => {
    const { w, router, request } = await deletingCourse()
    let finish
    router.beforeResolve((to) => (to.path === '/login' ? new Promise((r) => (finish = r)) : true))
    const leaving = router.push('/login')
    await flushPromises()
    request.resolve(null)
    await flushPromises()
    finish(false)
    await leaving
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/courses/5')
    expect(w.find('h1').text()).toBe('볼 수 없는 코스예요')
    expect(getCourse).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['다시 읽은 뒤', false],
    ['다시 읽는 중', true],
  ])('로그아웃되고 %s 지워지면 옮기지 않고, 지운 코스를 보이지 않는다', async (_name, reading) => {
    const { w, router, request } = await deletingCourse()
    const reload = deferred()
    if (reading) vi.mocked(getCourse).mockReturnValueOnce(reload.promise)
    setAccessToken(null)
    await flushPromises()
    request.resolve(null)
    await flushPromises()
    expect(w.find('h1').text()).toBe('볼 수 없는 코스예요')
    reload.resolve(COURSE) // 지우기 전에 읽은 코스가 늦게 온다
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/courses/5')
    expect(w.find('h1').text()).toBe('볼 수 없는 코스예요')
    expect(w.text()).not.toContain(COURSE.title)
  })

  it('지우는 중에 다른 코스로 옮기면 그 코스에 머물고 앞 코스의 오류도 보이지 않는다', async () => {
    const { w, router, request } = await deletingCourse()
    vi.mocked(getCourse).mockResolvedValue({ ...COURSE, courseId: '6', title: '다른 코스' })
    await router.push('/courses/6')
    await flushPromises()
    expect(w.find('dialog').element.open).toBe(false)
    request.reject(new ApiError(409, 'COURSE_IN_USE', 'x'))
    await flushPromises()
    expect(w.find('h1').text()).toBe('다른 코스')
    expect(w.find('.detail__error').exists()).toBe(false)
  })
})

it.each([
  [true, '내 코스 목록', '/me#courses'],
  [false, '마실 코스 보기', '/courses'],
])('처음부터 읽지 못하면 다시 시도와 함께 나갈 곳을 보인다(로그인 %s)', async (loggedIn, text, href) => {
  vi.mocked(getCourse).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
  const { w } = await mountView({ loggedIn })
  expect(w.findAll('button').some((b) => b.text() === '다시 시도')).toBe(true)
  expect(w.findAll('a').find((a) => a.text() === text).attributes('href')).toBe(href)
})
