import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/contents', () => ({ getContents: vi.fn() }))
vi.mock('@/api/regions', () => ({ getSido: vi.fn(), getSigungu: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getContents } = await import('@/api/contents')
const { getSido, getSigungu } = await import('@/api/regions')
const { clearRegionCache } = await import('@/components/contents/regionCache')
const { default: HomeView } = await import('@/views/contents/HomeView.vue')
const { default: NoteListView } = await import('./NoteListView.vue')

const Blank = { template: '<div />' }
let wrapper = null

const note = (id) => ({
  source: 'LOCAL',
  id: String(id),
  title: `노트 ${id}`,
  regionName: '서울특별시 종로구',
  contentTypeId: 39,
  thumbnailUrl: null,
  likeCount: 1,
})
const pageOf = (content, { page = 1, totalPages = 1, totalElements = content.length } = {}) => ({
  content,
  page,
  size: 12,
  totalElements,
  totalPages,
})
const lastParams = () => vi.mocked(getContents).mock.calls.at(-1)[0]

async function mountAt(url) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/courses', component: NoteListView },
      { path: '/', component: HomeView },
      { path: '/posts/new', component: Blank },
      { path: '/posts/:postId', component: Blank },
    ],
  })
  await router.push(url)
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router, url: () => router.currentRoute.value.fullPath }
}

beforeEach(() => {
  clearRegionCache()
  vi.mocked(getSido).mockReset().mockResolvedValue([{ sidoCode: '11', sidoName: '서울특별시' }])
  vi.mocked(getSigungu).mockReset().mockResolvedValue([{ sigunguCode: '11110', sigunguName: '종로구' }])
  vi.mocked(getContents).mockReset().mockResolvedValue(pageOf([note(1), note(2)], { totalPages: 3, totalElements: 30 }))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('NoteListView', () => {
  it('현지인 노트만 불러 상세로 잇고, 출처 탭 없이 노트 쓰기를 둔다', async () => {
    const { w } = await mountAt('/courses')
    expect(getContents).toHaveBeenCalledTimes(1)
    expect(lastParams()).toEqual({ source: 'LOCAL', page: 1 })
    expect(w.find('h1').text()).toBe('마실 코스')
    expect(w.find('h2').text()).toBe('현지인이 쓴 산책 노트 30개')
    expect(w.find('[role="status"]').text()).toBe('노트 30개를 찾았어요.')
    expect(w.find('[role="tab"]').exists()).toBe(false)
    expect(w.findAll('.content-card a').map((a) => a.attributes('href'))).toEqual(['/posts/1', '/posts/2'])
    expect(w.findAll('a').find((a) => a.text() === '노트 쓰기').attributes('href')).toBe('/posts/new')
    expect(w.findAll('button').some((b) => b.text() === '조건 초기화')).toBe(false)
  })

  it('지역, 유형, 쪽을 바꿔도 노트만 부르고 주소에는 출처를 남기지 않는다', async () => {
    const { w, url } = await mountAt('/courses')
    await w.findAll('.region-select__control')[0].setValue('11')
    await flushPromises()
    await w.findAll('[aria-label="유형"] button').find((b) => b.text() === '음식점').trigger('click')
    await flushPromises()
    expect(url()).toBe('/courses?sidoCode=11&contentTypeId=39')
    expect(lastParams()).toEqual({ source: 'LOCAL', sidoCode: '11', contentTypeId: 39, page: 1 })

    vi.mocked(getContents).mockResolvedValue(pageOf([note(3)], { page: 2, totalPages: 3, totalElements: 30 }))
    await w.findAll('.results__pager button').find((b) => b.text().includes('2')).trigger('click')
    await flushPromises()
    expect(url()).toBe('/courses?sidoCode=11&contentTypeId=39&page=2')
    expect(lastParams()).toMatchObject({ source: 'LOCAL', page: 2 })

    await w.findAll('button').find((b) => b.text() === '조건 초기화').trigger('click')
    await flushPromises()
    expect(url()).toBe('/courses')
    expect(lastParams()).toEqual({ source: 'LOCAL', page: 1 })
  })

  it.each(['/courses?source=TOUR', '/courses?source=LOCAL'])('주소의 출처(%s)는 지우고 한 번만 부른다', async (at) => {
    const { url } = await mountAt(at)
    expect(url()).toBe('/courses')
    expect(vi.mocked(getContents).mock.calls.map(([params]) => params)).toEqual([{ source: 'LOCAL', page: 1 }])
  })

  it('검색해도 화면과 포커스를 옮기지 않는다(홈과 다름)', async () => {
    const { w, url } = await mountAt('/courses')
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    await w.find('input[type="search"]').setValue('국수')
    await w.find('form').trigger('submit')
    await flushPromises()
    delete Element.prototype.scrollIntoView
    expect(decodeURIComponent(url())).toBe('/courses?keyword=국수')
    expect(w.find('h2').text()).toBe('현지인이 쓴 산책 노트 30개')
    expect(scroll).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(document.body)
  })

  it('노트가 없으면 조건이 있는지에 맞춰 안내한다', async () => {
    vi.mocked(getContents).mockResolvedValue(pageOf([], { totalPages: 0 }))
    const { w, router } = await mountAt('/courses')
    expect(w.find('.empty-state').text()).toBe('아직 올라온 산책 노트가 없어요.')
    await router.push('/courses?contentTypeId=39')
    await flushPromises()
    expect(w.find('.empty-state').text()).toContain('이 조건에 맞는 노트가 없어요.')
  })

  it('불러오지 못하면 오류와 다시 시도를 보인다', async () => {
    vi.mocked(getContents).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
    const { w } = await mountAt('/courses')
    expect(w.find('[role="alert"]').exists()).toBe(true)
    await w.findAll('button').find((b) => b.text() === '다시 시도').trigger('click')
    await flushPromises()
    expect(w.findAll('.content-card')).toHaveLength(2)
  })

  it('홈과 오가도 각자의 조건으로 부른다', async () => {
    const { w, router } = await mountAt('/courses')
    await router.push('/')
    await flushPromises()
    expect(w.find('h2').text()).toBe('전국 둘러보기')
    expect(lastParams()).toEqual({ page: 1 })
    router.back()
    await flushPromises()
    expect(w.find('h1').text()).toBe('마실 코스')
    expect(lastParams()).toEqual({ source: 'LOCAL', page: 1 })
  })
})
