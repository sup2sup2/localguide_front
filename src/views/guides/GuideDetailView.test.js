import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/http', async (importOriginal) => ({ ...(await importOriginal()), refreshAccessToken: vi.fn() }))
vi.mock('@/api/users', () => ({ getMe: vi.fn() }))
vi.mock('@/api/auth', () => ({ logout: vi.fn(async () => null), oauthLoginUrl: (p) => p }))
vi.mock('@/api/chat', () => ({ openDirectRoom: vi.fn() }))
vi.mock('@/api/payments', () => ({ createPaymentOrder: vi.fn() }))
vi.mock('@/components/payments/tossWindow', () => ({ openPaymentWindow: vi.fn(), closePaymentWindow: vi.fn() }))
vi.mock('@/api/guideRecruits', () => ({
  getGuideRecruit: vi.fn(),
  closeGuideRecruit: vi.fn(),
  cancelGuideRecruit: vi.fn(),
  applyGuideRecruit: vi.fn(),
  cancelMyApplication: vi.fn(),
  getGuideApplications: vi.fn(),
  approveApplication: vi.fn(),
  rejectApplication: vi.fn(),
}))

const { ApiError, refreshAccessToken } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { openDirectRoom } = await import('@/api/chat')
const api = await import('@/api/guideRecruits')
const { createPaymentOrder } = await import('@/api/payments')
const { openPaymentWindow, closePaymentWindow } = await import('@/components/payments/tossWindow')
const { setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { useChatStore } = await import('@/stores/chat')
const { default: GuideDetailView } = await import('./GuideDetailView.vue')

const Blank = { template: '<div />' }
const MapStub = { name: 'MapView', props: ['markers', 'polyline', 'height', 'label'], template: '<div role="region" :aria-label="label"></div>' }
let wrapper = null

const RECRUIT = {
  recruitId: '3', guideId: '20', nickname: '부암동주민', editable: false, hidden: false, regionCode: '11110',
  regionName: '서울특별시 종로구', title: '성곽길 산책', description: '첫 줄\n둘째 줄', meetingAt: '2099-12-25T10:00:00',
  meetingPlace: '창의문 앞', maxParticipants: 4, approvedCount: 1, feeAmount: 10000, status: 'OPEN', course: null,
  myApplication: null, createdAt: '2026-12-21T10:00:00', updatedAt: '2026-12-21T10:00:00',
}
const COURSE = {
  courseId: '5', title: '부암동 아침 산책', departure: { name: '주민센터', lat: 37.592, lng: 126.963 },
  arrival: { name: '빵집', lat: 37.596, lng: 126.958 }, travelMode: 'CAR', totalDistanceM: 1600, totalDurationSec: 2100, routePolyline: [[126.963, 37.592]], stops: [],
}
const application = (over) => ({
  applicationId: '1', userId: '9', nickname: '산책가', message: '둘이 가요', status: 'PENDING', paymentStatus: null,
  createdAt: '2026-12-21T11:00:00', ...over,
})

beforeAll(() => {
  const proto = window.HTMLDialogElement.prototype
  proto.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  proto.close = function close() {
    this.removeAttribute('open')
    setTimeout(() => this.dispatchEvent(new Event('close')))
  }
})

async function mountView(over = {}, { loggedIn = true } = {}) {
  vi.mocked(api.getGuideRecruit).mockResolvedValue({ ...RECRUIT, ...over })
  const pinia = createPinia()
  setActivePinia(pinia)
  if (loggedIn) {
    setAccessToken('tok')
    vi.mocked(refreshAccessToken).mockResolvedValue({ userId: '9', accessToken: 'tok' })
    vi.mocked(getMe).mockResolvedValue({ userId: '9', nickname: '산책가', provider: 'KAKAO' })
  } else {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['/login', '/guides', '/guides/:recruitId/edit', '/chat', '/chat/:roomId', '/courses/:courseId', '/me/payments']
      .map((path) => ({ path, component: Blank }))
      .concat({ path: '/guides/:recruitId', component: GuideDetailView, props: true }),
  })
  await router.push('/guides/3')
  wrapper = mount({ template: '<RouterView />' }, {
    global: { plugins: [pinia, router], stubs: { MapView: MapStub } },
    attachTo: document.body,
  })
  await flushPromises()
  return { w: wrapper, router }
}

const button = (w, text) => w.findAll('button').find((b) => b.text() === text)
async function click(w, text) {
  await button(w, text).trigger('click')
  await flushPromises()
}

beforeEach(() => {
  for (const fn of Object.values(api)) vi.mocked(fn).mockReset()
  for (const fn of [openDirectRoom, createPaymentOrder, openPaymentWindow, closePaymentWindow]) vi.mocked(fn).mockReset()
  vi.mocked(api.getGuideApplications).mockResolvedValue([])
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  setAccessToken(null)
})

