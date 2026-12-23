import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/contents', () => ({ getContents: vi.fn() }))
vi.mock('@/api/regions', () => ({ getSido: vi.fn(), getSigungu: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getContents } = await import('@/api/contents')
const { getSido, getSigungu } = await import('@/api/regions')
const { clearRegionCache } = await import('@/components/contents/regionCache')
const { default: ExploreView } = await import('./ExploreView.vue')

const Blank = { template: '<div />' }
let wrapper = null
/** 요청에 취소 신호를 함께 넘긴다 */
const SIGNAL = { signal: expect.any(AbortSignal) }

function tour(id, title = `장소 ${id}`) {
  return {
    source: 'TOUR',
    id: String(id),
    title,
    regionCode: '11110',
    regionName: '서울특별시 종로구',
    contentTypeId: 12,
    address: '서울특별시 종로구',
    thumbnailUrl: null,
    sortAt: null,
    likeCount: null,
  }
}

function pageOf(content, { page = 1, totalPages = 1, totalElements = content.length } = {}) {
  return { content, page, size: 12, totalElements, totalPages }
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function mountAt(url) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/explore', component: ExploreView },
      { path: '/places/:spotId', component: Blank },
      { path: '/posts/new', component: Blank },
      { path: '/posts/:postId', component: Blank },
    ],
  })
  await router.push(url)
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router }
}

/** scrollIntoView가 불릴 때마다 그때 화면에 카드가 있었는지 적는다 */
function watchScroll(w, card) {
  const calls = []
  Element.prototype.scrollIntoView = function scrollIntoView() {
    calls.push(w.findAll(card).length > 0)
  }
  return calls
}

const query = (router) => router.currentRoute.value.query

beforeEach(() => {
  clearRegionCache()
  vi.mocked(getSido).mockReset().mockResolvedValue([
    { sidoCode: '11', sidoName: '서울특별시' },
    { sidoCode: '26', sidoName: '부산광역시' },
  ])
  vi.mocked(getSigungu)
    .mockReset()
    .mockImplementation(async (code) =>
      code === '11' ? [{ sigunguCode: '11110', sigunguName: '종로구' }] : [{ sigunguCode: '26200', sigunguName: '영도구' }],
    )
  vi.mocked(getContents)
    .mockReset()
    .mockResolvedValue(pageOf([tour(1), tour(2)], { totalPages: 3, totalElements: 30 }))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  delete Element.prototype.scrollIntoView
})

