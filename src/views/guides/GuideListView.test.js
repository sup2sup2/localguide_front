import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/guideRecruits', () => ({ getGuideRecruits: vi.fn() }))
vi.mock('@/api/regions', () => ({ getSido: vi.fn(), getSigungu: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getGuideRecruits } = await import('@/api/guideRecruits')
const { getSido, getSigungu } = await import('@/api/regions')
const { clearRegionCache } = await import('@/components/contents/regionCache')
const { default: GuideListView } = await import('./GuideListView.vue')

const Blank = { template: '<div />' }
let wrapper = null

const ITEM = {
  recruitId: '3', nickname: '부암동주민', regionCode: '11110', regionName: '서울특별시 종로구', title: '성곽길 산책',
  meetingAt: '2099-12-25T10:00:00', meetingPlace: '창의문 앞', maxParticipants: 4, approvedCount: 1, feeAmount: 10000,
  status: 'OPEN', hidden: false, createdAt: '2026-12-21T10:00:00',
}
const page = (content, over = {}) => ({ content, page: 1, size: 12, totalElements: content.length, totalPages: content.length ? 1 : 0, ...over })

async function mountAt(path) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/guides', component: GuideListView },
      { path: '/guides/new', component: Blank },
      { path: '/guides/:recruitId', component: Blank },
    ],
  })
  await router.push(path)
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router }
}

const button = (w, text) => w.findAll('button').find((b) => b.text() === text)
const lastParams = () => vi.mocked(getGuideRecruits).mock.calls.at(-1)[0]

beforeEach(() => {
  clearRegionCache()
  vi.mocked(getGuideRecruits).mockReset().mockResolvedValue(page([ITEM]))
  vi.mocked(getSido).mockResolvedValue([{ sidoCode: '11', sidoName: '서울특별시' }])
  vi.mocked(getSigungu).mockResolvedValue([{ sigunguCode: '11110', sigunguName: '종로구' }])
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  delete Element.prototype.scrollIntoView
})

describe('동네 투어 목록', () => {
  it('카드에 상태, 일시, 인원, 참가비를 보이고 상세로 잇는다', async () => {
    const { w } = await mountAt('/guides')
    const card = w.find('.guide-card')
    expect(card.text()).toContain('모집 중')
    expect(card.text()).toContain('2099.12.25 (금) 10:00')
    expect(card.text()).toContain('1/4명')
    expect(card.text()).toContain('10,000원')
    expect(card.find('a').attributes('href')).toBe('/guides/3')
    expect(w.find('#guides-count').text()).toBe('투어 1개')
  })

  it('상태와 지역을 고르면 주소에 남기고 1쪽부터 다시 찾는다', async () => {
    vi.mocked(getGuideRecruits).mockResolvedValue(page([ITEM], { totalPages: 3 }))
    const { w, router } = await mountAt('/guides?page=2')
    expect(lastParams()).toEqual({ regionCode: '', status: '', page: 2 })
    await button(w, '모집 중').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ status: 'OPEN' })
    await w.findAll('select')[0].setValue('11')
    await flushPromises()
    await w.findAll('select')[1].setValue('11110')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ status: 'OPEN', sidoCode: '11', sigunguCode: '11110' })
    expect(lastParams()).toEqual({ regionCode: '11110', status: 'OPEN', page: 1 })
  })

  it('잘못된 조건은 주소에서 바로잡고 한 번만 찾는다', async () => {
    const { router } = await mountAt('/guides?status=DONE&page=abc')
    expect(router.currentRoute.value.fullPath).toBe('/guides')
    expect(getGuideRecruits).toHaveBeenCalledTimes(1)
  })

  it('없는 쪽이면 마지막 쪽으로 옮긴다', async () => {
    vi.mocked(getGuideRecruits).mockImplementation(async ({ page: p }) => page(p > 2 ? [] : [ITEM], { totalElements: 13, totalPages: 2 }))
    const { w, router } = await mountAt('/guides?page=9')
    expect(router.currentRoute.value.query).toEqual({ page: '2' })
    expect(w.findAll('.guide-card')).toHaveLength(1)
  })

  it('결과가 없으면 조건을 초기화할 수 있다', async () => {
    vi.mocked(getGuideRecruits).mockResolvedValue(page([]))
    const { w, router } = await mountAt('/guides?status=CLOSED')
    expect(w.text()).toContain('이 조건에 맞는 투어가 없어요.')
    const reset = button(w, '조건 초기화')
    reset.element.focus()
    await reset.trigger('click')
    await flushPromises()
    expect(reset.element.isConnected).toBe(false)
    expect(document.activeElement).toBe(w.find('#guides-count').element)
    expect(router.currentRoute.value.fullPath).toBe('/guides')
    expect(w.text()).toContain('아직 열린 투어가 없어요.')
  })

  it('불러오는 동안 결과 구역의 직전 높이를 지키고, 결과가 없어도 빈 자리를 남기지 않는다', async () => {
    const { w } = await mountAt('/guides')
    const section = w.find('.guides__results').element
    Object.defineProperty(section, 'offsetHeight', { value: 1500, configurable: true })
    let respond
    vi.mocked(getGuideRecruits).mockReturnValueOnce(new Promise((r) => (respond = r)))
    await button(w, '모집 중').trigger('click')
    await flushPromises()
    expect(section.style.minHeight).toBe('1500px')
    expect(section.getAttribute('aria-busy')).toBe('true')
    respond(page([]))
    await flushPromises()
    expect(section.style.minHeight).toBe('')
    expect(w.text()).toContain('이 조건에 맞는 투어가 없어요.')
  })

  it('쪽을 옮기면 결과가 그려진 뒤 처음으로 스크롤한다', async () => {
    vi.mocked(getGuideRecruits).mockResolvedValue(page([ITEM], { totalElements: 30, totalPages: 3 }))
    const { w } = await mountAt('/guides')
    const calls = []
    Element.prototype.scrollIntoView = function scrollIntoView() {
      calls.push(w.findAll('.guide-card').length)
    }
    let respond
    vi.mocked(getGuideRecruits).mockReturnValueOnce(new Promise((r) => (respond = r)))
    await w.findAll('nav button').find((b) => b.text().startsWith('다음')).trigger('click')
    await flushPromises()
    expect(calls).toEqual([])
    respond(page([ITEM], { page: 2, totalElements: 30, totalPages: 3 }))
    await flushPromises()
    expect(calls).toEqual([1])
    expect(document.activeElement).toBe(w.find('#guides-count').element)
  })

  it('조건을 바꾸면 앞 요청을 취소한다', async () => {
    vi.mocked(getGuideRecruits).mockReturnValueOnce(new Promise(() => {}))
    const { w } = await mountAt('/guides')
    await button(w, '모집 중').trigger('click')
    await flushPromises()
    expect(vi.mocked(getGuideRecruits).mock.calls.map((c) => c[1].signal.aborted)).toEqual([true, false])
    expect(w.findAll('.guide-card')).toHaveLength(1)
  })

  it('불러오지 못하면 다시 시도할 수 있다', async () => {
    vi.mocked(getGuideRecruits).mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w } = await mountAt('/guides')
    await button(w, '다시 시도').trigger('click')
    await flushPromises()
    expect(w.findAll('.guide-card')).toHaveLength(1)
  })
})
