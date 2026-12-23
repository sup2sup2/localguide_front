import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/courses', () => ({
  searchTmapPlaces: vi.fn(),
  getRoute: vi.fn(),
  optimizeCourse: vi.fn(),
  createCourse: vi.fn(),
  updateCourse: vi.fn(),
  getCourse: vi.fn(),
  findVideoPlaces: vi.fn(),
}))
vi.mock('@/api/users', () => ({ getMe: vi.fn(), getMyCourses: vi.fn() }))
vi.mock('@/api/tourSpots', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, getTourSpot: vi.fn() }
})
// 경로 계산을 기다리지 않고 바로 보내게 한다(디바운스 0).
vi.mock('@/components/courses/courseModel', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, ROUTE_DEBOUNCE_MS: 0 }
})

const { ApiError } = await import('@/api/http')
const { searchTmapPlaces, getRoute, optimizeCourse, createCourse, updateCourse, getCourse, findVideoPlaces } =
  await import('@/api/courses')
const { getTourSpot } = await import('@/api/tourSpots')
const { getMyCourses } = await import('@/api/users')
const { useAuthStore } = await import('@/stores/auth')
const { default: CourseEditorView } = await import('./CourseEditorView.vue')

const Blank = { template: '<div />' }
// 지도만 props를 받는 대역으로 바꾼다(Leaflet 없이). 좌표 변환(geo)은 실제 함수를 쓴다.
const MapStub = {
  name: 'MapView',
  props: ['markers', 'polyline', 'height', 'label', 'fitPadding'],
  template: '<div class="map-stub" role="region" :aria-label="label"></div>',
}
let wrapper = null

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const place = (id, name, lat = 37.5, lng = 126.9) => ({
  sourceType: 'TMAP',
  externalPlaceId: id,
  placeName: name,
  address: `${name} 주소`,
  lat,
  lng,
})

const DEP = place('d', '부암동 주민센터', 37.592, 126.963)
const ARR = place('r', '능금나무길 빵집', 37.596, 126.958)
const A = place('a', '백석동천 터', 37.594, 126.961)
const B = place('b', '백사실계곡', 37.595, 126.96)
const C = place('c', '석파정', 37.597, 126.962)

/** 경유지 n곳에 대한 경로 결과 */
function routeFor(n, step = 100) {
  return {
    totalDistanceM: step * (n + 1),
    totalDurationSec: 60 * (n + 1),
    legs: Array.from({ length: n + 1 }, (_, i) => ({ distanceM: step + i, durationSec: 60 })),
    routePolyline: [
      [126.963, 37.592],
      [126.958, 37.596],
    ],
  }
}

async function mountAt(path) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { userId: '9', nickname: '나', provider: 'KAKAO' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/courses', component: Blank },
      { path: '/me', component: Blank },
      { path: '/courses/new', component: CourseEditorView },
      { path: '/courses/:courseId', component: Blank },
      { path: '/courses/:courseId/edit', component: CourseEditorView, props: true },
    ],
  })
  await router.push(path)
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router], stubs: { MapView: MapStub } }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router }
}

const TARGET_LABEL = { departure: '출발지로', arrival: '도착지로', stop: '경유지에 추가' }

/** 검색 패널에서 장소를 골라 넣는다. */
async function pick(w, places, where) {
  const list = Array.isArray(places) ? places : [places]
  vi.mocked(searchTmapPlaces).mockResolvedValueOnce({
    content: list,
    page: 1,
    size: 20,
    totalElements: list.length,
    totalPages: 1,
  })
  await w.findAll('.chip').find((b) => b.text() === TARGET_LABEL[where]).trigger('click')
  await w.find('input[type="search"]').setValue(list[0].placeName)
  await w.find('form[role="search"]').trigger('submit')
  await flushPromises()
  for (const p of list) {
    await w.find(`button[aria-label="${p.placeName} ${TARGET_LABEL[where]}"]`).trigger('click')
  }
  await flushPromises()
}

/** 이름, 출발지, 도착지를 채워 저장할 수 있게 한다 */
async function readyToSave() {
  vi.mocked(getRoute).mockResolvedValue(routeFor(0))
  const mounted = await mountAt('/courses/new')
  await mounted.w.find('input[type="text"]').setValue('코스')
  await pick(mounted.w, DEP, 'departure')
  await pick(mounted.w, ARR, 'arrival')
  return mounted
}

const stopNames = (w) => w.findAll('ol.stops > li .stop__name').map((n) => n.text())
const button = (w, text) => w.findAll('button').find((b) => b.text() === text)
const statusText = (w) => w.findAll('[role="status"]').map((s) => s.text()).join(' | ')

beforeEach(() => {
  const mocks = [searchTmapPlaces, getRoute, optimizeCourse, createCourse, updateCourse, getCourse, getTourSpot, findVideoPlaces, getMyCourses]
  for (const fn of mocks) {
    vi.mocked(fn).mockReset()
  }
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.restoreAllMocks()
})

