import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({
  getMe: vi.fn(),
  checkNickname: vi.fn(),
  updateNickname: vi.fn(),
  getMyCourses: vi.fn(),
  getMyPosts: vi.fn(),
  getMyApplications: vi.fn(),
  getMyRecruits: vi.fn(),
}))
vi.mock('@/api/verification', () => ({ getMyVerification: vi.fn() }))
vi.mock('@/api/admin', () => ({ getAdminUsers: vi.fn(), runTourSync: vi.fn() }))
vi.mock('@/api/auth', () => ({ logout: vi.fn(async () => null), oauthLoginUrl: (p) => `/oauth2/authorization/${p}` }))

const { ApiError } = await import('@/api/http')
const { getMyApplications, getMyCourses, getMyPosts, getMyRecruits } = await import('@/api/users')
const { getMyVerification } = await import('@/api/verification')
const { getAdminUsers } = await import('@/api/admin')
const { logout: apiLogout } = await import('@/api/auth')
const { getAccessToken, setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { default: MyPageView } = await import('./MyPageView.vue')

const Blank = { template: '<div />' }
let wrapper = null

async function mountView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  setAccessToken('tok')
  auth.user = { userId: '7', nickname: '마실', provider: 'GOOGLE' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/me', component: MyPageView },
      { path: '/me/verification', component: Blank },
      { path: '/me/withdraw', component: Blank },
      { path: '/courses/new', component: Blank },
      { path: '/courses/:courseId', component: Blank },
      { path: '/posts/new', component: Blank },
      { path: '/posts/:postId', component: Blank },
      ...['/guides/new', '/guides/:recruitId', '/me/payments', '/me/settlements'].map((path) => ({ path, component: Blank })),
      { path: '/admin', component: Blank },
    ],
  })
  await router.push('/me')
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router, auth }
}

beforeEach(() => {
  vi.mocked(getMyVerification).mockReset().mockResolvedValue({
    verified: true,
    regionCode: '11110',
    sidoName: '서울',
    sigunguName: '종로구',
    verifiedAt: '2026-12-01T10:00:00',
    expiresAt: '2099-03-01T10:00:00',
    expired: false,
  })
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
  ])
  vi.mocked(getMyPosts).mockReset().mockResolvedValue([
    { postId: '1', title: '북촌 골목 노트', hidden: true, createdAt: '2026-12-19T09:00:00' },
  ])
  vi.mocked(getMyApplications).mockReset().mockResolvedValue([])
  vi.mocked(getMyRecruits).mockReset().mockResolvedValue([])
  vi.mocked(apiLogout).mockClear()
  vi.mocked(getAdminUsers).mockReset().mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'x'))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useAuthStore().$dispose()
  setAccessToken(null)
})

