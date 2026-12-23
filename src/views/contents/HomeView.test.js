import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/auth', () => ({ logout: vi.fn(async () => null), oauthLoginUrl: (p) => `/oauth2/authorization/${p}` }))
vi.mock('@/api/users', () => ({ getMe: vi.fn(), getMyCourses: vi.fn() }))
vi.mock('@/api/contents', () => ({ getContents: vi.fn() }))
vi.mock('@/api/regions', () => ({ getSido: vi.fn(), getSigungu: vi.fn() }))

const { getMyCourses } = await import('@/api/users')
const { getContents } = await import('@/api/contents')
const { getSido, getSigungu } = await import('@/api/regions')
const { setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { clearRegionCache } = await import('@/components/contents/regionCache')
const { markWithdrawn } = await import('@/components/mypage/withdrawalNotice')
const { default: HomeView } = await import('./HomeView.vue')

const Blank = { template: '<div />' }
let wrapper = null
/** 요청에 취소 신호를 함께 넘긴다 */
const SIGNAL = { signal: expect.any(AbortSignal) }

function item(source, id, title) {
  return {
    source,
    id: String(id),
    title,
    regionCode: '11110',
    regionName: '서울특별시 종로구',
    contentTypeId: source === 'LOCAL' ? 39 : 12,
    address: '서울특별시 종로구 사직로',
    thumbnailUrl: null,
    sortAt: null,
    likeCount: source === 'LOCAL' ? 4 : null,
  }
}

function pageOf(content) {
  return { content, page: 1, size: 12, totalElements: content.length, totalPages: content.length ? 1 : 0 }
}

let browse = []

async function mountHome({ loggedIn = false, at = '/' } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.ready = true
  if (loggedIn) {
    setAccessToken('tok')
    auth.user = { userId: '7', nickname: '마실', provider: 'GOOGLE' }
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: HomeView },
      { path: '/explore', component: Blank },
      { path: '/courses', component: Blank },
      { path: '/courses/new', component: Blank },
      { path: '/courses/:courseId', component: Blank },
      { path: '/places/:spotId', component: Blank },
      { path: '/posts/new', component: Blank },
      { path: '/posts/:postId', component: Blank },
    ],
  })
  await router.push(at)
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router, auth }
}

beforeEach(() => {
  clearRegionCache()
  sessionStorage.clear()
  browse = [item('TOUR', 10, '경복궁'), item('LOCAL', 11, '서촌 칼국수')]
  vi.mocked(getContents)
    .mockReset()
    .mockImplementation(async () => pageOf(browse))
  vi.mocked(getSido).mockReset().mockResolvedValue([{ sidoCode: '11', sidoName: '서울특별시' }])
  vi.mocked(getSigungu).mockReset().mockResolvedValue([{ sigunguCode: '11110', sigunguName: '종로구' }])
  vi.mocked(getMyCourses).mockReset().mockResolvedValue([])
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useAuthStore().$dispose()
  setAccessToken(null)
})

describe('HomeView 탈퇴 안내', () => {
  it('탈퇴 직후 한 번만 role=status로 안내하고 닫을 수 있다', async () => {
    markWithdrawn()
    const { w } = await mountHome()
    const status = w.find('.home__notice-wrap')
    expect(status.attributes('role')).toBe('status')
    // 알림 영역이 등록된 뒤 잠시 있다가 내용을 채운다
    expect(status.text()).toBe('')
    await new Promise((r) => setTimeout(r, 250))
    expect(status.text()).toContain('탈퇴가 끝났어요')

    await status.find('button').trigger('click')
    expect(w.find('.home__notice-wrap').text()).toBe('')
    expect(document.activeElement).toBe(w.find('#home-title').element) // 닫기 버튼이 사라져도 포커스를 잃지 않는다
    wrapper.unmount()

    const again = await mountHome()
    await new Promise((r) => setTimeout(r, 250))
    expect(again.w.text()).not.toContain('탈퇴가 끝났어요')
  })
})