describe('ExploreView 쿼리 동기화', () => {
  it('URL 쿼리를 읽어 같은 조건으로 요청하고 화면에 반영한다', async () => {
    vi.mocked(getContents).mockResolvedValue(pageOf([tour(1)], { page: 2, totalPages: 3, totalElements: 30 }))
    const { w } = await mountAt(
      '/explore?source=TOUR&sidoCode=11&sigunguCode=11110&contentTypeId=12&keyword=%EA%B6%81&sort=title&page=2',
    )
    expect(getContents).toHaveBeenCalledTimes(1)
    expect(getContents).toHaveBeenCalledWith({
      source: 'TOUR',
      sidoCode: '11',
      sigunguCode: '11110',
      contentTypeId: 12,
      keyword: '궁',
      sort: 'title',
      page: 2,
    }, SIGNAL)

    const selected = w.findAll('[role="tab"]').find((t) => t.attributes('aria-selected') === 'true')
    expect(selected.text()).toBe('관광공사 정보')
    const pressed = w.findAll('[aria-pressed="true"]')
    expect(pressed.map((b) => b.text())).toEqual(['관광지'])
    expect(w.find('#explore-sort').element.value).toBe('title')
    expect(w.find('input[type="search"]').element.value).toBe('궁')
    const selects = w.findAll('.region-select__control')
    expect(selects[0].element.value).toBe('11')
    expect(selects[1].element.value).toBe('11110')
    expect(w.find('#explore-results-title').text()).toContain('30곳')
  })

  it('잘못된 쿼리는 버리거나 보정해 주소를 바로잡는다(replace)', async () => {
    const { router } = await mountAt('/explore?source=BLOG&contentTypeId=99&page=abc&sort=zzz&sigunguCode=11110')
    expect(router.currentRoute.value.fullPath).toBe('/explore')
    expect(getContents).toHaveBeenCalledTimes(1)
    expect(getContents).toHaveBeenCalledWith({ page: 1 }, SIGNAL)
  })

  it('쪽 번호가 결과 범위를 넘으면 마지막 쪽으로 보정한다', async () => {
    vi.mocked(getContents)
      .mockResolvedValueOnce(pageOf([], { page: 9, totalPages: 3, totalElements: 30 }))
      .mockResolvedValueOnce(pageOf([tour(25)], { page: 3, totalPages: 3, totalElements: 30 }))
    const { router, w } = await mountAt('/explore?page=9')
    expect(query(router)).toEqual({ page: '3' })
    expect(getContents).toHaveBeenLastCalledWith({ page: 3 }, SIGNAL)
    expect(w.text()).toContain('장소 25')
  })

  it('1000쪽보다 큰 쪽 번호는 1000쪽으로 보정한다', async () => {
    vi.mocked(getContents).mockResolvedValue(pageOf([tour(1)], { page: 1000, totalPages: 4500, totalElements: 54000 }))
    const { router, w } = await mountAt('/explore?page=1001')
    expect(query(router)).toEqual({ page: '1000' })
    expect(getContents).toHaveBeenCalledTimes(1)
    expect(getContents).toHaveBeenCalledWith({ page: 1000 }, SIGNAL)
    expect(w.find('nav [aria-current="page"]').text()).toContain('1000')
  })

  it('목록에 없는 시/도 코드는 지운다', async () => {
    const { router } = await mountAt('/explore?sidoCode=99')
    expect(query(router)).toEqual({})
    expect(getContents).toHaveBeenLastCalledWith({ page: 1 }, SIGNAL)
  })

  it('조건을 바꾸면 쿼리를 바꾸고 1쪽으로 돌린다. 뒤로 가면 이전 조건으로 돌아간다', async () => {
    const { w, router } = await mountAt('/explore?page=2')
    const chip = w.findAll('[role="group"][aria-label="유형"] button').find((b) => b.text() === '문화시설')
    await chip.trigger('click')
    await flushPromises()
    expect(query(router)).toEqual({ contentTypeId: '14' })
    expect(getContents).toHaveBeenLastCalledWith({ contentTypeId: 14, page: 1 }, SIGNAL)

    await w.find('#explore-sort').setValue('likes')
    await flushPromises()
    expect(query(router)).toEqual({ contentTypeId: '14', sort: 'likes' })

    const tab = w.findAll('[role="tab"]').find((b) => b.text() === '현지인 노트')
    await tab.trigger('click')
    await flushPromises()
    expect(query(router)).toEqual({ source: 'LOCAL', contentTypeId: '14', sort: 'likes' })

    await w.find('input[type="search"]').setValue('  국수  ')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(query(router)).toEqual({ source: 'LOCAL', contentTypeId: '14', sort: 'likes', keyword: '국수' })

    router.back()
    await flushPromises()
    router.back()
    await flushPromises()
    router.back()
    await flushPromises()
    router.back()
    await flushPromises()
    expect(query(router)).toEqual({ page: '2' })
    expect(getContents).toHaveBeenLastCalledWith({ page: 2 }, SIGNAL)
  })

  it('지역을 고르면 쿼리에 넣는다', async () => {
    const { w, router } = await mountAt('/explore')
    const selects = () => w.findAll('.region-select__control')
    await selects()[0].setValue('11')
    await flushPromises()
    expect(query(router)).toEqual({ sidoCode: '11' })
    await selects()[1].setValue('11110')
    await flushPromises()
    expect(query(router)).toEqual({ sidoCode: '11', sigunguCode: '11110' })
    expect(getContents).toHaveBeenLastCalledWith({ sidoCode: '11', sigunguCode: '11110', page: 1 }, SIGNAL)
  })
})

