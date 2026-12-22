import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/tourSpots', () => ({ getTourSpot: vi.fn(), getTourSpotGuide: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getTourSpot, getTourSpotGuide } = await import('@/api/tourSpots')
const { useAuthStore } = await import('@/stores/auth')
const { default: PlaceDetailView } = await import('./PlaceDetailView.vue')

const Blank = { template: '<div />' }
const MapStub = {
  name: 'MapView',
  props: ['markers', 'height', 'label', 'polyline', 'fitPadding'],
  template: '<div class="map-stub" role="region" :aria-label="label"></div>',
}
let wrapper = null
let pinia = null

const SPOT = {
  spotId: '7',
  contentId: '126508',
  contentTypeId: 12,
  regionCode: '11110',
  regionName: '서울특별시 종로구',
  title: '경복궁',
  addr1: '서울특별시 종로구 사직로 161',
  addr2: '(세종로)',
  mapx: 126.9769,
  mapy: 37.5796,
  firstImage: 'https://tong.visitkorea.or.kr/a.jpg',
  photos: ['https://tong.visitkorea.or.kr/a.jpg'],
  overview: '<p>경복궁은 <strong>조선</strong>의 법궁이다.</p><p>둘째 문단<br>셋째 문단</p><script>alert(1)</script>',
  overviewUnavailable: false,
  tel: '02-3700-3900',
  homepage: '<a href="https://www.royalpalace.go.kr" target="_blank">www.royalpalace.go.kr</a>',
  usage: { startDate: null, endDate: null, items: [{ label: '쉬는 날', value: '화요일' }] },
  nearbySights: [
    { spotId: '8', contentTypeId: 12, title: '광화문', addr1: null, firstImage: 'https://t.kr/8.jpg', distance: 300 },
  ],
  nearbyFoods: [],
}

const GUIDE = {
  headline: '조선의 법궁을 걸어요',
  highlights: [{ title: '근정전', description: '넓은 마당을 둘러봐요' }],
  recommendedFor: ['궁궐 산책을 좋아하는 분'],
  taste: {
    level: 'GOOD',
    placeCount: 6,
    saved: false,
    feature: '역사',
    shared: { name: '역사', count: 4 },
    usual: { name: '역사', count: 4 },
    region: null,
  },
}
const mainTitles = (w) => w.findAll('.place__main h2').map((h) => h.text())
const summarizeButton = (w) => w.findAll('button').find((b) => b.text() === 'AI로 한눈에 보기')
const login = () => {
  useAuthStore().user = { userId: '1', nickname: '산책손님' }
}

async function mountAt(url) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/explore', component: Blank },
      { path: '/courses/new', component: Blank },
      { path: '/places/:spotId', component: PlaceDetailView, props: true },
    ],
  })
  await router.push(url)
  await router.isReady()
  wrapper = mount(
    { template: '<RouterView />' },
    { global: { plugins: [pinia, router], stubs: { MapView: MapStub } }, attachTo: document.body },
  )
  await flushPromises()
  return { w: wrapper, router }
}

