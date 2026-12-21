import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/tourSpots', () => ({ getTourSpot: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getTourSpot } = await import('@/api/tourSpots')
const { default: PlaceDetailView } = await import('./PlaceDetailView.vue')

const Blank = { template: '<div />' }
const MapStub = {
  name: 'MapView',
  props: ['markers', 'height', 'label', 'polyline', 'fitPadding'],
  template: '<div class="map-stub" role="region" :aria-label="label"></div>',
}
let wrapper = null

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
  overview: '<p>경복궁은 <strong>조선</strong>의 법궁이다.</p><p>둘째 문단<br>셋째 문단</p><script>alert(1)</script>',
  overviewUnavailable: false,
  tel: '02-3700-3900',
  homepage: '<a href="https://www.royalpalace.go.kr" target="_blank">www.royalpalace.go.kr</a>',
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
    { global: { plugins: [router], stubs: { MapView: MapStub } }, attachTo: document.body },
  )
  await flushPromises()
  return { w: wrapper, router }
}

beforeEach(() => {
  vi.mocked(getTourSpot).mockReset().mockResolvedValue({ ...SPOT })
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

    const img = w.find('.place__img')
    expect(img.attributes('src')).toBe(SPOT.firstImage)
    expect(img.attributes('referrerpolicy')).toBe('no-referrer')

    const course = w.findAll('a').find((a) => a.text() === '이 장소로 코스 만들기')
    expect(course.attributes('href')).toBe('/courses/new?spotId=7')
  })

  it('소개는 HTML을 지우고 줄마다 문단으로 나눈다(v-html 없음)', async () => {
    const { w } = await mountAt('/places/7')
    const paras = w.findAll('.place__overview p').map((p) => p.text())
    expect(paras).toEqual(['경복궁은 조선의 법궁이다.', '둘째 문단', '셋째 문단'])
    expect(w.find('.place__overview').html()).not.toContain('<strong>')
    expect(w.html()).not.toContain('alert(1)')
  })

  it('소개를 불러오지 못했으면 안내한다', async () => {
    vi.mocked(getTourSpot).mockResolvedValue({ ...SPOT, overview: null, overviewUnavailable: true })
    const { w } = await mountAt('/places/7')
    expect(w.text()).toContain('소개를 불러오지 못했어요')
  })

  it('주소·전화·홈페이지를 정보 목록으로 보여 준다', async () => {
    const { w } = await mountAt('/places/7')
    const rows = w.findAll('.place__row')
    expect(rows.map((r) => r.find('dt').text())).toEqual(['주소', '전화', '홈페이지'])
    expect(rows[0].find('dd').text()).toBe('서울특별시 종로구 사직로 161 (세종로)')
    expect(rows[1].find('a').attributes('href')).toBe('tel:0237003900')

    const home = rows[2].find('a')
    expect(home.attributes('href')).toBe('https://www.royalpalace.go.kr/')
    expect(home.attributes('target')).toBe('_blank')
    expect(home.attributes('rel')).toBe('noopener noreferrer')
    expect(home.text()).toContain('www.royalpalace.go.kr')
  })

  it.each([
    ['(02)123-4567', 'tel:021234567'],
    ['02-123-4567, 02-765-4321', 'tel:021234567'],
    ['02-123-4567~8', 'tel:021234567'],
    ['(02)123-4567(내선 2)', 'tel:021234567'],
    ['+82-2-123-4567', 'tel:+8221234567'],
    ['문의 1330', 'tel:1330'],
  ])('전화 %s → 첫 번호를 지역번호까지 %s로 건다', async (tel, href) => {
    vi.mocked(getTourSpot).mockResolvedValue({ ...SPOT, tel })
    const { w } = await mountAt('/places/7')
    const row = w.findAll('.place__row').find((r) => r.find('dt').text() === '전화')
    expect(row.find('a').attributes('href')).toBe(href)
    expect(row.find('a').text()).toBe(tel)
  })

  it('번호가 없는 전화 칸은 글자만 보인다', async () => {
    vi.mocked(getTourSpot).mockResolvedValue({ ...SPOT, tel: '홈페이지 참고' })
    const { w } = await mountAt('/places/7')
    const row = w.findAll('.place__row').find((r) => r.find('dt').text() === '전화')
    expect(row.find('a').exists()).toBe(false)
    expect(row.find('dd').text()).toBe('홈페이지 참고')
  })

  it('http(s)가 아닌 홈페이지 주소와 빈 항목은 숨긴다', async () => {
    vi.mocked(getTourSpot).mockResolvedValue({
      ...SPOT,
      tel: null,
      addr2: null,
      homepage: '<a href="javascript:alert(1)">홈페이지</a>',
    })
    const { w } = await mountAt('/places/7')
    expect(w.findAll('.place__row dt').map((d) => d.text())).toEqual(['주소'])
    expect(w.html()).not.toContain('javascript:')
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

  it('대표 이미지가 없거나 못 불러오면 틴트만 남는다', async () => {
    const { w } = await mountAt('/places/7')
    await w.find('.place__img').trigger('error')
    expect(w.find('.place__img').exists()).toBe(false)
    expect(w.find('.place__media').exists()).toBe(true)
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