describe('찾기를 누르지 않은 검색어', () => {
  const field = (w) => w.find('input[type="search"]')
  const typed = async (url) => {
    const mounted = await mountAt(url)
    await field(mounted.w).setValue('안누른말')
    return mounted
  }

  it.each([
    ['조건 초기화', (w) => w.findAll('.results__head button').find((b) => b.text() === '조건 초기화').trigger('click'), ''],
    ['출처 탭', (w) => w.findAll('[role="tab"]').find((t) => t.text() === '현지인 노트').trigger('click'), '궁'],
    ['유형 칩', (w) => w.findAll('[aria-label="유형"] button').find((b) => b.text() === '숙박').trigger('click'), '궁'],
    ['정렬', (w) => w.find('#explore-sort').setValue('likes'), '궁'],
  ])('%s: 칸을 적용된 검색어로 되돌린다', async (_name, act, expected) => {
    const { w, router } = await typed('/explore?keyword=궁')
    await act(w)
    await flushPromises()
    expect(query(router).keyword ?? '').toBe(expected)
    expect(field(w).element.value).toBe(expected)
  })

  it('적용된 검색어가 없어도 초기화하면 칸을 비운다', async () => {
    const { w } = await typed('/explore?contentTypeId=32')
    await w.findAll('.results__head button').find((b) => b.text() === '조건 초기화').trigger('click')
    await flushPromises()
    expect(field(w).element.value).toBe('')
  })

  it('같은 폼의 지역을 고르면 쓰던 검색어도 함께 적용한다', async () => {
    const { w, router } = await typed('/explore')
    await w.findAll('.region-select__control')[0].setValue('11')
    await flushPromises()
    expect(query(router)).toEqual({ sidoCode: '11', keyword: '안누른말' })
    expect(field(w).element.value).toBe('안누른말')
  })

  it('화면이 스스로 주소를 바로잡을 때는 쓰던 검색어를 건드리지 않는다', async () => {
    let respond
    vi.mocked(getSido).mockReturnValue(new Promise((r) => (respond = r)))
    const { w, router } = await typed('/explore?sidoCode=99')
    respond([{ sidoCode: '11', sidoName: '서울특별시' }])
    await flushPromises()
    expect(query(router)).toEqual({})
    expect(field(w).element.value).toBe('안누른말')

    // 바로잡은 뒤에 사용자가 옮기면 다시 맞춘다
    await router.push('/explore?contentTypeId=32')
    await flushPromises()
    expect(field(w).element.value).toBe('')
  })

  it('뒤로·앞으로 가면 검색어가 같아도 칸을 되돌린다', async () => {
    const { w, router } = await mountAt('/explore?keyword=궁')
    await w.findAll('[aria-label="유형"] button').find((b) => b.text() === '숙박').trigger('click')
    await flushPromises()
    for (const step of [-1, 1]) {
      await field(w).setValue('안누른말')
      router.go(step)
      await flushPromises()
      expect(query(router).keyword).toBe('궁')
      expect(field(w).element.value).toBe('궁')
    }
  })

  it('바로잡는 중에 사용자가 다른 조건으로 옮기면 그 조건에 맞춘다', async () => {
    let respond
    vi.mocked(getSido).mockReturnValue(new Promise((r) => (respond = r)))
    const { w, router } = await typed('/explore?sidoCode=99&keyword=궁')
    let release
    const stop = router.beforeEach((to) => (to.query.sidoCode || to.query.contentTypeId ? true : new Promise((r) => (release = r))))
    respond([{ sidoCode: '11', sidoName: '서울특별시' }])
    await flushPromises()
    expect(release).toBeTypeOf('function')
    await router.push('/explore?keyword=궁&contentTypeId=32')
    release()
    stop()
    await flushPromises()
    expect(field(w).element.value).toBe('궁')
    await field(w).setValue('안누른말')
    await router.push('/explore?keyword=궁') // 취소된 바로잡기와 같은 주소
    await flushPromises()
    expect(field(w).element.value).toBe('궁')
  })
})