describe('CourseEditorView 만들기', () => {
  it('?spotId 관광지를 첫 경유지로 미리 넣는다', async () => {
    vi.mocked(getTourSpot).mockResolvedValue({
      spotId: 's1',
      contentId: '126508',
      title: '백사실계곡',
      addr1: '서울 종로구 부암동',
      mapx: 126.96,
      mapy: 37.595,
    })
    const { w } = await mountAt('/courses/new?spotId=s1')
    expect(getTourSpot).toHaveBeenCalledWith('s1')
    expect(stopNames(w)).toEqual(['출발지를 골라 주세요', '백사실계곡', '도착지를 골라 주세요'])
    expect(w.text()).toContain('백사실계곡을 첫 경유지로 넣었어요')
    // 휴대폰에서도 바로 보이게 다른 구역보다 위에 둔다
    const text = w.text()
    expect(text.indexOf('첫 경유지로 넣었어요')).toBeLessThan(text.indexOf('유튜브 영상으로'))
    // 출발지·도착지가 없으니 경로는 아직 묻지 않는다
    expect(getRoute).not.toHaveBeenCalled()
  })

  it('?spotId가 여러 개면 순서대로 넣고, 넣지 못한 곳은 이유를 알린다', async () => {
    const spot = (spotId, title, mapx) => ({ spotId, contentId: `c${spotId}`, title, addr1: null, mapx, mapy: 37.595 })
    vi.mocked(getTourSpot).mockImplementation(async (id) => {
      if (id === 's3') throw new ApiError(404, 'PLACE_NOT_FOUND', 'x')
      return { s1: spot('s1', '백사실계곡', 126.96), s2: spot('s2', '윤동주문학관', 126.965), s4: spot('s4', '어떤 곳', null) }[id]
    })
    const { w } = await mountAt('/courses/new?spotId=s1&spotId=s2&spotId=s2&spotId=s3&spotId=s4')
    expect(getTourSpot).toHaveBeenCalledTimes(4)
    expect(stopNames(w)).toEqual(['출발지를 골라 주세요', '백사실계곡', '윤동주문학관', '도착지를 골라 주세요'])
    expect(w.text()).toContain('고른 2곳을 경유지로 넣었어요')
    expect(w.text()).toContain('관광지를 경유지로 넣지 못했어요')
    expect(w.text()).toContain('어떤 곳은 위치 정보가 없어')
  })

  it('?spotId가 10곳을 넘으면 넣지 않은 수와 이유를 알린다', async () => {
    vi.mocked(getTourSpot).mockImplementation(async (id) => ({ spotId: id, contentId: id, title: `장소${id}`, addr1: '서울', mapx: 126.9, mapy: 37.5 }))
    const { w } = await mountAt(`/courses/new?${Array.from({ length: 12 }, (_, i) => `spotId=${i + 1}`).join('&')}`)
    expect(stopNames(w)).toHaveLength(12) // 출발지와 도착지 자리 포함
    expect(getTourSpot).toHaveBeenCalledTimes(10)
    expect(statusText(w)).toContain('고른 10곳을 경유지로 넣었어요.')
    expect(statusText(w)).toContain('경유지는 10곳까지라 뒤의 2곳은 넣지 않았어요.')
  })

  it('?spotId 관광지에 좌표가 없으면 넣지 않고 안내만 한다', async () => {
    vi.mocked(getTourSpot).mockResolvedValue({ spotId: 's1', contentId: '1', title: '어떤 곳', addr1: null, mapx: null, mapy: null })
    const { w } = await mountAt('/courses/new?spotId=s1')
    expect(stopNames(w)).toEqual(['출발지를 골라 주세요', '도착지를 골라 주세요'])
    expect(w.text()).toContain('위치 정보가 없어 경유지로 넣지 못했어요')
  })

  it('?spotId 관광지 좌표가 (0, 0)이면 실제 geo 검사로 걸러 넣지 않는다', async () => {
    vi.mocked(getTourSpot).mockResolvedValue({ spotId: 's1', contentId: '1', title: '빈 좌표', addr1: null, mapx: 0, mapy: 0 })
    const { w } = await mountAt('/courses/new?spotId=s1')
    expect(stopNames(w)).toEqual(['출발지를 골라 주세요', '도착지를 골라 주세요'])
    expect(w.text()).toContain('빈 좌표는 위치 정보가 없어 경유지로 넣지 못했어요')
  })

  it('외부 ID가 없는 장소는 경유지로 넣지 않고 이유를 알린다', async () => {
    const { w } = await mountAt('/courses/new')
    await pick(w, { ...A, externalPlaceId: '' }, 'stop')
    expect(stopNames(w)).toEqual(['출발지를 골라 주세요', '도착지를 골라 주세요'])
    const alert = w.findAll('[role="alert"]').map((a) => a.text()).join(' ')
    expect(alert).toContain('"백석동천 터"는 장소 식별 정보가 없거나 올바르지 않아 경유지로 넣을 수 없어요.')

    await pick(w, { ...A, externalPlaceId: 'x'.repeat(51) }, 'stop')
    expect(stopNames(w)).toHaveLength(2)

    await pick(w, A, 'stop')
    expect(stopNames(w)).toEqual(['출발지를 골라 주세요', '백석동천 터', '도착지를 골라 주세요'])
    expect(w.findAll('[role="alert"]')).toHaveLength(0)
  })

  it('누른 결과 줄에 넣었는지와 넣지 못한 이유를 보이고, 알림은 한 번만 읽힌다', async () => {
    const { w } = await mountAt('/courses/new')
    await pick(w, [A, { ...B, externalPlaceId: '' }], 'stop')
    const notes = () => w.findAll('.result').map((r) => r.find('.result__note').exists() && r.find('.result__note').text())
    expect(notes()[0]).toBe(false)
    expect(notes()[1]).toContain('경유지로 넣을 수 없어요')
    const press = (p) => w.find(`button[aria-label="${p.placeName} 경유지에 추가"]`).trigger('click')
    await press(A)
    expect(notes()).toEqual(['이미 경유지에 있어요.', false].map((t) => t && expect.stringContaining(t)))
    await w.find('button[aria-label="백석동천 터 빼기"]').trigger('click')
    expect(notes()).toEqual([false, false]) // 빼고 나면 맞지 않는 안내다
    await press(A)
    await flushPromises()
    expect(notes()).toEqual(['경유지로 넣었어요.', false])
    expect(w.findAll('[role="alert"]')).toHaveLength(0)
    expect(statusText(w).split('넣었어요')).toHaveLength(2)
    await pick(w, DEP, 'departure')
    expect(notes()).toEqual(['출발지로 정했어요.'])
  })

  it('출발지와 도착지를 고르면 RouteReq로 경로를 계산하고 지도에 [lat, lng]로 그린다', async () => {
    vi.mocked(getRoute).mockResolvedValue(routeFor(0, 900))
    const { w } = await mountAt('/courses/new')
    await pick(w, DEP, 'departure')
    expect(getRoute).not.toHaveBeenCalled()
    await pick(w, ARR, 'arrival')

    expect(getRoute).toHaveBeenCalledTimes(1)
    const [body, options] = vi.mocked(getRoute).mock.calls[0]
    expect(body).toEqual({
      departure: { name: '부암동 주민센터', lat: 37.592, lng: 126.963 },
      arrival: { name: '능금나무길 빵집', lat: 37.596, lng: 126.958 },
      departureTime: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00$/),
      travelMode: 'WALK',
      stops: [],
    })
    expect(options.signal).toBeInstanceOf(AbortSignal)
    expect(w.find('.summary__total').text()).toBe('총 900m, 도보 약 1분')
    const map = w.findComponent({ name: 'MapView' })
    expect(map.props('polyline')).toEqual([
      [37.592, 126.963],
      [37.596, 126.958],
    ])
    expect(map.props('markers').map((m) => m.variant)).toEqual(['start', 'end'])
  })

  it('늦게 온 경로 응답은 버리고 마지막 요청의 결과만 반영한다', async () => {
    const first = deferred()
    const second = deferred()
    vi.mocked(getRoute).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { w } = await mountAt('/courses/new')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    expect(statusText(w)).toContain('경로를 계산하고 있어요')
    await pick(w, A, 'stop')

    expect(getRoute).toHaveBeenCalledTimes(2)
    const firstSignal = vi.mocked(getRoute).mock.calls[0][1].signal
    expect(firstSignal.aborted).toBe(true)

    second.resolve(routeFor(1, 300))
    await flushPromises()
    first.resolve(routeFor(0, 999))
    await flushPromises()

    expect(w.find('.summary__total').text()).toBe('총 600m, 도보 약 2분')
    expect(w.findAll('ol.stops > li')[1].text()).toContain('직전 지점에서 300m, 1분')
  })

  it('순서 최적화는 stopOrder대로 경유지를 바꾸고 함께 온 경로를 쓴다', async () => {
    vi.mocked(getRoute).mockImplementation(async (body) => routeFor(body.stops.length))
    const { w } = await mountAt('/courses/new')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    await pick(w, [A, B, C], 'stop')
    const routeCalls = vi.mocked(getRoute).mock.calls.length

    vi.mocked(optimizeCourse).mockResolvedValue({ stopOrder: [2, 0, 1], route: routeFor(3, 500) })
    await button(w, '순서 최적화').trigger('click')
    await flushPromises()

    expect(optimizeCourse).toHaveBeenCalledTimes(1)
    expect(vi.mocked(optimizeCourse).mock.calls[0][0].stops).toEqual([
      { lat: A.lat, lng: A.lng },
      { lat: B.lat, lng: B.lng },
      { lat: C.lat, lng: C.lng },
    ])
    expect(stopNames(w)).toEqual(['부암동 주민센터', '석파정', '백석동천 터', '백사실계곡', '능금나무길 빵집'])
    expect(w.find('.summary__total').text()).toBe('총 2km, 도보 약 4분')
    // 함께 온 경로를 쓰므로 다시 묻지 않는다
    expect(getRoute).toHaveBeenCalledTimes(routeCalls)
    expect(statusText(w)).toContain('추천 순서로 경유지를 바꿨어요.')
  })

  it('이동 수단을 바꾸면 그 기준으로 다시 계산하고 안내도 바뀐다', async () => {
    vi.mocked(getRoute).mockImplementation(async (body) => routeFor(0, body.travelMode === 'WALK' ? 900 : 1500))
    const { w } = await mountAt('/courses/new')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    const group = w.find('[role="group"][aria-label="이동 수단"]')
    expect(group.findAll('button').map((b) => [b.text(), b.attributes('aria-pressed')])).toEqual([
      ['도보', 'true'],
      ['자동차', 'false'],
    ])
    expect(w.text()).toContain('직선거리로 가장 짧은 순서')
    expect(w.text()).not.toContain('서비스 전체 50번')

    await group.findAll('button')[1].trigger('click')
    await flushPromises()
    expect(getRoute).toHaveBeenCalledTimes(2)
    expect(vi.mocked(getRoute).mock.calls[1][0].travelMode).toBe('CAR')
    expect(w.find('.summary__total').text()).toBe('총 1.5km, 자동차 약 1분')
    expect(w.text()).toContain('서비스 전체 50번')
  })

  it('걸어서 갈 수 없는 곳이면 이동 수단을 바꿔 보라고 알린다', async () => {
    vi.mocked(getRoute).mockRejectedValue(new ApiError(404, 'WALK_ROUTE_NOT_FOUND', 'x'))
    const { w } = await mountAt('/courses/new')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    expect(w.text()).toContain('걸어서 갈 수 있는 길을 찾지 못했어요')
  })

  it('경유지가 2곳보다 적으면 순서 최적화를 쓸 수 없다', async () => {
    vi.mocked(getRoute).mockImplementation(async (body) => routeFor(body.stops.length))
    const { w } = await mountAt('/courses/new')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    await pick(w, A, 'stop')
    expect(button(w, '순서 최적화').element.disabled).toBe(true)
  })

  it('위로·아래로·빼기로 순서를 바꾸고, 알리고, 포커스가 옮긴 항목을 따라간다', async () => {
    vi.mocked(getRoute).mockImplementation(async (body) => routeFor(body.stops.length))
    const { w } = await mountAt('/courses/new')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    await pick(w, [A, B, C], 'stop')
    const before = vi.mocked(getRoute).mock.calls.length

    await w.find('button[aria-label="백사실계곡 위로"]').trigger('click')
    await flushPromises()
    expect(stopNames(w).slice(1, 4)).toEqual(['백사실계곡', '백석동천 터', '석파정'])
    expect(statusText(w)).toContain('백사실계곡을 1번째로 옮겼어요.')
    // 맨 위로 와서 "위로"가 꺼졌으므로 같은 항목의 "아래로"로 간다
    expect(document.activeElement.getAttribute('aria-label')).toBe('백사실계곡 아래로')
    // 순서가 바뀌면 경로를 다시 계산한다
    expect(getRoute).toHaveBeenCalledTimes(before + 1)
    expect(vi.mocked(getRoute).mock.calls.at(-1)[0].stops[0]).toEqual({ lat: B.lat, lng: B.lng })

    await w.find('button[aria-label="백석동천 터 아래로"]').trigger('click')
    await flushPromises()
    expect(stopNames(w).slice(1, 4)).toEqual(['백사실계곡', '석파정', '백석동천 터'])
    expect(statusText(w)).toContain('백석동천 터를 3번째로 옮겼어요.')
    expect(document.activeElement.getAttribute('aria-label')).toBe('백석동천 터 위로')

    await w.find('button[aria-label="석파정 빼기"]').trigger('click')
    await flushPromises()
    expect(stopNames(w).slice(1, -1)).toEqual(['백사실계곡', '백석동천 터'])
    expect(statusText(w)).toContain('석파정을 경유지에서 뺐어요.')
    expect(document.activeElement.getAttribute('aria-label')).toBe('백석동천 터 빼기')
  })

  it('경유지는 10곳까지만 넣을 수 있다', async () => {
    vi.mocked(getRoute).mockImplementation(async (body) => routeFor(body.stops.length))
    const { w } = await mountAt('/courses/new')
    const many = Array.from({ length: 11 }, (_, i) => place(`p${i}`, `장소${i}`, 37.5 + i / 1000, 126.9))
    vi.mocked(searchTmapPlaces).mockResolvedValueOnce({ content: many, page: 1, size: 20, totalElements: 11, totalPages: 1 })
    await w.findAll('.chip').find((b) => b.text() === '경유지에 추가').trigger('click')
    await w.find('input[type="search"]').setValue('장소')
    await w.find('form[role="search"]').trigger('submit')
    await flushPromises()
    for (let i = 0; i < 10; i += 1) {
      await w.find(`button[aria-label="장소${i} 경유지에 추가"]`).trigger('click')
    }
    await flushPromises()

    expect(w.findAll('ol.stops > li')).toHaveLength(12)
    const last = w.find('button[aria-label="장소10 경유지에 추가"]')
    expect(last.element.disabled).toBe(true)
    expect(w.text()).toContain('경유지는 10곳까지 넣을 수 있어요. 하나를 빼면 더 넣을 수 있어요.')
  })

  it('필수 값이 없으면 저장하지 않고 이유를 알린다', async () => {
    const { w } = await mountAt('/courses/new')
    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    expect(createCourse).not.toHaveBeenCalled()
    const alerts = w.findAll('[role="alert"]').map((a) => a.text())
    expect(alerts).toContain('코스 이름을 입력해 주세요.')
    expect(alerts).toContain('출발지를 골라 주세요.')
    expect(alerts).toContain('도착지를 골라 주세요.')
    const title = w.find('#' + w.find('label.field__label').attributes('for'))
    expect(title.attributes('aria-invalid')).toBe('true')
    expect(title.attributes('aria-describedby')).toContain(w.findAll('.field__error')[0].attributes('id'))
    expect(document.activeElement).toBe(title.element)
  })

  it('한글을 조합하는 중에도 보이는 글자 수를 센다', async () => {
    const { w } = await mountAt('/courses/new')
    const name = w.find('input[type="text"]')
    await name.trigger('compositionstart')
    name.element.value = '산책'
    await name.trigger('input')
    expect(w.text()).toContain('2/100자')
  })

  it('이모지로도 100자까지 쓸 수 있고, 글자 수와 제한이 맞는다', async () => {
    const { w } = await mountAt('/courses/new')
    const title = w.find('#' + w.find('label.field__label').attributes('for'))
    // maxlength는 이모지를 2로 세므로 100자(코드 포인트)를 막지 않아야 한다
    expect(Number(title.attributes('maxlength'))).toBeGreaterThanOrEqual('😀'.repeat(100).length)
    await title.setValue('😀'.repeat(100))
    expect(w.find('.field__hint').text()).toBe('100/100자')
    await button(w, '코스 저장').trigger('click')
    expect(title.attributes('aria-invalid')).toBeUndefined()
    await title.setValue('😀'.repeat(101))
    expect(w.text()).toContain('코스 이름은 100자까지 쓸 수 있어요.')
  })

  it('경로를 계산 중이거나 실패하면 저장을 막고, 다시 계산할 수 있다', async () => {
    const pending = deferred()
    vi.mocked(getRoute).mockReturnValueOnce(pending.promise)
    const { w } = await mountAt('/courses/new')
    await w.find('input[type="text"]').setValue('부암동 산책')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')

    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    expect(createCourse).not.toHaveBeenCalled()
    expect(w.findAll('[role="alert"]').map((a) => a.text()).join(' ')).toContain(
      '경로를 계산하고 있어요. 계산이 끝나면 저장할 수 있어요.',
    )

    pending.reject(new ApiError(503, 'TMAP_UNAVAILABLE', 'x'))
    await flushPromises()
    expect(w.text()).toContain('지도 서비스를 지금 쓸 수 없어요.')
    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    expect(createCourse).not.toHaveBeenCalled()
    expect(w.findAll('[role="alert"]').map((a) => a.text()).join(' ')).toContain('경로를 계산하지 못해 저장할 수 없어요.')

    vi.mocked(getRoute).mockResolvedValueOnce(routeFor(0))
    await button(w, '경로 다시 계산').trigger('click')
    await flushPromises()
    expect(getRoute).toHaveBeenCalledTimes(2)
    expect(w.find('.summary__total').exists()).toBe(true)
  })

  it('순서 추천을 기다리는 동안에는 저장하지 않는다', async () => {
    vi.mocked(getRoute).mockImplementation(async (body) => routeFor(body.stops.length))
    const pending = deferred()
    vi.mocked(optimizeCourse).mockReturnValue(pending.promise)
    const { w } = await mountAt('/courses/new')
    await w.find('input[type="text"]').setValue('코스')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    await pick(w, [A, B], 'stop')
    expect(w.find('.summary__total').exists()).toBe(true)

    await button(w, '순서 최적화').trigger('click')
    await flushPromises()
    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    expect(createCourse).not.toHaveBeenCalled()
    expect(w.findAll('[role="alert"]').map((a) => a.text()).join(' ')).toContain('순서 추천을 받는 중이에요.')

    pending.resolve({ stopOrder: [1, 0], route: routeFor(2) })
    await flushPromises()
    expect(w.findAll('[role="alert"]')).toHaveLength(0)
    expect(stopNames(w).slice(1, 3)).toEqual(['백사실계곡', '백석동천 터'])
  })

  it('경로 결과의 구간 수가 경유지와 맞지 않으면 저장을 막고 다시 계산 버튼을 보인다', async () => {
    // 경유지 1곳을 넣은 뒤의 응답이 구간 1개(경유지 0곳 모양)로 온다. 다시 계산하면 맞는 응답이 온다.
    vi.mocked(getRoute)
      .mockResolvedValueOnce(routeFor(0))
      .mockResolvedValueOnce(routeFor(0))
      .mockResolvedValueOnce(routeFor(1))
    const { w } = await mountAt('/courses/new')
    await w.find('input[type="text"]').setValue('코스')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    await pick(w, A, 'stop')
    expect(getRoute).toHaveBeenCalledTimes(2)
    // 경유지 1곳인데 구간 1개(routeFor(0))가 온 상태
    expect(w.find('.summary__total').exists()).toBe(false)
    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    expect(createCourse).not.toHaveBeenCalled()
    expect(w.findAll('[role="alert"]').map((a) => a.text()).join(' ')).toContain('경로를 다시 계산해 주세요.')

    await button(w, '경로 다시 계산').trigger('click')
    await flushPromises()
    expect(w.find('.summary__total').exists()).toBe(true)
    expect(button(w, '경로 다시 계산')).toBeUndefined()
  })

  it('저장하면 CourseReq(legs 매핑, [lng, lat] 경로)를 보내고 상세로 간다', async () => {
    const route = {
      totalDistanceM: 1600,
      totalDurationSec: 2100,
      legs: [
        { distanceM: 700, durationSec: 600 },
        { distanceM: 400, durationSec: 900 },
        { distanceM: 500, durationSec: 600 },
      ],
      routePolyline: [
        [126.963, 37.592],
        [126.961, 37.594],
        [126.958, 37.596],
      ],
    }
    vi.mocked(getRoute).mockImplementation(async (body) => (body.stops.length === 2 ? route : routeFor(body.stops.length)))
    vi.mocked(createCourse).mockResolvedValue({ courseId: '99' })
    const { w, router } = await mountAt('/courses/new')
    await w.find('input[type="text"]').setValue('  부암동 아침 산책 ')
    await w.find('input[type="datetime-local"]').setValue('2026-12-21T09:00')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    await pick(w, [A, B], 'stop')

    await button(w, '코스 저장').trigger('click')
    await flushPromises()

    expect(createCourse).toHaveBeenCalledTimes(1)
    expect(createCourse).toHaveBeenCalledWith({
      title: '부암동 아침 산책',
      departure: { name: '부암동 주민센터', lat: 37.592, lng: 126.963 },
      arrival: { name: '능금나무길 빵집', lat: 37.596, lng: 126.958 },
      departureTime: '2026-12-21T09:00:00',
      travelMode: 'WALK',
      stops: [
        { sourceType: 'TMAP', externalPlaceId: 'a', placeName: '백석동천 터', address: '백석동천 터 주소', lat: 37.594, lng: 126.961, legDistanceM: 700, legDurationSec: 600 },
        { sourceType: 'TMAP', externalPlaceId: 'b', placeName: '백사실계곡', address: '백사실계곡 주소', lat: 37.595, lng: 126.96, legDistanceM: 400, legDurationSec: 900 },
      ],
      totalDistanceM: 1600,
      totalDurationSec: 2100,
      routePolyline: route.routePolyline,
    })
    expect(router.currentRoute.value.fullPath).toBe('/courses/99')
  })

  it('서버 INVALID_REQUEST는 안내 문구로 보여 준다', async () => {
    vi.mocked(getRoute).mockResolvedValue(routeFor(0))
    vi.mocked(createCourse).mockRejectedValue(new ApiError(400, 'INVALID_REQUEST', 'x'))
    const { w, router } = await mountAt('/courses/new')
    await w.find('input[type="text"]').setValue('코스')
    await pick(w, DEP, 'departure')
    await pick(w, ARR, 'arrival')
    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('입력값을 확인해 주세요.')
    expect(router.currentRoute.value.fullPath).toBe('/courses/new')
  })

  it('저장하지 않은 변경이 있으면 떠나기 전에 확인한다', async () => {
    const { w, router } = await mountAt('/courses/new')
    await w.find('input[type="text"]').setValue('쓰다 만 코스')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)

    await router.push('/courses')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.fullPath).toBe('/courses/new')

    await router.push('/courses')
    expect(router.currentRoute.value.fullPath).toBe('/courses')
  })

  it.each(['resolve', 'reject'])('저장 요청을 보낸 뒤에 나가면 결과(%s)가 와도 끌고 가지 않는다', async (kind) => {
    const { w, router } = await readyToSave()
    const request = deferred()
    vi.mocked(createCourse).mockReturnValue(request.promise)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    expect(createCourse).toHaveBeenCalledTimes(1)
    await router.push('/courses')
    expect(confirm).toHaveBeenCalledWith('저장 요청을 이미 보냈어요. 나가도 저장될 수 있어요. 나갈까요?')
    request[kind](kind === 'resolve' ? { courseId: '99' } : new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/courses')
  })

  it('나가기로 한 뒤 다음 화면을 받는 동안 저장이 끝나도 옮기지 않고, 다시 눌러도 또 등록하지 않는다', async () => {
    const { w, router } = await readyToSave()
    const request = deferred()
    vi.mocked(createCourse).mockReturnValue(request.promise)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    const nextView = deferred()
    router.beforeResolve((to) => (to.path === '/courses' ? nextView.promise : true))
    const leaving = router.push('/courses')
    await flushPromises()
    request.resolve({ courseId: '99' })
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/courses/new')
    nextView.resolve(false) // 다음 화면을 받지 못해 이 화면에 남는다
    await leaving
    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    expect(createCourse).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.fullPath).toBe('/courses/99')
  })

  it('나가기를 취소하면 저장이 끝난 뒤 상세로 간다', async () => {
    const { w, router } = await readyToSave()
    const request = deferred()
    vi.mocked(createCourse).mockReturnValue(request.promise)
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await button(w, '코스 저장').trigger('click')
    await flushPromises()
    await router.push('/courses')
    request.resolve({ courseId: '99' })
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/courses/99')
  })

  it('바뀐 것이 없으면 묻지 않고 떠난다', async () => {
    const { router } = await mountAt('/courses/new')
    const confirm = vi.spyOn(window, 'confirm')
    await router.push('/courses')
    expect(confirm).not.toHaveBeenCalled()
    expect(router.currentRoute.value.fullPath).toBe('/courses')
  })
})