describe('투어 상세', () => {
  it('"투어 목록으로"는 보던 쪽의 목록으로 간다', async () => {
    const before = window.history.state
    window.history.replaceState({ back: '/guides?page=2' }, '')
    try {
      const { w, router } = await mountView()
      const go = vi.spyOn(router, 'go').mockImplementation(() => {})
      await click(w, '투어 목록으로')
      expect(go.mock.calls).toEqual([[-1]])
    } finally {
      window.history.replaceState(before, '')
    }
  })

  it('비회원: 내용과 코스를 보고, 신청과 문의는 로그인으로 잇는다', async () => {
    const { w } = await mountView({ course: COURSE }, { loggedIn: false })
    expect(w.find('h1').text()).toBe('성곽길 산책')
    expect(w.find('.facts').text()).toContain('2099.12.25 (금) 10:00')
    expect(w.find('.facts').text()).toContain('4명 중 1명 확정')
    expect(w.find('.guide-course').text()).toContain('1.6km, 자동차 약 35분')
    expect(w.find('.guide-course h2').text()).toBe('함께 둘러볼 코스')
    expect(w.findAll('a[href="/login?redirect=/guides/3"]').map((a) => a.text())).toEqual(['로그인하고 신청하기', '로그인하고 문의하기'])
    expect(button(w, '투어 취소')).toBeUndefined()
    expect(api.getGuideRecruit).toHaveBeenCalledTimes(1)
    expect(document.title).toBe('성곽길 산책 | Masil')
  })

  it.each([
    [404, 'NOT_FOUND'],
    [400, 'INVALID_REQUEST'],
  ])('%i %s이면 찾는 글이 없다고 안내한다', async (status, code) => {
    const mounted = mountView()
    vi.mocked(api.getGuideRecruit).mockReset().mockRejectedValue(new ApiError(status, code, 'x'))
    const { w } = await mounted
    expect(w.find('h1').text()).toBe('찾는 투어가 없어요')
  })

  it('로그아웃하면 다시 읽고 내 신청 상태를 보이지 않는다', async () => {
    const { w } = await mountView({ myApplication: application() })
    expect(w.text()).toContain('승인을 기다리고 있어요')
    vi.mocked(api.getGuideRecruit).mockResolvedValue(RECRUIT)
    await useAuthStore().logout()
    await flushPromises()
    expect(w.text()).not.toContain('승인을 기다리고 있어요')
    expect(w.text()).toContain('로그인하고 신청하기')
  })
})

describe('참여 신청', () => {
  it('한마디와 함께 신청하면 다시 읽어 대기 상태를 보인다', async () => {
    const { w } = await mountView()
    vi.mocked(api.applyGuideRecruit).mockResolvedValue(application())
    vi.mocked(api.getGuideRecruit).mockResolvedValue({ ...RECRUIT, myApplication: application() })
    await w.find('textarea').setValue('  둘이 가요 ')
    await w.find('.apply__form').trigger('submit')
    await flushPromises()
    expect(api.applyGuideRecruit).toHaveBeenCalledWith('3', { message: '둘이 가요' })
    expect(w.find('.apply__state').text()).toContain('승인을 기다리고 있어요')
    expect(w.find('.apply [role="status"]').text()).toBe('참여를 신청했어요.')
  })

  it('한마디 없이도 신청하고, 500자를 넘으면 보내지 않는다', async () => {
    const { w } = await mountView()
    vi.mocked(api.applyGuideRecruit).mockResolvedValue(application())
    await w.find('textarea').setValue('가'.repeat(501))
    await w.find('.apply__form').trigger('submit')
    expect(api.applyGuideRecruit).not.toHaveBeenCalled()
    expect(w.find('.apply__error').text()).toContain('500자')
    await w.find('textarea').setValue('')
    await w.find('.apply__form').trigger('submit')
    await flushPromises()
    expect(api.applyGuideRecruit).toHaveBeenCalledWith('3', {})
  })

  it('그사이 정원이 찼으면 알리고 지금 상태를 다시 읽는다', async () => {
    const { w } = await mountView()
    vi.mocked(api.applyGuideRecruit).mockRejectedValue(new ApiError(409, 'RECRUIT_FULL', 'x'))
    vi.mocked(api.getGuideRecruit).mockResolvedValue({ ...RECRUIT, approvedCount: 4 })
    await w.find('.apply__form').trigger('submit')
    await flushPromises()
    expect(w.find('.apply [role="alert"]').text()).toContain('정원이 가득 찼어요.')
    expect(w.find('.apply__form').exists()).toBe(false)
  })

  it.each([
    ['정원이 참', { approvedCount: 4 }, '정원이 가득 찼어요'],
    ['마감', { status: 'CLOSED' }, '모집이 마감된 투어예요'],
    ['취소', { status: 'CANCELED' }, '가이드가 취소한 투어예요'],
    ['투어가 지남', { status: 'CLOSED', meetingAt: '2020-01-01T10:00:00' }, '투어 일시가 지났어요'],
    ['거절됨', { myApplication: application({ status: 'REJECTED' }) }, '다시 신청할 수 없어요'],
  ])('%s: 신청 칸 대신 이유를 보인다', async (_name, over, text) => {
    const { w } = await mountView(over)
    expect(w.find('.apply__form').exists()).toBe(false)
    expect(w.find('.apply__state').text()).toContain(text)
    expect(button(w, '신청 취소')).toBeUndefined()
  })

  it('스스로 취소한 신청은 다시 신청할 수 있다', async () => {
    const { w } = await mountView({ myApplication: application({ status: 'CANCELED' }) })
    expect(w.find('.apply__form').exists()).toBe(true)
  })

  it('승인된 신청은 환불을 알리고 확인한 뒤 취소한다', async () => {
    const { w } = await mountView({ myApplication: application({ status: 'APPROVED' }) })
    expect(w.find('.apply a[href="/chat"]').exists()).toBe(true)
    vi.mocked(api.cancelMyApplication).mockResolvedValue(null)
    vi.mocked(api.getGuideRecruit).mockResolvedValue({ ...RECRUIT, myApplication: application({ status: 'CANCELED' }) })
    await click(w, '신청 취소')
    expect(w.find('.apply dialog').text()).toContain('모두 환불돼요')
    expect(api.cancelMyApplication).not.toHaveBeenCalled()
    await click(w, '신청 취소하기')
    expect(api.cancelMyApplication).toHaveBeenCalledWith('3')
    expect(w.find('.apply dialog').attributes('open')).toBeUndefined()
    expect(w.find('.apply__form').exists()).toBe(true)
  })

  it('가이드에게 문의하면 이 투어의 1:1 대화방으로 간다', async () => {
    vi.mocked(openDirectRoom).mockResolvedValue({ roomId: '77' })
    const { w, router } = await mountView()
    await click(w, '가이드에게 문의하기')
    expect(openDirectRoom).toHaveBeenCalledWith({ targetUserId: '20', recruitId: '3' })
    expect(router.currentRoute.value.path).toBe('/chat/77')
    expect(useChatStore().roomById('77')).toBeTruthy()
  })
})

