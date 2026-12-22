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

const { ApiError } = await import('@/api/http')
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

function item(source, id, title, extra = {}) {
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
    ...extra,
  }
}

function pageOf(content) {
  return { content, page: 1, size: 12, totalElements: content.length, totalPages: content.length ? 1 : 0 }
}

let notes = []
let browse = []

async function mountHome({ loggedIn = false } = {}) {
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
  await router.push('/')
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router, auth }
}

beforeEach(() => {
  clearRegionCache()
  sessionStorage.clear()
  notes = [item('LOCAL', 1, '해 질 녘 북촌'), item('LOCAL', 2, '사직단 국숫집'), item('LOCAL', 3, '시인의 언덕'), item('LOCAL', 4, '넷째 노트')]
  browse = [item('TOUR', 10, '경복궁'), item('LOCAL', 11, '서촌 칼국수')]
  vi.mocked(getContents)
    .mockReset()
    .mockImplementation(async (params) =>
      params.source === 'LOCAL' && params.sort === 'latest' ? pageOf(notes) : pageOf(browse),
    )
  vi.mocked(getSido).mockReset().mockResolvedValue([{ sidoCode: '11', sidoName: '서울특별시' }])
  vi.mocked(getSigungu).mockReset().mockResolvedValue([{ sigunguCode: '11110', sigunguName: '종로구' }])
  vi.mocked(getMyCourses).mockReset().mockResolvedValue([
    {
      courseId: '5',
      title: '부암동 아침 산책',
      departureName: '부암동 주민센터',
      arrivalName: '능금나무길 빵집',
      stopCount: 2,
      totalDurationSec: 2100,
      createdAt: '2026-12-20T09:00:00',
    },
    {
      courseId: '4',
      title: '예전 코스',
      departureName: 'a',
      arrivalName: 'b',
      stopCount: 0,
      totalDurationSec: null,
      createdAt: '2026-12-01T09:00:00',
    },
  ])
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

describe('HomeView 코스 카드', () => {
  it('비로그인이면 코스 만들기 안내를 보이고 내 코스를 부르지 않는다', async () => {
    const { w } = await mountHome()
    const card = w.find('.course-card')
    expect(card.find('h2').text()).toBe('나만의 산책 코스')
    expect(card.find('a').attributes('href')).toBe('/courses/new')
    expect(card.find('a').text()).toBe('코스 만들기')
    expect(getMyCourses).not.toHaveBeenCalled()
  })

  it('로그인했고 코스가 있으면 가장 최근 코스를 보인다', async () => {
    const { w } = await mountHome({ loggedIn: true })
    const card = w.find('.course-card')
    expect(card.find('h2').text()).toBe('최근에 만든 내 코스')
    const link = card.find('.course-card__name a')
    expect(link.text()).toBe('부암동 아침 산책')
    expect(link.attributes('href')).toBe('/courses/5')
    expect(card.text()).toContain('부암동 주민센터에서 능금나무길 빵집까지')
    expect(card.find('.course-card__meta').text()).toBe('경유지 2곳, 약 35분')
    expect(card.text()).not.toContain('예전 코스')
    // 실제 경유지 데이터가 없으므로 번호 목록은 그리지 않는다
    expect(card.find('ol').exists()).toBe(false)
  })

  it('로그인했어도 코스가 없거나 불러오지 못하면 안내 카드를 보인다', async () => {
    vi.mocked(getMyCourses).mockResolvedValue([])
    const { w } = await mountHome({ loggedIn: true })
    expect(w.find('.course-card h2').text()).toBe('나만의 산책 코스')
    wrapper.unmount()

    vi.mocked(getMyCourses).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const again = await mountHome({ loggedIn: true })
    expect(again.w.find('.course-card h2').text()).toBe('나만의 산책 코스')
  })

  it('출발·도착 중 있는 값만으로 문장을 만들고, 둘 다 없으면 줄을 숨긴다', async () => {
    const base = { courseId: '9', title: '코스', stopCount: 1, totalDurationSec: 600, createdAt: '2026-12-20T09:00:00' }
    const cases = [
      [{ departureName: '부암동', arrivalName: '' }, '부암동에서 출발'],
      [{ departureName: null, arrivalName: '빵집' }, '빵집에 도착'],
      [{ departureName: '', arrivalName: null }, null],
    ]
    for (const [names, expected] of cases) {
      vi.mocked(getMyCourses).mockResolvedValue([{ ...base, ...names }])
      const { w } = await mountHome({ loggedIn: true })
      const route = w.find('.course-card__route')
      if (expected) expect(route.text()).toBe(expected)
      else expect(route.exists()).toBe(false)
      expect(w.find('.course-card').text()).not.toMatch(/에서\s*까지|null|undefined/)
      wrapper.unmount()
      wrapper = null
      useAuthStore().$dispose()
      setAccessToken(null)
    }
  })

  it('로그아웃하면 안내 카드로 바뀐다', async () => {
    const { w, auth } = await mountHome({ loggedIn: true })
    auth.user = null
    await flushPromises()
    expect(w.find('.course-card h2').text()).toBe('나만의 산책 코스')
  })
})

describe('HomeView 현지인 노트', () => {
  it('최신 노트 3개를 상세로 가는 카드로 보인다', async () => {
    const { w } = await mountHome()
    expect(getContents).toHaveBeenCalledWith({ source: 'LOCAL', sort: 'latest' })
    const section = w.find('section.notes')
    expect(section.find('h2').text()).toBe('현지인이 쓴 산책 노트')
    const cards = section.findAll('.note')
    expect(cards.map((c) => c.find('h3').text())).toEqual(['해 질 녘 북촌', '사직단 국숫집', '시인의 언덕'])
    expect(cards[0].find('.note__meta').text()).toBe('서울특별시 종로구, 좋아요 4')
    expect(section.findAll('.notes__grid a').map((a) => a.attributes('href'))).toEqual(['/posts/1', '/posts/2', '/posts/3'])
    expect(section.find('.section-head a').attributes('href')).toBe('/explore?source=LOCAL')
  })

  it('노트가 없으면 구역을 숨긴다', async () => {
    notes = []
    const { w } = await mountHome()
    expect(w.find('section.notes').exists()).toBe(false)
    expect(w.text()).not.toContain('현지인이 쓴 산책 노트')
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
    expect(getContents).toHaveBeenLastCalledWith({ sidoCode: '11', page: 1 })

    await selects()[1].setValue('11110')
    await flushPromises()
    expect(w.find('#browse-title').text()).toBe('종로구 둘러보기')
    expect(getContents).toHaveBeenLastCalledWith({ sidoCode: '11', sigunguCode: '11110', page: 1 })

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
    expect(getContents).toHaveBeenLastCalledWith({ source: 'TOUR', page: 1 })

    await w.findAll('[aria-label="유형"] button').find((b) => b.text() === '음식점').trigger('click')
    await flushPromises()
    expect(getContents).toHaveBeenLastCalledWith({ source: 'TOUR', contentTypeId: 39, page: 1 })

    const more = w.findAll('a').find((a) => a.text() === '더 보기')
    expect(more.attributes('href')).toBe('/explore?source=TOUR&contentTypeId=39')
  })

  it('결과가 없으면 유형을 바꿔 보라고 안내한다', async () => {
    browse = []
    const { w } = await mountHome()
    expect(w.find('#home-browse-results').text()).toContain('이 조건에 맞는 곳이 없어요. 유형을 전체로 바꿔 보세요.')
    expect(w.findAll('a').some((a) => a.text() === '더 보기')).toBe(false)
  })
})