describe('HomeView 구성', () => {
  it('둘러보기 구역만 보이고, 회원이어도 목록만 한 번 부른다', async () => {
    const { w } = await mountHome({ loggedIn: true })
    expect(w.findAll('h2').map((h) => h.text())).toEqual(['전국 둘러보기'])
    expect(w.findAll('a[href^="/courses"]')).toHaveLength(0)
    expect(vi.mocked(getContents).mock.calls.map(([params]) => params)).toEqual([{ page: 1 }])
    expect(getMyCourses).not.toHaveBeenCalled()
  })
})

describe('HomeView 검색과 둘러보기', () => {
  it('검색하면 고른 지역과 키워드로 /explore에 간다(빈 값은 뺀다)', async () => {
    const { w, router } = await mountHome()
    await w.find('input[type="search"]').setValue('  궁  ')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/explore?keyword=%EA%B6%81')
  })

  it('지역을 고르면 둘러보기 제목과 목록, 검색 쿼리에 반영한다', async () => {
    const { w, router } = await mountHome()
    expect(w.find('#browse-title').text()).toBe('전국 둘러보기')

    const selects = () => w.findAll('.region-select__control')
    await selects()[0].setValue('11')
    await flushPromises()
    expect(w.find('#browse-title').text()).toBe('서울특별시 둘러보기')
    expect(getContents).toHaveBeenLastCalledWith({ sidoCode: '11', page: 1 }, SIGNAL)

    await selects()[1].setValue('11110')
    await flushPromises()
    expect(w.find('#browse-title').text()).toBe('종로구 둘러보기')
    expect(getContents).toHaveBeenLastCalledWith({ sidoCode: '11', sigunguCode: '11110', page: 1 }, SIGNAL)

    await w.find('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ sidoCode: '11', sigunguCode: '11110' })
  })

  it('출처 탭과 유형 칩으로 목록을 다시 부르고, 더 보기는 같은 조건으로 /explore에 간다', async () => {
    const { w } = await mountHome()
    const grid = w.find('#home-browse-results')
    expect(grid.findAll('.content-card')).toHaveLength(2)

    await w.findAll('[role="tab"]').find((t) => t.text() === '관광공사 정보').trigger('click')
    await flushPromises()
    expect(getContents).toHaveBeenLastCalledWith({ source: 'TOUR', page: 1 }, SIGNAL)

    await w.findAll('[aria-label="유형"] button').find((b) => b.text() === '음식점').trigger('click')
    await flushPromises()
    expect(getContents).toHaveBeenLastCalledWith({ source: 'TOUR', contentTypeId: 39, page: 1 }, SIGNAL)

    const more = w.findAll('a').find((a) => a.text() === '더 보기')
    expect(more.attributes('href')).toBe('/explore?source=TOUR&contentTypeId=39')
  })

  it.each([
    ['/?contentTypeId=39', '이 조건에 맞는 곳이 없어요. 유형을 전체로 바꿔 보세요.'],
    ['/?sidoCode=11', '이 조건에 맞는 곳이 없어요. 지역을 전국으로 바꿔 보세요.'],
    ['/?source=TOUR', '이 조건에 맞는 곳이 없어요. 출처를 전체로 바꿔 보세요.'],
    ['/?source=TOUR&sidoCode=11', '이 조건에 맞는 곳이 없어요. 출처를 전체로 바꾸거나 지역을 전국으로 바꿔 보세요.'],
    ['/', '아직 보여 드릴 곳이 없어요.'],
  ])('결과가 없으면 고른 조건에 맞춰 안내한다(%s)', async (at, message) => {
    browse = []
    const { w } = await mountHome({ at })
    expect(w.find('#home-browse-results').text()).toBe(message)
    expect(w.findAll('a').some((a) => a.text() === '더 보기')).toBe(false)
  })

  it('고른 조건을 주소에 남겨, 상세나 둘러보기에 갔다 뒤로 와도 그대로다', async () => {
    const { w, router } = await mountHome()
    const before = window.history.length
    await w.findAll('.region-select__control')[0].setValue('11')
    await flushPromises()
    await w.findAll('[role="tab"]').find((t) => t.text() === '관광공사 정보').trigger('click')
    await flushPromises()
    await w.findAll('[aria-label="유형"] button').find((b) => b.text() === '음식점').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/?source=TOUR&sidoCode=11&contentTypeId=39')
    expect(window.history.length).toBe(before)

    const calls = vi.mocked(getContents).mock.calls.length
    await router.push('/explore?source=LOCAL')
    await flushPromises()
    expect(getContents).toHaveBeenCalledTimes(calls) // 떠나는 화면의 쿼리로 다시 부르지 않는다
    router.back()
    await flushPromises()
    expect(w.find('#browse-title').text()).toBe('서울특별시 둘러보기')
    expect(w.find('[aria-selected="true"]').text()).toBe('관광공사 정보')
    expect(w.find('[aria-pressed="true"]').text()).toBe('음식점')
    expect(getContents).toHaveBeenLastCalledWith({ source: 'TOUR', sidoCode: '11', contentTypeId: 39, page: 1 }, SIGNAL)
  })

  it('홈 링크를 다시 누르면 조건이 처음으로 돌아가고 쓰던 검색어는 남는다', async () => {
    const { w, router } = await mountHome({ at: '/?source=TOUR&contentTypeId=39' })
    await w.find('input[type="search"]').setValue('궁')
    await router.push('/')
    await flushPromises()
    expect(w.find('[aria-selected="true"]').text()).toBe('전체')
    expect(getContents).toHaveBeenLastCalledWith({ page: 1 }, SIGNAL)
    expect(w.find('input[type="search"]').element.value).toBe('궁')
  })

  it('잘못된 쿼리는 무시하고 한 번만 부른다', async () => {
    const { w } = await mountHome({ at: '/?source=BLOG&sidoCode=zz&sigunguCode=11110&contentTypeId=99&page=-3&keyword=x' })
    expect(w.find('#browse-title').text()).toBe('전국 둘러보기')
    const calls = vi.mocked(getContents).mock.calls.map(([params]) => params)
    expect(calls).toEqual([{ page: 1 }])
  })

  it('목록에 없는 지역은 주소에서 지운다', async () => {
    const { router } = await mountHome({ at: '/?sidoCode=99' })
    expect(router.currentRoute.value.fullPath).toBe('/')
    expect(getContents).toHaveBeenLastCalledWith({ page: 1 }, SIGNAL)
  })

  it('로그인 완료 표시는 조건을 바꿔도 남기고, 지워져도 목록을 다시 부르지 않는다', async () => {
    const { w, router } = await mountHome({ at: '/?login=success' })
    await w.findAll('[role="tab"]').find((t) => t.text() === '관광공사 정보').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ login: 'success', source: 'TOUR' })
    const calls = vi.mocked(getContents).mock.calls.length
    await router.replace({ path: '/', query: { source: 'TOUR' } }) // main.js가 표시를 지운다
    await flushPromises()
    expect(getContents).toHaveBeenCalledTimes(calls)
  })

  it('목록을 다시 부르는 동안 직전 높이를 지키고, 끝나면 푼다', async () => {
    const { w } = await mountHome()
    const box = w.find('#home-browse-results').element
    Object.defineProperty(box, 'offsetHeight', { value: 940, configurable: true })
    let respond
    vi.mocked(getContents).mockReturnValueOnce(new Promise((r) => (respond = r)))
    await w.findAll('[role="tab"]').find((t) => t.text() === '관광공사 정보').trigger('click')
    await flushPromises()
    expect(box.style.minHeight).toBe('940px')
    expect(box.getAttribute('aria-busy')).toBe('true')
    respond(pageOf([]))
    await flushPromises()
    expect(box.style.minHeight).toBe('')
  })

  it('불러오다가 화면을 떠나면 요청을 취소한다', async () => {
    const { w, router } = await mountHome()
    vi.mocked(getContents).mockReturnValue(new Promise(() => {}))
    await w.findAll('[role="tab"]').find((t) => t.text() === '관광공사 정보').trigger('click')
    await flushPromises()
    const { signal } = vi.mocked(getContents).mock.calls.at(-1)[1]
    expect(signal.aborted).toBe(false)
    await router.push('/courses')
    await flushPromises()
    expect(signal.aborted).toBe(true)
  })
})