describe('로그인 상태가 바뀐 뒤', () => {
  const login = () => {
    setAccessToken('tok')
    useAuthStore().user = { userId: '9', nickname: '산책가', provider: 'KAKAO' }
    return flushPromises()
  }

  it('처음부터 읽지 못하면 다시 시도와 함께 투어 목록으로 가는 길을 보인다', async () => {
    vi.mocked(api.getGuideRecruit).mockReset()
    const { w } = await mountView()
    vi.mocked(api.getGuideRecruit).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await w.vm.$router.push('/guides/4')
    await flushPromises()
    expect(button(w, '다시 시도')).toBeDefined()
    await click(w, '투어 목록으로')
    expect(w.vm.$router.currentRoute.value.fullPath).toBe('/guides')
  })

  it('다시 로그인했는데 읽지 못하면 신청 칸을 보이지 않고, 다시 시도하면 내 신청을 보인다', async () => {
    const { w } = await mountView({}, { loggedIn: false })
    vi.mocked(api.getGuideRecruit).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await login()
    expect(w.find('h1').text()).toBe('성곽길 산책')
    expect(w.find('.apply__form').exists()).toBe(false)
    expect(w.find('.apply__state').text()).toContain('확인하지 못했어요')

    vi.mocked(api.getGuideRecruit).mockResolvedValue({ ...RECRUIT, myApplication: application() })
    await w.find('.guide__stale button').trigger('click')
    await flushPromises()
    expect(w.find('.guide__stale').exists()).toBe(false)
    expect(w.find('.apply__state').text()).toContain('승인을 기다리고 있어요')
  })

  it('쓰던 글이 있으면 읽지 못해도 글을 두고 보내기만 막는다', async () => {
    const { w } = await mountView()
    await w.find('textarea').setValue('둘이 가요')
    setAccessToken(null)
    await flushPromises()
    vi.mocked(api.getGuideRecruit).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await login()
    expect(w.find('textarea').element.value).toBe('둘이 가요')
    expect(button(w, '참여 신청하기').attributes('disabled')).toBeDefined()
    await w.find('.apply__form').trigger('submit')
    expect(api.applyGuideRecruit).not.toHaveBeenCalled()
  })

  it('신청한 뒤 로그아웃하면 신청 알림을 지우고, 신청하는 중에 로그아웃하면 알리지 않는다', async () => {
    const { w } = await mountView()
    const status = () => w.find('.apply [role="status"]').text()
    vi.mocked(api.applyGuideRecruit).mockResolvedValue(application())
    await w.find('.apply__form').trigger('submit')
    await flushPromises()
    expect(status()).toBe('참여를 신청했어요.')
    await useAuthStore().logout()
    await flushPromises()
    expect(status()).toBe('')

    await login()
    let finish
    vi.mocked(api.applyGuideRecruit).mockReturnValue(new Promise((resolve) => (finish = resolve)))
    await w.find('.apply__form').trigger('submit')
    await useAuthStore().logout()
    finish(application())
    await flushPromises()
    expect(status()).toBe('')
  })
})