describe('CourseEditorView 유튜브 영상으로 만들기', () => {
  const LINK = 'https://youtu.be/Rs6KqKhL_7k'
  const seen = (name, found, seconds = 65) => ({ name, region: '강원 영월군', seconds, place: found })
  const panel = () => wrapper.find('section.video')
  const press = (text) => panel().findAll('button').find((b) => b.text().includes(text))
  const nameInput = () => wrapper.find('input[placeholder^="예: 부암동"]')

  async function findPlaces(places, title = '영월 여행') {
    findVideoPlaces.mockResolvedValue({ videoId: 'Rs6KqKhL_7k', title, places })
    await panel().find('input[type="url"]').setValue(LINK)
    await panel().find('form').trigger('submit')
    await flushPromises()
  }

  it('뽑은 장소로 버튼 한 번에 코스를 저장하고 상세로 간다', async () => {
    const { router } = await mountAt('/courses/new')
    await findPlaces([seen('A', A), seen('지도에 없는 곳', null), seen('B', B), seen('C', C), seen('도착', ARR)])
    expect(findVideoPlaces.mock.calls[0][0]).toBe(LINK)
    expect(panel().text()).toContain('장소 5곳을 찾았어요. 이 중 1곳은 지도에서 찾지 못했어요.')
    expect(panel().findAll('.place__role').map((r) => r.text())).toEqual(['출발지', '경유지 1', '경유지 2', '도착지'])

    // 잘못 뽑힌 곳을 뺀다
    await panel().findAll('input[type="checkbox"]')[3].setValue(false)
    getRoute.mockResolvedValue(routeFor(1))
    createCourse.mockResolvedValue({ courseId: '77' })
    await press('3곳으로 코스 등록').trigger('click')
    await flushPromises()

    expect(getRoute).toHaveBeenCalledTimes(1)
    const body = createCourse.mock.calls[0][0]
    expect(body.title).toBe('영월 여행')
    // 영상에 나온 곳은 서로 멀 때가 많아 자동차로 계산한다
    expect(body.travelMode).toBe('CAR')
    expect(getRoute.mock.calls[0][0].travelMode).toBe('CAR')
    expect([body.departure.name, body.stops.map((s) => s.placeName), body.arrival.name]).toEqual([
      A.placeName,
      [B.placeName],
      ARR.placeName,
    ])
    expect(router.currentRoute.value.path).toBe('/courses/77')
  })

  it('이동 수단을 직접 골랐으면 영상으로 등록해도 그대로 쓴다', async () => {
    await mountAt('/courses/new')
    const modes = wrapper.findAll('[role="group"][aria-label="이동 수단"] button')
    await modes[1].trigger('click')
    await modes[0].trigger('click')
    await findPlaces([seen('A', A), seen('B', B)])
    getRoute.mockResolvedValue(routeFor(0))
    createCourse.mockResolvedValue({ courseId: '80' })
    await press('2곳으로 코스 등록').trigger('click')
    await flushPromises()
    expect(createCourse.mock.calls[0][0].travelMode).toBe('WALK')
  })

  it('경로를 기다리는 동안 나가기로 하면 다음 화면을 받는 사이 경로가 와도 저장하지 않는다', async () => {
    const { router } = await mountAt('/courses/new')
    await findPlaces([seen('A', A), seen('B', B)])
    const found = deferred()
    vi.mocked(getRoute).mockReturnValue(found.promise)
    await press('등록').trigger('click')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const nextView = deferred()
    router.beforeResolve(() => nextView.promise)
    const leaving = router.push('/courses')
    await flushPromises()
    found.resolve(routeFor(0))
    await flushPromises()
    expect(createCourse).not.toHaveBeenCalled()
    nextView.resolve(true)
    await leaving
  })

  it('경로를 계산하지 못하면 저장하지 않고 이유를 알리며, 채운 장소는 남긴다', async () => {
    await mountAt('/courses/new')
    await findPlaces([seen('A', A), seen('B', B)])
    getRoute.mockRejectedValue(new ApiError(404, 'ROUTE_NOT_FOUND', 'x'))
    await press('2곳으로 코스 등록').trigger('click')
    await flushPromises()
    expect(createCourse).not.toHaveBeenCalled()
    expect(panel().find('[role="alert"]').text()).toContain('경로를 찾을 수 없어요')
    expect(nameInput().element.value).toBe('영월 여행')

    // 다시 누르면 다시 계산한다
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    getRoute.mockResolvedValue(routeFor(0))
    createCourse.mockResolvedValue({ courseId: '78' })
    await press('2곳으로 코스 등록').trigger('click')
    await flushPromises()
    expect(createCourse).toHaveBeenCalledTimes(1)
  })

  it('이미 고른 장소가 있으면 바꾸기 전에 묻고, 직접 쓴 이름은 그대로 둔다', async () => {
    await mountAt('/courses/new')
    await nameInput().setValue('내가 쓴 이름')
    await findPlaces([seen('A', A), seen('B', B)])
    await press('경유지에만 넣기').trigger('click')
    await flushPromises()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await press('2곳으로 코스 등록').trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(createCourse).not.toHaveBeenCalled()

    confirm.mockReturnValue(true)
    getRoute.mockResolvedValue(routeFor(0))
    createCourse.mockResolvedValue({ courseId: '79' })
    await press('2곳으로 코스 등록').trigger('click')
    await flushPromises()
    expect(createCourse.mock.calls[0][0].title).toBe('내가 쓴 이름')
  })

  it('한 곳만 남으면 등록할 수 없고, 지도에 없는 곳은 장소 찾기로 넘긴다', async () => {
    await mountAt('/courses/new')
    await findPlaces([seen('A', A), seen('꽃차죽', null)])
    expect(press('코스 등록').element.disabled).toBe(true)
    expect(panel().text()).toContain('2곳 이상 골라 주세요')
    searchTmapPlaces.mockResolvedValue({ content: [], page: 1, totalPages: 0, totalElements: 0 })
    await press('직접 찾기').trigger('click')
    await flushPromises()
    expect(searchTmapPlaces.mock.calls[0][0]).toEqual({ keyword: '꽃차죽', page: 1 })
  })

  it('유튜브 링크가 아니면 보내지 않고, 볼 수 없는 영상과 빈 결과를 알린다', async () => {
    await mountAt('/courses/new')
    await panel().find('input[type="url"]').setValue('https://example.com')
    await panel().find('form').trigger('submit')
    expect(findVideoPlaces).not.toHaveBeenCalled()
    expect(panel().find('[role="alert"]').text()).toContain('유튜브 영상 링크를 넣어 주세요')

    await findPlaces([])
    expect(panel().text()).toContain('국내 장소를 찾지 못했어요')
    findVideoPlaces.mockRejectedValue(new ApiError(404, 'VIDEO_NOT_AVAILABLE', 'x'))
    await panel().find('form').trigger('submit')
    await flushPromises()
    expect(panel().find('[role="alert"]').text()).toContain('볼 수 없는 영상이에요')
  })
})