describe('MyPageView', () => {
  it('프로필, 인증, 코스, 글을 보여 준다', async () => {
    const { w } = await mountView()
    expect(w.text()).toContain('마실')
    expect(w.text()).toContain('Google 계정')
    expect(w.text()).toContain('서울 종로구 현지인')

    const course = w.find('.course')
    expect(course.attributes('href')).toBe('/courses/5')
    expect(course.text()).toContain('부암동 아침 산책')
    expect(course.find('.course__route').text()).toBe('부암동 주민센터에서 → 능금나무길 빵집까지')
    expect(course.text()).toContain('경유지 2곳')
    expect(course.text()).toContain('35분')

    const post = w.find('.post')
    expect(post.text()).toContain('북촌 골목 노트')
    expect(post.text()).toContain('2026.12.19')
    expect(post.text()).toContain('숨김')
    expect(post.find('a').attributes('href')).toMatch(/^\/posts\/\d+$/)
  })

  it('신청한 투어: 결제할 것이 있으면 결제로 잇고, 취소된 투어는 그렇게 알린다', async () => {
    const base = {
      applicationId: '1', recruitId: '3', title: '성곽길 산책', regionName: '서울특별시 종로구', meetingAt: '2099-12-25T10:00:00',
      feeAmount: 10000, recruitStatus: 'OPEN', status: 'APPROVED', paymentStatus: null, createdAt: '2026-12-21T11:00:00',
    }
    vi.mocked(getMyApplications).mockResolvedValue([
      base,
      { ...base, applicationId: '2', recruitId: '4', paymentStatus: 'PAID' },
      { ...base, applicationId: '3', recruitId: '5', recruitStatus: 'CANCELED', paymentStatus: 'REFUNDED' },
    ])
    const { w } = await mountView()
    const section = w.find('section[aria-labelledby="applications-title"]')
    expect(section.find('a[href="/me/payments"]').exists()).toBe(true)
    const rows = section.findAll('.post')
    expect(rows[0].text()).toContain('결제 전')
    expect(rows[0].find('a[aria-label="성곽길 산책 참가비 결제하러 가기"]').attributes('href')).toBe('/guides/3')
    expect(rows[1].text()).toContain('결제 완료')
    expect(rows[1].text()).not.toContain('결제하러 가기')
    expect(rows[2].text()).toContain('취소된 투어')
    expect(rows[2].text()).toContain('환불 완료')
  })

  it('내가 연 투어: 확정 인원과 상태를 보여 주고 정산 내역으로 잇는다', async () => {
    vi.mocked(getMyRecruits).mockResolvedValue([
      { recruitId: '3', title: '성곽길 산책', meetingAt: '2099-12-25T10:00:00', maxParticipants: 4, approvedCount: 1, feeAmount: 10000, status: 'CLOSED', hidden: false },
    ])
    const { w } = await mountView()
    const section = w.find('section[aria-labelledby="recruits-title"]')
    expect(section.find('.post').text()).toContain('4명 중 1명 확정')
    expect(section.find('.post').text()).toContain('마감')
    expect(section.find('.post a').attributes('href')).toBe('/guides/3')
    expect(section.find('a[href="/me/settlements"]').exists()).toBe(true)
  })

  it('한 구역이 실패해도 나머지는 보인다', async () => {
    vi.mocked(getMyCourses).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w } = await mountView()
    const coursesSection = w.find('section[aria-labelledby="courses-title"]')
    expect(coursesSection.find('[role="alert"]').exists()).toBe(true)
    expect(w.find('.post').exists()).toBe(true)
    expect(w.text()).toContain('서울 종로구 현지인')

    vi.mocked(getMyCourses).mockResolvedValue([])
    await coursesSection.find('.error-notice button').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('아직 만든 산책 코스가 없어요')
    expect(w.find('a[href="/courses/new"]').exists()).toBe(true)
  })

  it('인증하지 않았으면 인증하러 가기 버튼을 보인다', async () => {
    vi.mocked(getMyVerification).mockResolvedValue({
      verified: false, regionCode: null, sidoName: null, sigunguName: null, verifiedAt: null, expiresAt: null, expired: null,
    })
    const { w } = await mountView()
    const link = w.find('a[href="/me/verification"]')
    expect(link.text()).toBe('인증하러 가기')
  })

  it('만료됐으면 끝났다고 알리고 인증하러 가기 버튼을 보인다', async () => {
    vi.mocked(getMyVerification).mockResolvedValue({
      verified: false, regionCode: '11110', sidoName: '서울', sigunguName: '종로구',
      verifiedAt: '2026-01-01T10:00:00', expiresAt: '2026-04-01T10:00:00', expired: true,
    })
    const { w } = await mountView()
    expect(w.text()).toContain('서울 종로구 인증이 끝났어요')
    expect(w.find('a[href="/me/verification"]').text()).toBe('인증하러 가기')
  })

  it('글이 없으면 짧은 안내만 보인다', async () => {
    vi.mocked(getMyPosts).mockResolvedValue([])
    const { w } = await mountView()
    expect(w.text()).toContain('아직 쓴 글이 없어요')
  })

  it('로그아웃하면 세션을 비우고 홈으로 간다', async () => {
    const { w, router, auth } = await mountView()
    const button = w.findAll('button').find((b) => b.text() === '로그아웃')
    await button.trigger('click')
    await flushPromises()
    expect(apiLogout).toHaveBeenCalledWith('7')
    expect(getAccessToken()).toBe(null)
    expect(auth.isLoggedIn).toBe(false)
    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  it('관리자일 때만 관리자 화면 링크를 보인다', async () => {
    vi.mocked(getAdminUsers).mockResolvedValue({ content: [], totalElements: 0, totalPages: 0 })
    const { w } = await mountView()
    expect(w.find('a[href="/admin"]').exists()).toBe(true)
  })

  it.each([
    ['관리자가 아니면', new ApiError(403, 'FORBIDDEN', 'x')],
    ['확인에 실패하면', new ApiError(0, 'NETWORK_ERROR', 'x')],
  ])('%s 관리자 화면 링크를 숨기고 나머지는 그대로 보인다', async (_name, error) => {
    vi.mocked(getAdminUsers).mockRejectedValue(error)
    const { w } = await mountView()
    expect(w.find('a[href="/admin"]').exists()).toBe(false)
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })

  it('회원 탈퇴 링크가 있다', async () => {
    const { w } = await mountView()
    expect(w.find('a[href="/me/withdraw"]').text()).toBe('회원 탈퇴')
  })
})