describe('참가비', () => {
  const ORDER = { orderId: 'masil-1', orderName: '성곽길 산책', amount: 10000, clientKey: 'test_ck_x' }
  const approved = (over) => ({ myApplication: application({ status: 'APPROVED', ...over }) })
  const PAY = '참가비 10,000원 결제하기'

  it('승인되면 주문을 만들어 결제창을 연다. 창이 떠 있는 동안에는 다시 누를 수 없다', async () => {
    vi.mocked(createPaymentOrder).mockResolvedValue(ORDER)
    let finish
    vi.mocked(openPaymentWindow).mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { w } = await mountView(approved())
    await click(w, PAY)
    expect(createPaymentOrder).toHaveBeenCalledWith('1')
    expect(openPaymentWindow).toHaveBeenCalledWith(ORDER, '3')
    expect(button(w, PAY).attributes('disabled')).toBeDefined()
    finish(false)
    await flushPromises()
    expect(w.find('.fee').text()).toContain('결제를 취소했어요')
    expect(button(w, PAY).attributes('disabled')).toBeUndefined()
  })

  it('승인 전이거나 무료면 결제 버튼이 없다', async () => {
    const { w } = await mountView({ myApplication: application() })
    expect(w.find('.fee').exists()).toBe(false)
    w.unmount()
    const free = await mountView({ ...approved(), feeAmount: 0 })
    expect(free.w.find('.fee').exists()).toBe(false)
  })

  it('이미 결제했다는 응답이면 다시 읽어 결제한 상태를 보인다', async () => {
    vi.mocked(createPaymentOrder).mockRejectedValue(new ApiError(409, 'ALREADY_PAID', 'x'))
    const { w } = await mountView(approved())
    vi.mocked(api.getGuideRecruit).mockResolvedValue({ ...RECRUIT, ...approved({ paymentStatus: 'PAID' }) })
    await click(w, PAY)
    expect(openPaymentWindow).not.toHaveBeenCalled()
    expect(button(w, PAY)).toBeUndefined()
    expect(w.find('.fee').text()).toContain('참가비 10,000원을 결제했어요')
    expect(w.find('.fee a[href="/me/payments"]').exists()).toBe(true)
  })

  it('결과를 확인하는 중이면 결제 버튼 대신 다시 확인을 보인다', async () => {
    const { w } = await mountView(approved({ paymentStatus: 'CONFIRMING' }))
    expect(button(w, PAY)).toBeUndefined()
    vi.mocked(api.getGuideRecruit).mockResolvedValue({ ...RECRUIT, ...approved({ paymentStatus: 'PAID' }) })
    await click(w, '결제 상태 다시 확인')
    expect(w.find('.fee').text()).toContain('결제했어요')
  })

  it('신청을 취소하면 환불 상태와 함께 다시 신청할 수 있다', async () => {
    const { w } = await mountView({ myApplication: application({ status: 'CANCELED', paymentStatus: 'REFUNDING' }) })
    expect(w.find('.fee').text()).toContain('환불하고 있어요')
    expect(w.find('.apply__form').exists()).toBe(true)
  })

  it('화면을 떠나면 결제창을 닫고, 그 뒤에 온 주문으로는 열지 않는다', async () => {
    let order
    vi.mocked(createPaymentOrder).mockReturnValue(new Promise((resolve) => (order = resolve)))
    const { w, router } = await mountView(approved())
    await click(w, PAY)
    await router.push('/guides')
    await flushPromises()
    expect(closePaymentWindow).toHaveBeenCalled()
    order(ORDER)
    await flushPromises()
    expect(openPaymentWindow).not.toHaveBeenCalled()
  })

  it('뒤로 가기로 되살아난 화면은 버튼을 풀고 다시 읽는다', async () => {
    vi.mocked(createPaymentOrder).mockResolvedValue(ORDER)
    vi.mocked(openPaymentWindow).mockReturnValue(new Promise(() => {}))
    const { w } = await mountView(approved())
    await click(w, PAY)
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await flushPromises()
    expect(button(w, PAY).attributes('disabled')).toBeUndefined()
    expect(api.getGuideRecruit).toHaveBeenCalledTimes(2)
  })

  it('가이드는 승인한 신청자가 결제했는지 본다', async () => {
    vi.mocked(api.getGuideApplications).mockResolvedValue([
      application({ status: 'APPROVED', paymentStatus: 'PAID' }),
      application({ applicationId: '2', status: 'APPROVED' }),
      application({ applicationId: '3' }),
    ])
    const { w } = await mountView({ editable: true, guideId: '9' })
    const heads = w.findAll('.applicant__head').map((h) => h.text())
    expect(heads[0]).toContain('결제 완료')
    expect(heads[1]).toContain('결제 전')
    expect(heads[2]).not.toContain('결제')
  })
})