describe('ExploreView 응답 처리', () => {
  it('조건을 잇달아 바꾸면 앞 요청을 취소하고 오류로 보이지 않는다', async () => {
    vi.mocked(getContents).mockImplementationOnce(
      (_, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new ApiError(0, 'CANCELED', 'x')))
        }),
    )
    const { w } = await mountAt('/explore')
    await w.findAll('[aria-label="유형"] button').find((b) => b.text() === '관광지').trigger('click')
    await flushPromises()
    expect(vi.mocked(getContents).mock.calls.map((c) => c[1].signal.aborted)).toEqual([true, false])
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(w.findAll('.content-card')).toHaveLength(2)
  })

  it('불러오는 동안 결과 구역의 직전 높이를 지키고, 결과가 없어도 빈 자리를 남기지 않는다', async () => {
    const { w } = await mountAt('/explore')
    const section = w.find('.results').element
    Object.defineProperty(section, 'offsetHeight', { value: 1500, configurable: true })
    const next = deferred()
    vi.mocked(getContents).mockReturnValueOnce(next.promise)
    await w.findAll('[aria-label="유형"] button').find((b) => b.text() === '여행코스').trigger('click')
    await flushPromises()
    expect(section.style.minHeight).toBe('1500px')
    next.resolve(pageOf([], { totalPages: 0 }))
    await flushPromises()
    expect(section.style.minHeight).toBe('')
    expect(w.text()).toContain('이 조건에 맞는 곳이 없어요.')
  })

  it('늦게 온 응답은 무시하고 마지막 요청의 결과만 보인다', async () => {
    const first = deferred()
    const second = deferred()
    vi.mocked(getContents).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { w } = await mountAt('/explore')
    expect(w.find('#explore-results').attributes('aria-busy')).toBe('true')

    const chip = w.findAll('[role="group"][aria-label="유형"] button').find((b) => b.text() === '관광지')
    await chip.trigger('click')
    await flushPromises()
    expect(getContents).toHaveBeenCalledTimes(2)

    second.resolve(pageOf([tour(2, '새 결과')]))
    await flushPromises()
    first.resolve(pageOf([tour(1, '옛 결과')]))
    await flushPromises()

    expect(w.text()).toContain('새 결과')
    expect(w.text()).not.toContain('옛 결과')
    expect(w.find('#explore-results').attributes('aria-busy')).toBeUndefined()
  })

  it('쪽을 옮기면 쿼리를 바꾸고 결과 제목으로 포커스를 옮긴다', async () => {
    const { w, router } = await mountAt('/explore')
    const nav = w.find('nav[aria-label="결과 쪽 이동"]')
    expect(nav.exists()).toBe(true)
    expect(nav.find('[aria-current="page"]').text()).toContain('1')

    const next = nav.findAll('button').find((b) => b.text().startsWith('다음'))
    await next.trigger('click')
    await flushPromises()
    expect(query(router)).toEqual({ page: '2' })
    expect(getContents).toHaveBeenLastCalledWith({ page: 2 }, SIGNAL)
    expect(document.activeElement).toBe(w.find('#explore-results-title').element)

    const p3 = w.findAll('nav[aria-label="결과 쪽 이동"] button').find((b) => b.text() === '3쪽3')
    await p3.trigger('click')
    await flushPromises()
    expect(query(router)).toEqual({ page: '3' })
    expect(w.find('nav [aria-current="page"]').text()).toContain('3')
  })

  it('쪽을 옮기면 결과가 그려진 뒤 처음으로 스크롤하고, 첫 진입과 뒤로 가기에서는 하지 않는다', async () => {
    const { w, router } = await mountAt('/explore')
    const calls = watchScroll(w, '.content-card')
    const next = deferred()
    vi.mocked(getContents).mockReturnValueOnce(next.promise)
    await w.findAll('nav[aria-label="결과 쪽 이동"] button').find((b) => b.text().startsWith('다음')).trigger('click')
    await flushPromises()
    expect(calls).toEqual([])
    next.resolve(pageOf([tour(3)], { page: 2, totalPages: 3, totalElements: 30 }))
    await flushPromises()
    expect(calls).toEqual([true])

    router.back()
    await flushPromises()
    expect(query(router)).toEqual({})
    expect(calls).toHaveLength(1)
  })

  it('쪽을 불러오는 사이 뒤로 가면 스크롤하지 않는다', async () => {
    const { w, router } = await mountAt('/explore')
    const calls = watchScroll(w, '.content-card')
    vi.mocked(getContents).mockReturnValueOnce(new Promise(() => {}))
    await w.findAll('nav[aria-label="결과 쪽 이동"] button').find((b) => b.text().startsWith('다음')).trigger('click')
    await flushPromises()
    router.back()
    await flushPromises()
    expect(w.findAll('.content-card')).toHaveLength(2)
    expect(calls).toEqual([])
  })

  it('조건 초기화를 누르면 결과 제목으로 포커스를 옮긴다', async () => {
    const { w } = await mountAt('/explore?contentTypeId=12')
    const reset = w.findAll('.results__head button').find((b) => b.text() === '조건 초기화')
    reset.element.focus()
    await reset.trigger('click')
    await flushPromises()
    expect(reset.element.isConnected).toBe(false)
    expect(document.activeElement).toBe(w.find('#explore-results-title').element)
  })

  it('쪽이 1000을 넘어도 쪽 이동은 1000쪽까지만 보이고, 결과 수는 실제 값을 보인다', async () => {
    vi.mocked(getContents).mockResolvedValue(pageOf([tour(1)], { totalPages: 4500, totalElements: 54000 }))
    const { w, router } = await mountAt('/explore')
    expect(w.find('#explore-results-title').text()).toContain('54,000곳')
    const nav = w.find('nav[aria-label="결과 쪽 이동"]')
    const numbers = nav.findAll('button').map((b) => b.text()).filter((t) => /^\d+쪽/.test(t))
    expect(numbers.at(-1)).toBe('1000쪽1000')
    expect(w.find('.results__limit').exists()).toBe(false)

    await nav.findAll('button').find((b) => b.text() === '1000쪽1000').trigger('click')
    await flushPromises()
    expect(query(router)).toEqual({ page: '1000' })
    expect(getContents).toHaveBeenLastCalledWith({ page: 1000 }, SIGNAL)
    const next = w.findAll('nav[aria-label="결과 쪽 이동"] button').find((b) => b.text().startsWith('다음'))
    expect(next.attributes('disabled')).toBeDefined()
    expect(w.find('.results__limit').text()).toContain('1,000쪽까지만 볼 수 있어요')
  })

  it('쪽이 하나뿐이면 쪽 이동을 보이지 않는다', async () => {
    vi.mocked(getContents).mockResolvedValue(pageOf([tour(1)]))
    const { w } = await mountAt('/explore')
    expect(w.find('nav[aria-label="결과 쪽 이동"]').exists()).toBe(false)
  })

  it('목록 조건 오류면 조건 초기화를 안내한다', async () => {
    vi.mocked(getContents).mockRejectedValue(new ApiError(400, 'INVALID_PAGE_REQUEST', 'x'))
    const { w, router } = await mountAt('/explore?keyword=abc&sort=title')
    const alert = w.find('[role="alert"]')
    expect(alert.text()).toContain('목록 조건이 올바르지 않아요')
    const button = alert.find('button')
    expect(button.text()).toBe('조건 초기화')

    vi.mocked(getContents).mockResolvedValue(pageOf([tour(1)]))
    await button.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/explore')
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })

  it('그 밖의 오류는 다시 시도할 수 있다', async () => {
    vi.mocked(getContents).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
    const { w } = await mountAt('/explore')
    const alert = w.find('[role="alert"]')
    expect(alert.text()).toContain('서버에 연결할 수 없어요')
    await alert.find('button').trigger('click')
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(w.findAll('.card-grid > li')).toHaveLength(2)
  })

  it('결과가 없으면 빈 상태와 조건 초기화 버튼을 보인다', async () => {
    vi.mocked(getContents).mockResolvedValue(pageOf([], { totalPages: 0, totalElements: 0 }))
    const { w, router } = await mountAt('/explore?contentTypeId=28')
    expect(w.text()).toContain('이 조건에 맞는 곳이 없어요.')
    const resetButton = w.findAll('.empty-state button').find((b) => b.text() === '조건 초기화')
    await resetButton.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/explore')
  })

  it('TOUR 카드는 관광지 상세로, LOCAL 카드는 노트 상세로 간다', async () => {
    vi.mocked(getContents).mockResolvedValue(
      pageOf([tour(5, '경복궁'), { ...tour(6, '골목 노트'), source: 'LOCAL', likeCount: 3 }]),
    )
    const { w } = await mountAt('/explore')
    const cards = w.findAll('.content-card')
    expect(cards[0].find('a').attributes('href')).toBe('/places/5')
    expect(cards[1].find('a').attributes('href')).toBe('/posts/6')
  })
})
