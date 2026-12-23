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
    expect(document.activeElement).toBe(w.find('h1').element) // 닫기 버튼이 사라져도 포커스를 잃지 않는다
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

describe('HomeView 검색과 목록', () => {
  const selects = (w) => w.findAll('.region-select__control')
  const search = async (w, keyword) => {
    await w.find('input[type="search"]').setValue(keyword)
    await w.find('form').trigger('submit')
    await flushPromises()
  }
  const title = (w) => w.find('#explore-results-title')
  let scroll

  beforeEach(() => {
    scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
  })
  afterEach(() => {
    delete Element.prototype.scrollIntoView
  })

  it('검색하면 홈에 머물며 결과를 바꾸고, 결과의 처음으로 화면과 포커스를 옮긴다', async () => {
    const { w, router } = await mountHome()
    expect(scroll).not.toHaveBeenCalled()
    await search(w, '  궁  ')
    expect(router.currentRoute.value.fullPath).toBe('/?keyword=%EA%B6%81')
    expect(getContents).toHaveBeenLastCalledWith({ keyword: '궁', page: 1 }, SIGNAL)
    expect(title(w).text()).toBe('‘궁’ 검색 결과 2곳')
    expect(document.activeElement).toBe(title(w).element)
    expect(scroll).toHaveBeenCalledTimes(1)

    // 같은 검색어로 다시 찾으면 부르지 않고 옮기기만 한다
    await search(w, '궁')
    expect(getContents).toHaveBeenCalledTimes(2)
    expect(scroll).toHaveBeenCalledTimes(2)
  })

  it('지역을 고르면 제목과 목록에 반영하고 화면은 옮기지 않는다', async () => {
    const { w } = await mountHome()
    await selects(w)[0].setValue('11')
    await flushPromises()
    expect(w.find('h2').text()).toBe('서울특별시 둘러보기')
    await selects(w)[1].setValue('11110')
    await flushPromises()
    expect(w.find('h2').text()).toBe('종로구 둘러보기')
    expect(getContents).toHaveBeenLastCalledWith({ sidoCode: '11', sigunguCode: '11110', page: 1 }, SIGNAL)
    expect(scroll).not.toHaveBeenCalled()
  })

  it('더 보기 없이 결과 개수, 정렬, 쪽 이동을 보인다', async () => {
    vi.mocked(getContents).mockResolvedValue({ ...pageOf(browse), totalElements: 30, totalPages: 3 })
    const { w } = await mountHome()
    expect(w.text()).not.toContain('더 보기')
    expect(title(w).text()).toContain('30곳')
    expect(w.find('#explore-sort').exists()).toBe(true)
    expect(w.find('nav[aria-label="결과 쪽 이동"]').exists()).toBe(true)
  })

  it.each([
    [true, '.results__head'],
    [false, '.filters__row'],
  ])('정렬은 좁은 화면(%s)에서만 결과 개수 줄(%s)에 둔다', async (matches, place) => {
    vi.stubGlobal('matchMedia', () => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    try {
      const { w } = await mountHome()
      expect(w.element.querySelector(`${place} #explore-sort`)).not.toBeNull()
      expect(document.querySelectorAll('#explore-sort')).toHaveLength(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('상세에 갔다 뒤로 와도 고른 조건이 그대로다', async () => {
    const { w, router } = await mountHome({ at: '/?source=TOUR&sidoCode=11&contentTypeId=39' })
    await router.push('/places/10')
    await flushPromises()
    expect(getContents).toHaveBeenCalledTimes(1) // 떠나는 화면에서 다시 부르지 않는다
    router.back()
    await flushPromises()
    expect(w.find('h2').text()).toBe('서울특별시 둘러보기')
    expect(w.find('[aria-selected="true"]').text()).toBe('관광공사 정보')
    expect(w.find('[aria-pressed="true"]').text()).toBe('음식점')
  })

  it('로그인 완료 표시는 조건을 바꿔도 남기고, 지워져도 목록을 다시 부르지 않는다', async () => {
    const { w, router } = await mountHome({ at: '/?login=success' })
    expect(router.currentRoute.value.fullPath).toBe('/?login=success')
    expect(getContents).toHaveBeenCalledTimes(1)
    await w.findAll('[role="tab"]').find((t) => t.text() === '관광공사 정보').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ login: 'success', source: 'TOUR' })
    await router.replace({ path: '/', query: { source: 'TOUR' } }) // main.js가 표시를 지운다
    await flushPromises()
    expect(getContents).toHaveBeenCalledTimes(2)
    expect(w.findAll('.content-card')).toHaveLength(2)
  })

  it('불러오다가 화면을 떠나면 요청을 취소한다', async () => {
    vi.mocked(getContents).mockReturnValue(new Promise(() => {}))
    const { router } = await mountHome()
    const { signal } = vi.mocked(getContents).mock.calls.at(-1)[1]
    expect(signal.aborted).toBe(false)
    await router.push('/courses')
    await flushPromises()
    expect(signal.aborted).toBe(true)
  })
})