describe('글쓴이', () => {
  const OWN = { editable: true, guideId: '9' }

  it.each([
    ['모집 중', { status: 'OPEN' }, true],
    ['마감했지만 투어 전', { status: 'CLOSED' }, true],
    ['이미 시작한 투어', { status: 'CLOSED', meetingAt: '2020-12-25T10:00:00' }, false],
    ['취소한 투어', { status: 'CANCELED' }, false],
  ])('%s: 고칠 수 있을 때만 수정 버튼을 보인다', async (_name, over, shown) => {
    const { w } = await mountView({ ...OWN, ...over })
    expect(w.find('a[href="/guides/3/edit"]').exists()).toBe(shown)
  })

  it('신청 칸 대신 신청자 목록을 보고 승인한다', async () => {
    vi.mocked(api.getGuideApplications).mockResolvedValue([application(), application({ applicationId: '2', nickname: '이웃', message: null, status: 'CANCELED' })])
    vi.mocked(api.approveApplication).mockResolvedValue(application({ status: 'APPROVED' }))
    const { w } = await mountView(OWN)
    expect(w.find('.apply').exists()).toBe(false)
    expect(w.find('#applicants-title').text()).toContain('승인 대기 1명')
    expect(w.findAll('.applicant__actions')).toHaveLength(1)
    vi.mocked(api.getGuideRecruit).mockResolvedValue({ ...RECRUIT, ...OWN, approvedCount: 2 })
    await w.find('button[aria-label="산책가님 승인"]').trigger('click')
    await flushPromises()
    expect(api.approveApplication).toHaveBeenCalledWith('1')
    expect(w.find('.applicant__status').text()).toBe('승인됨')
    expect(w.find('.facts').text()).toContain('4명 중 2명 확정')
    expect(api.getGuideApplications).toHaveBeenCalledTimes(1)
  })

  it('거절은 확인한 뒤 보낸다', async () => {
    vi.mocked(api.getGuideApplications).mockResolvedValue([application()])
    vi.mocked(api.rejectApplication).mockResolvedValue(application({ status: 'REJECTED' }))
    const { w } = await mountView(OWN)
    await w.find('button[aria-label="산책가님 거절"]').trigger('click')
    expect(api.rejectApplication).not.toHaveBeenCalled()
    await click(w, '거절하기')
    expect(api.rejectApplication).toHaveBeenCalledWith('1')
    expect(w.find('.applicant__status').text()).toBe('거절됨')
  })

  it('정원이 차면 승인만 막고, 신청자가 그사이 취소했으면 목록을 다시 읽는다', async () => {
    vi.mocked(api.getGuideApplications).mockResolvedValue([application()])
    const { w } = await mountView({ ...OWN, approvedCount: 4 })
    expect(w.find('button[aria-label="산책가님 승인"]').attributes('disabled')).toBeDefined()
    vi.mocked(api.rejectApplication).mockRejectedValue(new ApiError(409, 'APPLICATION_NOT_PENDING', 'x'))
    vi.mocked(api.getGuideApplications).mockResolvedValue([application({ status: 'CANCELED' })])
    await w.find('button[aria-label="산책가님 거절"]').trigger('click')
    await click(w, '거절하기')
    expect(w.find('.applicants [role="alert"]').text()).toContain('신청자가 취소한 신청')
    expect(w.find('.applicant__status').text()).toBe('신청 취소')
  })

  it('확인한 뒤 마감하고, 마감해도 받은 신청은 처리할 수 있다', async () => {
    vi.mocked(api.getGuideApplications).mockResolvedValue([application()])
    vi.mocked(api.closeGuideRecruit).mockResolvedValue({ ...RECRUIT, ...OWN, status: 'CLOSED' })
    const { w } = await mountView(OWN)
    await click(w, '모집 마감')
    expect(api.closeGuideRecruit).not.toHaveBeenCalled()
    await click(w, '마감하기')
    expect(w.find('.guide__kind').text()).toContain('마감')
    expect(button(w, '모집 마감')).toBeUndefined()
    expect(button(w, '투어 취소')).toBeDefined()
    expect(w.findAll('.applicant__actions')).toHaveLength(1)
  })

  it('취소하면 수정·마감·취소·승인 버튼이 모두 사라진다', async () => {
    vi.mocked(api.getGuideApplications).mockResolvedValue([application()])
    vi.mocked(api.cancelGuideRecruit).mockResolvedValue({ ...RECRUIT, ...OWN, status: 'CANCELED' })
    const { w } = await mountView(OWN)
    await click(w, '투어 취소')
    expect(w.text()).toContain('받은 참가비는 모두 환불해요')
    await click(w, '투어 취소하기')
    expect(w.find('.guide__kind').text()).toContain('취소됨')
    expect(w.find('.guide__owner').findAll('a, button')).toHaveLength(0)
    expect(w.findAll('.applicant__actions')).toHaveLength(0)
    expect(w.find('#applicants-title').text()).toBe('신청자')
  })
})