beforeEach(() => {
  localStorage.clear()
  // 따로 적지 않으면 비회원으로 본다
  pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().ready = true
  vi.mocked(getTourSpot).mockReset().mockResolvedValue({ ...SPOT })
  vi.mocked(getTourSpotGuide).mockReset()
  document.title = 'Masil'
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('PlaceDetailView', () => {
  it('장소 정보를 보여 주고 탭 제목을 장소 이름으로 맞춘다', async () => {
    const { w } = await mountAt('/places/7')
    expect(getTourSpot).toHaveBeenCalledWith('7')
    expect(w.find('h1').text()).toBe('경복궁')
    expect(w.find('.place__meta').text()).toBe('관광지, 서울특별시 종로구')
    expect(document.title).toBe('경복궁 | Masil')

    const img = w.find('.photo__img')
    expect(img.attributes('src')).toBe(SPOT.firstImage)
    expect(img.attributes('referrerpolicy')).toBe('no-referrer')

    const course = w.findAll('a').find((a) => a.text() === '이 장소로 코스 만들기')
    expect(course.attributes('href')).toBe('/courses/new?spotId=7')
  })

  it('소개는 HTML을 지우고 줄마다 문단으로 나눈다(v-html 없음)', async () => {
    const { w } = await mountAt('/places/7')
    const paras = w.findAll('.intro__text p').map((p) => p.text())
    expect(paras).toEqual(['경복궁은 조선의 법궁이다.', '둘째 문단', '셋째 문단'])
    expect(w.find('.intro__text').html()).not.toContain('<strong>')
    expect(w.html()).not.toContain('alert(1)')
  })

  it('소개를 불러오지 못했으면 안내한다', async () => {
    vi.mocked(getTourSpot).mockResolvedValue({ ...SPOT, overview: null, overviewUnavailable: true })
    const { w } = await mountAt('/places/7')
    expect(w.text()).toContain('소개를 불러오지 못했어요')
  })

  it('비회원: 소개 원문과 이용 정보를 보이고, 요약은 로그인해야 쓸 수 있다고 알린다', async () => {
    const { w } = await mountAt('/places/7')
    expect(mainTitles(w)).toEqual(['소개', '이용 정보'])
    expect(w.findAll('.usage__row dt').map((dt) => dt.text())).toEqual(['주소', '쉬는 날', '전화', '홈페이지'])
    expect(summarizeButton(w)).toBeUndefined()
    expect(w.find('.intro__login-note').text()).toBe('로그인하면 AI가 정리한 소개를 한눈에 볼 수 있어요.')
    expect(getTourSpotGuide).not.toHaveBeenCalled()
  })

  it('회원: 요약을 누르기 전에는 사진과 원문, 이용 정보를 보이고 AI를 부르지 않는다', async () => {
    login()
    vi.mocked(getTourSpot).mockResolvedValue({ ...SPOT, photos: [...SPOT.photos, 'https://t.kr/b.jpg'] })
    const { w } = await mountAt('/places/7')
    expect(summarizeButton(w)).toBeDefined()
    expect(mainTitles(w)).toEqual(['소개', '이용 정보'])
    expect(w.findAll('.gallery__thumb')).toHaveLength(2)
    expect(getTourSpotGuide).not.toHaveBeenCalled()
  })

  it('회원: 요약을 누르면 답이 올 때까지 보던 화면을 두고, 답이 오면 위에서부터 펼친다', async () => {
    login()
    vi.mocked(getTourSpot).mockResolvedValue({ ...SPOT, photos: [...SPOT.photos, 'https://t.kr/b.jpg'] })
    let answer
    vi.mocked(getTourSpotGuide).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { w } = await mountAt('/places/7')
    await w.find('button[aria-label="다음 사진"]').trigger('click')
    await summarizeButton(w).trigger('click')

    expect(getTourSpotGuide).toHaveBeenCalledWith('7')
    expect(summarizeButton(w).attributes('aria-busy')).toBe('true')
    expect(document.activeElement).toBe(w.find('h1').element)
    expect(mainTitles(w)).toEqual(['소개', '이용 정보'])
    expect(w.findAll('.intro__text p')).toHaveLength(3)
    expect(w.text()).toContain('AI가 정리하는 중이에요')

    answer(GUIDE)
    await flushPromises()
    expect(w.find('article').classes()).toContain('place--reveal')
    expect(summarizeButton(w)).toBeUndefined()
    // 보고 있던 사진은 그대로 둔다
    expect(w.find('.photo__img').attributes('src')).toBe('https://t.kr/b.jpg')
    expect(w.find('.place__headline').text()).toBe('조선의 법궁을 걸어요')
    expect(w.find('.taste').text()).toContain('4곳이 이곳처럼 역사 쪽이에요')
    expect(mainTitles(w)).toEqual(['이용 정보', '즐길 거리', '근처에 함께 갈 곳', '이런 분께 추천해요'])
    expect(w.find('.recommend__people').text()).toBe('궁궐 산책을 좋아하는 분')
    expect(w.text()).toContain('AI가 정리했어요')
    const origin = w.find('details')
    expect(origin.element.open).toBe(false)
    expect(origin.findAll('p')).toHaveLength(3)
  })

  it('요약하지 못하면 이유와 원문을 보이고 다시 시도할 수 있다', async () => {
    login()
    vi.mocked(getTourSpotGuide).mockRejectedValueOnce(new ApiError(503, 'PLACE_GUIDE_UNAVAILABLE', 'x')).mockResolvedValue(GUIDE)
    const { w } = await mountAt('/places/7')
    await summarizeButton(w).trigger('click')
    await flushPromises()
    expect(w.find('[role="alert"]').text()).toContain('AI 소개를 지금 볼 수 없어요')
    expect(w.findAll('.intro__text p')).toHaveLength(3)
    expect(mainTitles(w)).toEqual(['이용 정보', '소개', '근처에 함께 갈 곳'])
    expect(w.find('.taste').exists()).toBe(false)

    await w.find('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(w.find('.place__headline').text()).toBe('조선의 법궁을 걸어요')
  })

  it('펼쳐 본 적 없는 장소로 옮기면 원문부터 보이고, 펼친 장소로 돌아오면 펼친 채로 보인다', async () => {
    login()
    vi.mocked(getTourSpot).mockImplementation(async (id) => ({ ...SPOT, spotId: id }))
    vi.mocked(getTourSpotGuide).mockResolvedValue(GUIDE)
    const { w, router } = await mountAt('/places/7')
    await summarizeButton(w).trigger('click')
    await flushPromises()
    await router.push('/places/8')
    await flushPromises()
    expect(w.find('.place__headline').exists()).toBe(false)
    expect(summarizeButton(w)).toBeDefined()
    expect(getTourSpotGuide).toHaveBeenCalledTimes(1)

    await router.push('/places/7')
    await flushPromises()
    expect(w.find('.place__headline').text()).toBe('조선의 법궁을 걸어요')
    expect(summarizeButton(w)).toBeUndefined()
  })

  it('새로 열어도 펼친 장소는 펼친 채로 보이고, 다른 회원과 비회원에게는 원문부터 보인다', async () => {
    login()
    vi.mocked(getTourSpotGuide).mockResolvedValue(GUIDE)
    const first = await mountAt('/places/7')
    await summarizeButton(first.w).trigger('click')
    await flushPromises()
    wrapper.unmount()

    const again = await mountAt('/places/7')
    expect(again.w.find('.place__headline').exists()).toBe(true)
    // 누르지 않고 다시 들어온 것이므로 펼치는 움직임은 없다
    expect(again.w.find('article').classes()).not.toContain('place--reveal')
    wrapper.unmount()

    useAuthStore().user = { userId: '2', nickname: '다른회원' }
    const other = await mountAt('/places/7')
    expect(summarizeButton(other.w)).toBeDefined()
    wrapper.unmount()

    useAuthStore().user = null
    const guest = await mountAt('/places/7')
    expect(guest.w.find('.place__headline').exists()).toBe(false)
    expect(getTourSpotGuide).toHaveBeenCalledTimes(2)
  })

  it('정리하지 못한 장소는 기억하지 않는다', async () => {
    login()
    vi.mocked(getTourSpotGuide).mockRejectedValue(new ApiError(503, 'PLACE_GUIDE_UNAVAILABLE', 'x'))
    const first = await mountAt('/places/7')
    await summarizeButton(first.w).trigger('click')
    await flushPromises()
    wrapper.unmount()

    const again = await mountAt('/places/7')
    expect(summarizeButton(again.w)).toBeDefined()
    expect(getTourSpotGuide).toHaveBeenCalledTimes(1)
  })

  it('요약할 소개글이 없으면 회원에게 정리한 화면을 바로 보이고 AI는 부르지 않는다', async () => {
    login()
    vi.mocked(getTourSpot).mockResolvedValue({ ...SPOT, overview: null })
    const { w } = await mountAt('/places/7')
    expect(summarizeButton(w)).toBeUndefined()
    expect(mainTitles(w)).toEqual(['이용 정보', '소개', '근처에 함께 갈 곳'])
    expect(getTourSpotGuide).not.toHaveBeenCalled()
  })

  it('좌표가 있으면 마커 하나로 지도를 보이고, 없으면 지도 영역을 숨긴다', async () => {
    const { w } = await mountAt('/places/7')
    const map = w.findComponent(MapStub)
    expect(map.exists()).toBe(true)
    expect(map.props('markers')).toEqual([{ lat: 37.5796, lng: 126.9769, title: '경복궁' }])
    wrapper.unmount()

    vi.mocked(getTourSpot).mockResolvedValue({ ...SPOT, mapx: null, mapy: null })
    const second = await mountAt('/places/7')
    expect(second.w.find('.map-stub').exists()).toBe(false)
    expect(second.w.text()).not.toContain('위치')
  })

  it('네이버 후기와 검색 링크를 새 창으로 연다', async () => {
    const { w } = await mountAt('/places/7')
    const links = w.findAll('.place__more a')
    expect(links.map((a) => new URL(a.attributes('href')).searchParams.get('query'))).toEqual([
      '경복궁 서울 종로구',
      '경복궁 서울 종로구',
    ])
    for (const a of links) {
      expect(a.attributes('target')).toBe('_blank')
      expect(a.attributes('rel')).toBe('noopener noreferrer')
      expect(a.text()).toContain('새 창')
    }
  })

  it('대표 이미지를 못 불러오면 사진 자리를 비우고 소개부터 보여 준다', async () => {
    const { w } = await mountAt('/places/7')
    await w.find('.photo__img').trigger('error')
    expect(w.find('.photo').exists()).toBe(false)
    expect(w.find('.intro__text').exists()).toBe(true)
  })

  it('없는 장소(404)면 찾는 장소가 없다고 안내하고 둘러보기로 보낸다', async () => {
    vi.mocked(getTourSpot).mockRejectedValue(new ApiError(404, 'PLACE_NOT_FOUND', 'x'))
    const { w } = await mountAt('/places/999')
    expect(w.find('h1').text()).toBe('찾는 장소가 없어요')
    const link = w.findAll('a').find((a) => a.text() === '둘러보기로 가기')
    expect(link.attributes('href')).toBe('/explore')
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })

  it('그 밖의 오류는 다시 시도할 수 있다', async () => {
    vi.mocked(getTourSpot).mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w } = await mountAt('/places/7')
    const alert = w.find('[role="alert"]')
    expect(alert.text()).toContain('서버에 문제가 생겼어요')
    await alert.find('button').trigger('click')
    await flushPromises()
    expect(w.find('h1').text()).toBe('경복궁')
  })

  it('목록으로: 앱 안에서 왔으면 뒤로, 바로 들어왔으면 /explore로', async () => {
    const { w, router } = await mountAt('/places/7')
    const back = () => w.findAll('button').find((b) => b.text() === '목록으로')
    await back().trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/explore')
    wrapper.unmount()

    // 웹 history에서는 vue-router가 history.state.back에 이전 주소를 남긴다
    const second = await mountAt('/places/7')
    const spy = vi.spyOn(second.router, 'back').mockImplementation(() => {})
    window.history.replaceState({ back: '/explore?sort=title' }, '')
    try {
      await second.w.findAll('button').find((b) => b.text() === '목록으로').trigger('click')
      expect(spy).toHaveBeenCalledTimes(1)
    } finally {
      window.history.replaceState(null, '')
    }
  })
})