describe('CourseEditorView 고치기', () => {
  const COURSE = {
    courseId: '5',
    title: '부암동 아침 산책',
    editable: true,
    departure: { name: '부암동 주민센터', lat: 37.592, lng: 126.963 },
    arrival: { name: '능금나무길 빵집', lat: 37.596, lng: 126.958 },
    departureTime: '2026-12-21T09:00:00',
    travelMode: 'CAR',
    totalDistanceM: 1600,
    totalDurationSec: 2100,
    routePolyline: [
      [126.963, 37.592],
      [126.958, 37.596],
    ],
    stops: [
      { stopOrder: 2, sourceType: 'TMAP', externalPlaceId: 'b', placeName: '백사실계곡', address: null, lat: 37.595, lng: 126.96, legDistanceM: 400, legDurationSec: 900 },
      { stopOrder: 1, sourceType: 'TOUR_API', externalPlaceId: '126', placeName: '백석동천 터', address: '서울 종로구', lat: 37.594, lng: 126.961, legDistanceM: 700, legDurationSec: 600 },
    ],
  }

  it('불러온 코스로 채우고 저장된 경로를 그대로 쓴다(경로를 다시 묻지 않음)', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    const { w } = await mountAt('/courses/5/edit')
    expect(getCourse).toHaveBeenCalledWith('5')
    expect(w.find('input[type="text"]').element.value).toBe('부암동 아침 산책')
    expect(w.find('input[type="datetime-local"]').element.value).toBe('2026-12-21T09:00')
    expect(stopNames(w)).toEqual(['부암동 주민센터', '백석동천 터', '백사실계곡', '능금나무길 빵집'])
    expect(w.find('.summary__total').text()).toBe('총 1.6km, 자동차 약 35분')
    expect(w.findAll('ol.stops > li')[3].text()).toContain('직전 지점에서 500m, 10분')
    expect(getRoute).not.toHaveBeenCalled()
  })

  it('입력을 바꾸면 다시 계산하고, 저장하면 PUT 후 상세로 간다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    vi.mocked(getRoute).mockResolvedValue(routeFor(2, 200))
    vi.mocked(updateCourse).mockResolvedValue(COURSE)
    const { w, router } = await mountAt('/courses/5/edit')

    await w.find('button[aria-label="백사실계곡 위로"]').trigger('click')
    await flushPromises()
    expect(getRoute).toHaveBeenCalledTimes(1)

    await button(w, '고친 내용 저장').trigger('click')
    await flushPromises()
    expect(updateCourse).toHaveBeenCalledTimes(1)
    const [id, body] = vi.mocked(updateCourse).mock.calls[0]
    expect(id).toBe('5')
    expect(body.stops.map((s) => s.placeName)).toEqual(['백사실계곡', '백석동천 터'])
    expect(body.stops.map((s) => s.legDistanceM)).toEqual([200, 201])
    expect(body.stops[1].sourceType).toBe('TOUR_API')
    expect(body.travelMode).toBe('CAR')
    expect(router.currentRoute.value.fullPath).toBe('/courses/5')
  })

  it('바꿨다가 되돌리면 저장된 경로를 다시 쓰고, 출발 시각이 다르면 다시 계산한다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    vi.mocked(getRoute).mockResolvedValue(routeFor(2, 200))
    const { w } = await mountAt('/courses/5/edit')
    const total = () => w.find('.summary__total').text()
    await w.find('button[aria-label="백사실계곡 위로"]').trigger('click')
    await flushPromises()
    expect(total()).not.toContain('1.6km')
    await w.find('button[aria-label="백사실계곡 아래로"]').trigger('click')
    await flushPromises()
    expect(total()).toBe('총 1.6km, 자동차 약 35분')
    expect(getRoute).toHaveBeenCalledTimes(1)

    const time = w.find('input[type="datetime-local"]')
    await time.setValue('2026-12-21T18:00')
    await flushPromises()
    expect(getRoute).toHaveBeenCalledTimes(2)
    expect(total()).not.toContain('1.6km')
    await time.setValue('2026-12-21T09:00')
    await flushPromises()
    expect(getRoute).toHaveBeenCalledTimes(2)
    expect(total()).toContain('1.6km')
  })

  it('출발 시각의 연도를 치는 동안에는 경로를 묻지 않는다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    vi.mocked(getRoute).mockResolvedValue(routeFor(2))
    const { w } = await mountAt('/courses/5/edit')
    for (const year of ['0002', '0020', '0202']) {
      await w.find('input[type="datetime-local"]').setValue(`${year}-12-21T09:00`)
      await flushPromises()
    }
    expect(getRoute).not.toHaveBeenCalled()
    await w.find('input[type="datetime-local"]').setValue('2027-12-21T09:00')
    await flushPromises()
    expect(vi.mocked(getRoute).mock.calls.map(([body]) => body.departureTime)).toEqual(['2027-12-21T09:00:00'])
  })

  it('출발 시각만 비우면 출발 시각을 넣으라고 안내한다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    const { w } = await mountAt('/courses/5/edit')
    await w.find('input[type="datetime-local"]').setValue('')
    expect(w.find('.summary__status').text()).toBe('출발 시각을 입력하면 경로를 계산해요.')
    expect(w.find('.save__hint').text()).toBe('출발 시각을 입력하면 경로를 계산한 뒤 저장할 수 있어요.')
  })

  it('코스 번호가 아닌 주소(400)면 고칠 수 없는 코스로 안내한다', async () => {
    vi.mocked(getCourse).mockRejectedValue(new ApiError(400, 'INVALID_REQUEST', 'x'))
    const { w } = await mountAt('/courses/abc/edit')
    expect(w.text()).toContain('고칠 수 없는 코스예요')
    expect(w.findAll('a').find((a) => a.text() === '내 코스 목록').attributes('href')).toBe('/me#courses')
  })

  it('저장했는데 옮기지 못했으면 다시 눌러도 또 저장하지 않고, 그 뒤 고친 것이 있으면 저장한다', async () => {
    vi.mocked(getCourse).mockResolvedValue(COURSE)
    vi.mocked(updateCourse).mockResolvedValue(COURSE)
    const { w, router } = await mountAt('/courses/5/edit')
    let blocked = true
    router.beforeEach(() => !blocked)
    const save = async () => {
      await button(w, '고친 내용 저장').trigger('click')
      await flushPromises()
    }
    await w.find('input[type="text"]').setValue('새 이름')
    await save()
    await save()
    expect(updateCourse).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/courses/5/edit')
    await w.find('input[type="text"]').setValue('더 고친 이름')
    await save()
    expect(updateCourse).toHaveBeenCalledTimes(2)
    blocked = false
    await save()
    expect(updateCourse).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe('/courses/5')
  })

  it('editable이 false면 상세로 돌려보낸다', async () => {
    vi.mocked(getCourse).mockResolvedValue({ ...COURSE, editable: false })
    const { router } = await mountAt('/courses/5/edit')
    expect(router.currentRoute.value.fullPath).toBe('/courses/5')
  })

  it('볼 수 없는 코스(404)면 안내한다', async () => {
    vi.mocked(getCourse).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'))
    const { w } = await mountAt('/courses/5/edit')
    expect(w.text()).toContain('고칠 수 없는 코스예요')
  })
})