describe('신청 글을 쓰다가 로그아웃', () => {
  async function signOut() {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
    await useAuthStore().logout()
  }

  it('다시 읽는 동안에도 읽은 뒤에도 글이 남고, 같은 계정으로 다시 로그인하면 신청할 수 있다', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { w, router } = await mountView()
    await w.find('textarea').setValue('둘이 가요')
    let respond
    vi.mocked(api.getGuideRecruit).mockReturnValueOnce(new Promise((r) => (respond = r)))
    await signOut()
    await flushPromises()
    expect(w.find('textarea').element.value).toBe('둘이 가요')
    respond(RECRUIT)
    await flushPromises()
    expect(w.find('textarea').element.value).toBe('둘이 가요')
    expect(w.find('.apply__form [role="alert"]').text()).toContain('로그아웃')
    expect(w.find('.apply__form button[type="submit"]').attributes('disabled')).toBeDefined()
    await w.find('.apply__form').trigger('submit')
    expect(api.applyGuideRecruit).not.toHaveBeenCalled()
    await router.push('/login')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/guides/3')

    vi.mocked(refreshAccessToken).mockImplementation(async () => {
      setAccessToken('tok2')
      return { userId: '9', accessToken: 'tok2' }
    })
    vi.mocked(api.applyGuideRecruit).mockResolvedValue(application())
    await click(w, '로그인 다시 확인')
    await w.find('.apply__form').trigger('submit')
    await flushPromises()
    expect(api.applyGuideRecruit).toHaveBeenCalledWith('3', { message: '둘이 가요' })
    confirm.mockRestore()
  })

  it('보내다가 계정이 바뀐 것을 알아도 글과 이유가 남고, 쓰던 글이 없으면 로그인 버튼으로 바뀐다', async () => {
    const { w } = await mountView()
    await w.find('textarea').setValue('둘이 가요')
    vi.mocked(api.applyGuideRecruit).mockImplementation(async () => {
      setAccessToken(null)
      throw new ApiError(401, 'ACCOUNT_CHANGED', 'x')
    })
    await w.find('.apply__form').trigger('submit')
    await flushPromises()
    expect(w.find('textarea').element.value).toBe('둘이 가요')
    expect(w.find('.apply__form [role="alert"]').text()).toContain('다른 계정')
    wrapper.unmount()
    const { w: empty } = await mountView()
    await signOut()
    await flushPromises()
    expect(empty.find('textarea').exists()).toBe(false)
    expect(empty.text()).toContain('로그인하고 신청하기')
  })

  it('다시 읽는 동안에도 앞 회원의 신청 상태와 관리 버튼은 보이지 않는다', async () => {
    const { w } = await mountView({ myApplication: application() })
    vi.mocked(api.getGuideRecruit).mockReturnValueOnce(new Promise(() => {}))
    await signOut()
    await flushPromises()
    expect(w.text()).not.toContain('승인을 기다리고 있어요')
  })
})

/** 다음 화면의 파일을 받는 중에 멈춘 이동. finish(false)면 받지 못해 이 화면에 남는다 */
function holdLeaving(router, path) {
  let finish
  router.beforeResolve((to) => (to.path === path ? new Promise((r) => (finish = r)) : true))
  return { leaving: router.push(path), finish: (ok) => finish(ok) }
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

describe('문의하는 중에 나가기', () => {
  async function inquiring() {
    const request = deferred()
    vi.mocked(openDirectRoom).mockReturnValue(request.promise)
    const mounted = await mountView()
    await click(mounted.w, '가이드에게 문의하기')
    return { ...mounted, request }
  }

  it('다른 화면으로 갔으면 늦은 응답이 채팅방으로 데려가지 않고, 방은 목록에 남긴다', async () => {
    const { router, request } = await inquiring()
    await router.push('/guides')
    request.resolve({ roomId: '77' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/guides')
    expect(useChatStore().roomById('77')).toBeTruthy()
  })

  it('다음 화면을 받는 동안에도 옮기지 않고, 받지 못해 남았으면 다시 문의할 수 있다', async () => {
    const { w, router, request } = await inquiring()
    const { leaving, finish } = holdLeaving(router, '/guides')
    await flushPromises()
    request.resolve({ roomId: '77' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/guides/3')
    finish(false)
    await leaving
    await click(w, '가이드에게 문의하기')
    expect(router.currentRoute.value.path).toBe('/chat/77')
  })

  it('그사이 로그아웃했으면 로그인 화면으로 데려가지 않고, 앞 회원의 방을 목록에 넣지 않는다', async () => {
    const { router, request } = await inquiring()
    setAccessToken(null)
    await flushPromises()
    request.resolve({ roomId: '77', unreadCount: 2 })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/guides/3')
    expect(useChatStore().rooms).toEqual([])
    expect(useChatStore().unreadTotal).toBe(0)
  })

  it('나가기 확인 창에서 머무르면 하던 문의가 이어진다', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const request = deferred()
    vi.mocked(openDirectRoom).mockReturnValue(request.promise)
    const { w, router } = await mountView()
    await w.find('textarea').setValue('둘이 가요')
    await click(w, '가이드에게 문의하기')
    setAccessToken(null)
    await flushPromises()
    await router.push('/guides')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/guides/3')
    confirm.mockReturnValue(true)
    vi.mocked(refreshAccessToken).mockImplementation(async () => {
      setAccessToken('tok2')
      return { userId: '9', accessToken: 'tok2' }
    })
    await click(w, '로그인 다시 확인')
    request.resolve({ roomId: '77' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat/77')
    confirm.mockRestore()
  })
})

describe('결제창을 여는 중에 나가기', () => {
  const APPROVED = { myApplication: application({ status: 'APPROVED', paymentStatus: 'UNPAID' }) }

  it('다음 화면을 받는 동안에도 결제창을 닫고 늦은 주문으로 열지 않는다. 남았으면 다시 결제할 수 있다', async () => {
    const order = deferred()
    vi.mocked(createPaymentOrder).mockReturnValueOnce(order.promise)
    const { w, router } = await mountView(APPROVED)
    await click(w, '참가비 10,000원 결제하기')
    const { leaving, finish } = holdLeaving(router, '/guides')
    await flushPromises()
    expect(closePaymentWindow).toHaveBeenCalledTimes(1)
    order.resolve({ orderId: 'masil-1' })
    await flushPromises()
    expect(openPaymentWindow).not.toHaveBeenCalled()
    finish(false)
    await leaving
    vi.mocked(createPaymentOrder).mockResolvedValue({ orderId: 'masil-1' })
    vi.mocked(openPaymentWindow).mockResolvedValue(true)
    await click(w, '참가비 10,000원 결제하기')
    expect(openPaymentWindow).toHaveBeenCalledWith({ orderId: 'masil-1' }, '3')
  })
})

describe('앞 회원의 알림과 확인 창', () => {
  const OWN = { editable: true, guideId: '9' }
  const notice = (w) => w.find('.guide > [role="status"]').text()
  const guideDialog = (w) => w.find('.guide > dialog')

  it('처리한 뒤 로그아웃하면 결과 알림과 오류를 지운다', async () => {
    const { w } = await mountView(OWN)
    vi.mocked(api.closeGuideRecruit).mockResolvedValue({ ...RECRUIT, ...OWN, status: 'CLOSED' })
    await click(w, '모집 마감')
    await click(w, '마감하기')
    expect(notice(w)).toBe('모집을 마감했어요.')
    vi.mocked(api.cancelGuideRecruit).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await useAuthStore().logout()
    await flushPromises()
    expect(notice(w)).toBe('')
  })

  it('실패한 뒤 로그아웃하면 오류를 지운다', async () => {
    const { w } = await mountView(OWN)
    vi.mocked(api.closeGuideRecruit).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await click(w, '모집 마감')
    await click(w, '마감하기')
    expect(w.find('.guide__error').exists()).toBe(true)
    await useAuthStore().logout()
    await flushPromises()
    expect(w.find('.guide__error').exists()).toBe(false)
  })

  it('요청하는 중에 로그아웃하면 확인 창이 닫히고 알리지 않는다', async () => {
    const request = deferred()
    vi.mocked(api.closeGuideRecruit).mockReturnValue(request.promise)
    const { w } = await mountView(OWN)
    await click(w, '모집 마감')
    await click(w, '마감하기')
    expect(guideDialog(w).element.open).toBe(true)
    await useAuthStore().logout()
    await flushPromises()
    expect(guideDialog(w).element.open).toBe(false)
    request.resolve({ ...RECRUIT, status: 'CLOSED' })
    await flushPromises()
    expect(notice(w)).toBe('')
  })

  it.each([
    ['마감', OWN, '모집 마감', '마감하기', 'closeGuideRecruit'],
    ['신청', {}, '신청하기', null, 'applyGuideRecruit'],
  ])('%s을 기다리다 로그아웃한 뒤 온 오류는 보이지 않는다', async (_name, over, open, confirm, request) => {
    const answer = deferred()
    vi.mocked(api[request]).mockReturnValue(answer.promise)
    const { w } = await mountView(over)
    if (confirm) {
      await click(w, open)
      await click(w, confirm)
    } else {
      await w.find('.apply__form').trigger('submit')
    }
    expect(api[request]).toHaveBeenCalled()
    await useAuthStore().logout()
    await flushPromises()
    answer.reject(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await flushPromises()
    expect(w.text()).not.toContain('서버에 문제가 생겼어요')
  })

  it.each([
    ['세션 만료', 'UNAUTHORIZED', '로그인'],
    ['계정 변경', 'ACCOUNT_CHANGED', '다른 계정'],
  ])('%s로 실패하면 그 이유는 남는다', async (_name, code, text) => {
    const { w } = await mountView(OWN)
    vi.mocked(api.closeGuideRecruit).mockImplementation(async () => {
      setAccessToken(null)
      throw new ApiError(401, code, 'x')
    })
    await click(w, '모집 마감')
    await click(w, '마감하기')
    expect(guideDialog(w).element.open).toBe(false)
    expect(w.find('.guide__error').text()).toContain(text)
  })

  it('다른 투어로 옮기면 앞 투어의 늦은 오류를 보이지 않는다', async () => {
    const request = deferred()
    vi.mocked(api.closeGuideRecruit).mockReturnValue(request.promise)
    const { w, router } = await mountView(OWN)
    await click(w, '모집 마감')
    await click(w, '마감하기')
    await router.push('/guides/4')
    await flushPromises()
    request.reject(new ApiError(409, 'RECRUIT_NOT_OPEN', 'x'))
    await flushPromises()
    expect(w.find('.guide__error').exists()).toBe(false)
    expect(guideDialog(w).element.open).toBe(false)
    expect(vi.mocked(api.getGuideRecruit).mock.calls.map((c) => c[0])).toEqual(['3', '4'])
  })

  it('신청 칸의 오류와 신청 취소 창도 로그아웃하면 사라진다', async () => {
    const { w } = await mountView({ myApplication: application() })
    vi.mocked(openDirectRoom).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await click(w, '가이드에게 문의하기')
    expect(w.find('.apply').text()).toContain('서버에 문제가 생겼어요')
    await click(w, '신청 취소')
    expect(w.find('.apply dialog').element.open).toBe(true)
    await useAuthStore().logout()
    await flushPromises()
    expect(w.find('.apply').text()).not.toContain('서버에 문제가 생겼어요')
    expect(w.find('.apply dialog').element.open).toBe(false)
  })
})

describe('보내다가 로그인이 풀려 누른 구역이 사라졌을 때', () => {
  const PAY = '참가비 10,000원 결제하기'
  const approved = { myApplication: application({ status: 'APPROVED' }) }
  const side = (w) => w.find('.guide__side')
  const REASON = '로그인이 필요해요'

  /** 구역마다 여는 값, 누르기, 보내는 요청 */
  const CASES = [
    ['승인', { editable: true, guideId: '9' }, (w) => w.find('button[aria-label="산책가님 승인"]').trigger('click'), api.approveApplication],
    [
      '거절',
      { editable: true, guideId: '9' },
      async (w) => {
        await w.find('button[aria-label="산책가님 거절"]').trigger('click')
        await click(w, '거절하기')
      },
      api.rejectApplication,
    ],
    ['결제하기', approved, (w) => button(w, PAY).trigger('click'), createPaymentOrder],
  ]

  /** 요청을 보내 둔다. 로그아웃된 뒤에는 앞 회원의 신청과 권한이 없는 투어를 읽는다 */
  async function sending(over, press, request) {
    const answer = deferred()
    vi.mocked(api.getGuideApplications).mockResolvedValue([application()])
    vi.mocked(request).mockReturnValue(answer.promise)
    const mounted = await mountView(over)
    await press(mounted.w)
    await flushPromises()
    expect(request).toHaveBeenCalledTimes(1)
    vi.mocked(api.getGuideRecruit).mockResolvedValue(RECRUIT)
    return { ...mounted, answer }
  }
  const login = () => {
    setAccessToken('tok')
    useAuthStore().user = { userId: '9', nickname: '산책가', provider: 'KAKAO' }
    return flushPromises()
  }

  it.each(CASES)('%s: 세션이 끝난 이유를 그 자리에 보이고, 다시 로그인하면 지운다', async (_name, over, press, request) => {
    const { w, answer } = await sending(over, press, request)
    setAccessToken(null)
    answer.reject(new ApiError(401, 'UNAUTHORIZED', 'x'))
    await flushPromises()
    expect(side(w).find('[role="alert"]').text()).toContain(REASON)
    expect(side(w).text()).toContain('로그인하고 신청하기')
    await login()
    expect(side(w).find('[role="alert"]').exists()).toBe(false)
  })

  it.each(CASES)('%s: 직접 로그아웃했거나, 다시 로그인한 뒤거나, 다른 오류면 보이지 않는다', async (_name, over, press, request) => {
    const { w, answer } = await sending(over, press, request)
    await useAuthStore().logout()
    answer.reject(new ApiError(401, 'SESSION_ENDED', 'x'))
    await flushPromises()
    expect(side(w).find('[role="alert"]').exists()).toBe(false)
    w.unmount()

    vi.mocked(request).mockClear()
    const again = await sending(over, press, request)
    setAccessToken(null)
    await flushPromises()
    await login()
    again.answer.reject(new ApiError(401, 'UNAUTHORIZED', 'x'))
    await flushPromises()
    expect(side(again.w).find('[role="alert"]').exists()).toBe(false)
    again.w.unmount()

    vi.mocked(request).mockClear()
    const other = await sending(over, press, request)
    setAccessToken(null)
    await flushPromises()
    other.answer.reject(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await flushPromises()
    expect(side(other.w).find('[role="alert"]').exists()).toBe(false)
  })

  it.each(CASES)('%s: 다른 투어로 옮긴 뒤 온 이유는 보이지 않는다', async (_name, over, press, request) => {
    const { w, router, answer } = await sending(over, press, request)
    await router.push('/guides/4')
    setAccessToken(null)
    await flushPromises()
    answer.reject(new ApiError(401, 'UNAUTHORIZED', 'x'))
    await flushPromises()
    expect(side(w).find('[role="alert"]').exists()).toBe(false)
  })

  it('요청하지 않은 채 세션이 끝나면 오류를 보이지 않는다', async () => {
    const { w } = await mountView(approved)
    vi.mocked(api.getGuideRecruit).mockResolvedValue(RECRUIT)
    setAccessToken(null)
    await flushPromises()
    expect(side(w).text()).toContain('로그인하고 신청하기')
    expect(side(w).find('[role="alert"]').exists()).toBe(false)
  })
})