describe('불러오는 중에 나가기', () => {
  it('나간 뒤에 코스가 와도 경로를 묻지 않는다', async () => {
    const { router, respond } = await opening()
    await router.push('/courses')
    vi.mocked(getRoute).mockClear()
    respond({ courseId: '5', title: '내 코스', editable: true, travelMode: 'WALK', departure: DEP, arrival: ARR, stops: [] })
    await flushPromises()
    await new Promise((r) => setTimeout(r, 5))
    expect(getRoute).not.toHaveBeenCalled()
  })

  async function opening() {
    let respond
    vi.mocked(getCourse).mockReturnValue(new Promise((r) => (respond = r)))
    const mounted = await mountAt('/courses/5/edit')
    return { ...mounted, respond }
  }

  it('남의 것이어도 늦은 응답이 상세로 데려가지 않는다', async () => {
    const { router, respond } = await opening()
    await router.push('/courses')
    respond({ courseId: '5', title: '남의 코스', editable: false })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/courses')
  })

  it('다음 화면을 받는 동안에도 옮기지 않고, 받지 못해 남으면 고칠 수 없다고 안내한다', async () => {
    const { w, router, respond } = await opening()
    let finish
    router.beforeResolve((to) => (to.path === '/courses' ? new Promise((r) => (finish = r)) : true))
    const leaving = router.push('/courses')
    await flushPromises()
    respond({ courseId: '5', title: '남의 코스', editable: false })
    await flushPromises()
    finish(false)
    await leaving
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/courses/5/edit')
    expect(w.text()).toContain('고칠 수 없는 코스예요')
  })
})

it('응답이 끊긴 등록: 다시 누르면 내 코스에서 찾아 묻고, 맞으면 새로 만들지 않는다', async () => {
  const { w, router } = await readyToSave()
  let saved
  vi.mocked(createCourse).mockImplementationOnce(async (body) => {
    saved = { ...body, courseId: '50', createdAt: '2026-12-23T10:30:00' }
    throw new ApiError(0, 'NETWORK_ERROR', 'x')
  })
  await button(w, '코스 저장').trigger('click')
  await flushPromises()
  expect(w.find('.save__error').text()).toContain('저장됐는지 알 수 없어요')
  vi.mocked(getMyCourses).mockResolvedValue([{ courseId: '50', title: '코스', stopCount: 0 }, { courseId: '7', title: '코스', stopCount: 3 }])
  vi.mocked(getCourse).mockResolvedValue(saved)
  await button(w, '코스 저장').trigger('click')
  await flushPromises()
  expect(getCourse).toHaveBeenCalledTimes(1)
  await button(w, '네, 이 코스예요').trigger('click')
  await flushPromises()
  expect(createCourse).toHaveBeenCalledTimes(1)
  expect(updateCourse).not.toHaveBeenCalled()
  expect(router.currentRoute.value.path).toBe('/courses/50')
})
