import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/payments', () => ({ confirmPayment: vi.fn(), getMyPayments: vi.fn(), getMySettlements: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { useAuthStore } = await import('@/stores/auth')
const { confirmPayment, getMyPayments, getMySettlements } = await import('@/api/payments')
const { default: PaymentResultView } = await import('./PaymentResultView.vue')
const { default: PaymentHistoryView } = await import('./PaymentHistoryView.vue')
const { default: SettlementView } = await import('./SettlementView.vue')

const Blank = { template: '<div />' }
let wrapper = null
let auth = null
const MEMBER = { userId: '7', nickname: '마실', provider: 'KAKAO' }

const PAYMENT = {
  paymentId: '1', orderId: 'masil-1', recruitId: '3', orderName: '성곽길 산책', amount: 10000, status: 'PAID', method: '카드',
  receiptUrl: 'https://dashboard.tosspayments.com/receipt/1', cancelReason: null, approvedAt: '2026-12-22T10:05:00',
  refundedAt: null, createdAt: '2026-12-22T10:00:00',
}
const SUCCESS = '/guides/3/payment/success?paymentType=NORMAL&paymentKey=pk_1&orderId=masil-1&amount=10000'

async function open(url) {
  const pinia = createPinia()
  setActivePinia(pinia)
  auth = useAuthStore()
  auth.user = { ...MEMBER }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/guides/:recruitId/payment/:result(success|fail)', component: PaymentResultView, props: true },
      { path: '/me/payments', component: PaymentHistoryView },
      { path: '/me/settlements', component: SettlementView },
      ...['/me', '/login', '/guides', '/guides/new', '/guides/:recruitId'].map((path) => ({ path, component: Blank })),
    ],
  })
  await router.push(url)
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router }
}
const button = (w, text) => w.findAll('button').find((b) => b.text() === text)
const link = (w, text) => w.findAll('a').find((a) => a.text().startsWith(text))

beforeEach(() => {
  for (const fn of [confirmPayment, getMyPayments, getMySettlements]) vi.mocked(fn).mockReset()
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  auth?.$dispose()
})

describe('결제 결과', () => {
  it('인증이 끝나면 받은 값 그대로 승인을 요청하고 결과를 보여 준다', async () => {
    vi.mocked(confirmPayment).mockResolvedValue(PAYMENT)
    const { w } = await open(SUCCESS)
    expect(confirmPayment).toHaveBeenCalledTimes(1)
    expect(confirmPayment).toHaveBeenCalledWith({ paymentKey: 'pk_1', orderId: 'masil-1', amount: 10000 })
    expect(w.find('h1').text()).toBe('참가비를 결제했어요')
    expect(document.activeElement).toBe(w.find('h1').element)
    expect(w.find('.result__facts').text()).toContain('10,000원')
    expect(link(w, '투어로 돌아가기').attributes('href')).toBe('/guides/3')
    expect(link(w, '영수증 보기').attributes('href')).toBe(PAYMENT.receiptUrl)
  })

  it('결과를 모르면 새로 결제하지 말라고 알리고 같은 요청을 다시 보낸다', async () => {
    vi.mocked(confirmPayment).mockRejectedValueOnce(new ApiError(503, 'PAYMENT_UNAVAILABLE', 'x')).mockResolvedValue(PAYMENT)
    const { w } = await open(SUCCESS)
    expect(w.find('h1').text()).toBe('결제 결과를 아직 확인하지 못했어요')
    expect(w.text()).toContain('새로 결제하지 말고')
    await button(w, '다시 확인').trigger('click')
    await flushPromises()
    expect(vi.mocked(confirmPayment).mock.calls[1]).toEqual(vi.mocked(confirmPayment).mock.calls[0])
    expect(w.find('h1').text()).toBe('참가비를 결제했어요')
  })

  it('거절되면 결제되지 않았다고 알린다', async () => {
    vi.mocked(confirmPayment).mockRejectedValue(new ApiError(409, 'PAYMENT_REJECTED', 'x'))
    const { w } = await open(SUCCESS)
    expect(w.find('h1').text()).toBe('참가비를 결제하지 못했어요')
    expect(w.find('[role="alert"]').text()).toContain('승인되지 않았어요')
    expect(w.find('.result__text').text()).toBe('이번 시도로 결제된 금액은 없어요.')
    expect(button(w, '다시 확인')).toBeUndefined()
  })

  it.each([
    ['다른 계정의 결제이거나 숨긴 투어', 404, 'NOT_FOUND', '결제 결과를 볼 수 없어요', '결제한 계정으로 로그인해'],
    ['금액이 다른 주소', 400, 'INVALID_REQUEST', '결제 정보를 읽지 못했어요', '결제 내역에서 확인해 주세요'],
    ['그 밖의 4xx', 403, 'FORBIDDEN', '결제 결과를 아직 확인하지 못했어요', '이미 결제됐을 수 있으니'],
  ])('%s이면 결제되지 않았다고 단정하지 않고 결제 내역으로 잇는다', async (_name, status, code, title, text) => {
    vi.mocked(confirmPayment).mockRejectedValue(new ApiError(status, code, 'x'))
    const { w } = await open(SUCCESS)
    expect(w.find('h1').text()).toBe(title)
    expect(w.text()).toContain(text)
    expect(w.text()).not.toContain('결제된 금액은 없어요')
    expect(link(w, '결제 내역 보기').attributes('href')).toBe('/me/payments')
  })

  it('승인하는 사이 취소됐으면 환불을 알린다', async () => {
    vi.mocked(confirmPayment).mockResolvedValue({ ...PAYMENT, status: 'REFUNDING' })
    const { w } = await open(SUCCESS)
    expect(w.find('h1').text()).toBe('결제한 참가비를 환불해요')
    expect(w.find('.result__text').text()).toBe('신청이나 투어가 취소돼 낸 참가비를 모두 돌려드려요.')
    expect(link(w, '영수증 보기')).toBeUndefined()
  })

  it('주소가 올바르지 않으면 승인을 요청하지 않는다', async () => {
    const { w } = await open('/guides/3/payment/success?orderId=masil-1&amount=abc')
    expect(confirmPayment).not.toHaveBeenCalled()
    expect(w.find('h1').text()).toBe('결제 정보를 읽지 못했어요')
  })

  it('로그인이 끝났으면 로그인한 뒤 이 주소로 돌아온다', async () => {
    vi.mocked(confirmPayment).mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'))
    const { router } = await open(SUCCESS)
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe(SUCCESS)
  })

  it('확인하는 동안 다른 화면으로 나갔으면 로그인이 끝났어도 로그인 화면으로 데려가지 않는다', async () => {
    let fail
    vi.mocked(confirmPayment).mockReturnValue(new Promise((_r, reject) => (fail = reject)))
    const { router } = await open(SUCCESS)
    await router.push('/guides')
    fail(new ApiError(401, 'UNAUTHORIZED', 'x'))
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/guides')
  })

  it('다른 화면을 받는 중에 로그인이 끝나면 그 이동을 막지 않고, 못 옮겼으면 다시 확인할 수 있다', async () => {
    let fail
    vi.mocked(confirmPayment).mockReturnValueOnce(new Promise((_r, reject) => (fail = reject)))
    const { w, router } = await open(SUCCESS)
    let pass
    const off = router.beforeResolve(() => new Promise((r) => (pass = r)))
    const moving = router.push('/guides')
    await flushPromises()
    fail(new ApiError(401, 'UNAUTHORIZED', 'x'))
    await flushPromises()
    off()
    pass(false)
    await moving
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe(SUCCESS)
    vi.mocked(confirmPayment).mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'))
    await button(w, '다시 확인').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/login')
  })

  describe('로그인이 풀렸을 때', () => {
    /** 답을 직접 주는 승인 요청 */
    const pending = () => {
      const answer = {}
      vi.mocked(confirmPayment).mockReturnValueOnce(new Promise((resolve, reject) => Object.assign(answer, { resolve, reject })))
      return answer
    }
    const user = async (value) => {
      auth.user = value
      await flushPromises()
    }
    const expectHidden = (w) => {
      expect(w.find('h1').text()).toBe('결제 결과')
      expect(w.text()).not.toContain('성곽길 산책')
      expect(w.text()).not.toContain('10,000원')
      expect(link(w, '영수증 보기')).toBeUndefined()
    }

    it('결제 내용과 영수증을 감추고, 새로 결제하지 말라고 알리며, 다시 로그인하면 다시 확인한다', async () => {
      vi.mocked(confirmPayment).mockResolvedValue(PAYMENT)
      const { w } = await open(SUCCESS)
      await user(null)
      expectHidden(w)
      expect(w.find('[role="alert"]').text()).toContain('새로 결제하지 마세요')
      expect(link(w, '로그인하기').attributes('href')).toContain('/login?redirect=/guides/3/payment/success')
      await user({ ...MEMBER })
      expect(confirmPayment).toHaveBeenCalledTimes(2)
      expect(w.find('h1').text()).toBe('참가비를 결제했어요')
      expect(w.find('[role="alert"]').exists()).toBe(false)
    })

    it.each(['응답을 기다리는 중', '결제한 뒤'])('%s에 계정이 바뀌었어도 새로 결제하지 말라고 알린다', async (when) => {
      const answer = pending()
      const { w } = await open(SUCCESS)
      if (when === '결제한 뒤') answer.resolve(PAYMENT)
      await flushPromises()
      auth.signedOutError = new ApiError(401, 'ACCOUNT_CHANGED', 'x')
      await user(null)
      expectHidden(w)
      const text = w.find('[role="alert"]').text()
      expect(text).toContain('다른 계정으로 로그인해')
      expect(text).toContain('이미 결제됐을 수 있으니 새로 결제하지 마세요')
      expect(text).not.toContain('보내지 않았어요') // 승인 요청은 이미 나갔다
      expect(text).not.toContain('다시 해 주세요')
    })

    it('확인하는 동안 풀렸으면 늦은 결과를 버리고, 다시 로그인하면 다시 확인한다', async () => {
      const first = pending()
      const { w } = await open(SUCCESS)
      await user(null)
      expectHidden(w)
      first.resolve(PAYMENT)
      await flushPromises()
      expectHidden(w)
      vi.mocked(confirmPayment).mockResolvedValue(PAYMENT)
      await user({ ...MEMBER })
      expect(confirmPayment).toHaveBeenCalledTimes(2)
      expect(w.find('.result__facts').text()).toContain('10,000원')
    })

    it('응답이 오기 전에 같은 회원으로 돌아왔으면 그 결과를 쓴다', async () => {
      const first = pending()
      const { w } = await open(SUCCESS)
      await user(null)
      await user({ ...MEMBER })
      expect(w.find('h1').text()).toBe('결제를 확인하고 있어요')
      first.resolve(PAYMENT)
      await flushPromises()
      expect(confirmPayment).toHaveBeenCalledTimes(1)
      expect(w.find('h1').text()).toBe('참가비를 결제했어요')
    })

    it('다시 로그인한 뒤 앞 요청의 401이 늦게 와도 로그인 화면으로 보내지 않는다', async () => {
      const first = pending()
      const { w, router } = await open(SUCCESS)
      await user(null)
      await user({ ...MEMBER })
      first.reject(new ApiError(401, 'UNAUTHORIZED', 'x'))
      await flushPromises()
      expect(router.currentRoute.value.path).not.toBe('/login')
      expect(w.find('h1').text()).toBe('결제 결과를 아직 확인하지 못했어요')
      vi.mocked(confirmPayment).mockResolvedValue(PAYMENT)
      await button(w, '다시 확인').trigger('click')
      await flushPromises()
      expect(w.find('h1').text()).toBe('참가비를 결제했어요')
    })

    it('확인하는 동안 다른 회원으로 바뀌었으면 앞 회원의 결과를 버리고 그 회원으로 다시 확인한다', async () => {
      const first = pending()
      const { w } = await open(SUCCESS)
      await user({ ...MEMBER, userId: '9' })
      const second = pending()
      first.resolve(PAYMENT)
      await flushPromises()
      expect(w.text()).not.toContain('성곽길 산책')
      expect(confirmPayment).toHaveBeenCalledTimes(2)
      second.reject(new ApiError(503, 'PAYMENT_UNAVAILABLE', 'x'))
      await flushPromises()
      expect(button(w, '다시 확인')).toBeDefined()
    })

    it('직접 로그아웃하면 안내도 결제 내용도 보이지 않는다', async () => {
      vi.mocked(confirmPayment).mockResolvedValue(PAYMENT)
      const { w } = await open(SUCCESS)
      auth.signedOutHere = true
      await user(null)
      expectHidden(w)
      expect(w.find('[role="alert"]').exists()).toBe(false)
    })

    it('회원 정보가 없는 취소 화면은 그대로 둔다', async () => {
      const { w } = await open('/guides/3/payment/fail?code=PAY_PROCESS_CANCELED')
      await user(null)
      expect(w.find('h1').text()).toBe('결제를 취소했어요')
      expect(confirmPayment).not.toHaveBeenCalled()
    })
  })

  it.each([
    ['PAY_PROCESS_CANCELED', '결제를 취소했어요', false],
    ['REJECT_CARD_COMPANY', '참가비를 결제하지 못했어요', true],
    ['SOMETHING_ELSE', '참가비를 결제하지 못했어요', true],
  ])('실패 주소 %s: 승인을 요청하지 않고, 주소의 문구는 보여 주지 않는다', async (code, title, alert) => {
    const { w } = await open(`/guides/3/payment/fail?code=${code}&message=${encodeURIComponent('여기로 전화하세요')}`)
    expect(confirmPayment).not.toHaveBeenCalled()
    expect(w.find('h1').text()).toBe(title)
    expect(w.find('[role="alert"]').exists()).toBe(alert)
    // 뒤로 가기로 다시 열었을 때는 그사이 결제했을 수 있어, 이번 시도에 대해서만 말한다
    expect(w.find('.result__text').text()).toContain('이번 시도로 결제된 금액은 없어요.')
    expect(w.text()).not.toContain('여기로 전화하세요')
  })
})

describe('결제 내역', () => {
  it('상태, 환불 이유, 영수증을 보여 주고 지워진 투어는 링크하지 않는다', async () => {
    vi.mocked(getMyPayments).mockResolvedValue([
      PAYMENT,
      {
        ...PAYMENT, paymentId: '2', recruitId: null, orderName: '지운 투어', status: 'REFUNDED', receiptUrl: 'javascript:alert(1)',
        cancelReason: '가이드의 모집 취소', refundedAt: '2026-12-22T11:00:00',
      },
    ])
    const { w } = await open('/me/payments')
    const [paid, refunded] = w.findAll('.payment')
    expect(paid.text()).toContain('결제 완료')
    expect(paid.find('h2 a').attributes('href')).toBe('/guides/3')
    expect(paid.find('.payment__receipt').attributes('href')).toBe(PAYMENT.receiptUrl)
    expect(refunded.text()).toContain('환불 이유: 가이드의 모집 취소')
    expect(refunded.text()).toContain('2026.12.22 11:00 환불')
    expect(refunded.find('a').exists()).toBe(false)
    expect(w.find('.history__changing').exists()).toBe(false)
  })

  it('확인 중인 결제가 있으면 다시 읽을 수 있다', async () => {
    vi.mocked(getMyPayments).mockResolvedValueOnce([{ ...PAYMENT, status: 'CONFIRMING', approvedAt: null }]).mockResolvedValue([PAYMENT])
    const { w } = await open('/me/payments')
    expect(w.text()).toContain('결제 확인 중')
    await button(w, '다시 확인').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('결제 완료')
    expect(button(w, '다시 확인')).toBeUndefined()
  })

  it('없으면 투어 목록으로 잇고, 실패하면 다시 시도할 수 있다', async () => {
    vi.mocked(getMyPayments).mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x')).mockResolvedValue([])
    const { w } = await open('/me/payments')
    await button(w, '다시 시도').trigger('click')
    await flushPromises()
    expect(link(w, '동네 투어 보기').attributes('href')).toBe('/guides')
  })
})

describe('정산 내역', () => {
  it('투어마다 금액을 보여 주고 예정과 완료를 나눠 더한다', async () => {
    const row = { recruitId: '3', title: '성곽길 산책', paymentCount: 2, totalAmount: 20000, platformFee: 2000, settlementAmount: 18000 }
    vi.mocked(getMySettlements).mockResolvedValue([
      { ...row, status: 'SCHEDULED', settleDueAt: '2026-12-28T10:00:00', settledAt: null },
      { ...row, recruitId: null, title: '지운 투어', status: 'COMPLETED', settlementAmount: 4500, settleDueAt: '2026-12-20T10:00:00', settledAt: '2026-12-20T11:00:00' },
    ])
    const { w } = await open('/me/settlements')
    expect(w.find('.totals').text()).toMatch(/정산 예정\s*18,000원\s*정산 완료\s*4,500원/)
    const [due, done] = w.findAll('.settlement')
    expect(due.text()).toContain('2026.12.28')
    expect(due.text()).toContain('2,000원')
    expect(due.find('a').attributes('href')).toBe('/guides/3')
    expect(done.text()).toContain('2026.12.20 11:00')
    expect(done.find('a').exists()).toBe(false)
  })

  it('없으면 투어 열기로 잇는다', async () => {
    vi.mocked(getMySettlements).mockResolvedValue([])
    const { w } = await open('/me/settlements')
    expect(link(w, '투어 열기').attributes('href')).toBe('/guides/new')
  })
})

describe.each([
  ['결제 내역', '/me/payments', getMyPayments, [PAYMENT], '10,000원'],
  [
    '정산 내역',
    '/me/settlements',
    getMySettlements,
    [{ recruitId: '3', title: '성곽길 산책', paymentCount: 1, totalAmount: 10000, platformFee: 1000, settlementAmount: 9000, status: 'SCHEDULED', settleDueAt: '2026-12-28T10:00:00', settledAt: null }],
    '9,000원',
  ],
])('%s: 로그인이 풀렸을 때', (name, url, read, list, amount) => {
  it('금액 대신 로그인 안내를 보이고, 다른 회원으로 로그인되면 그 회원의 내용만 보인다', async () => {
    vi.mocked(read).mockResolvedValueOnce(list)
    const { w } = await open(url)
    expect(w.text()).toContain(amount)
    auth.user = null // 세션 만료나 다른 탭의 로그아웃
    await flushPromises()
    expect(w.text()).not.toContain(amount)
    expect(w.text()).not.toContain('성곽길 산책')
    expect(w.find('[role="alert"]').text()).toContain(`로그아웃돼 ${name}을 볼 수 없어요.`)
    expect(link(w, '로그인하기').attributes('href')).toBe(`/login?redirect=${url}`)

    let respond
    vi.mocked(read).mockReturnValueOnce(new Promise((r) => (respond = r)))
    auth.user = { ...MEMBER, userId: '9' }
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(w.text()).not.toContain(amount) // 새로 읽는 동안에도 앞 회원의 것이 보이면 안 된다
    respond([])
    await flushPromises()
    expect(read).toHaveBeenCalledTimes(2)
    expect(w.text()).toContain('아직')
  })

  it('늦게 온 앞 회원의 응답은 버린다', async () => {
    let respond
    vi.mocked(read).mockReturnValueOnce(new Promise((r) => (respond = r))).mockResolvedValue([])
    const { w } = await open(url)
    auth.user = null
    await flushPromises()
    auth.user = { ...MEMBER, userId: '9' }
    await flushPromises()
    respond(list)
    await flushPromises()
    expect(w.text()).not.toContain(amount)
  })

  it('직접 로그아웃하면 안내도 금액도 보이지 않는다', async () => {
    vi.mocked(read).mockResolvedValue(list)
    const { w } = await open(url)
    auth.signedOutHere = true
    auth.user = null
    await flushPromises()
    expect(w.text()).not.toContain('볼 수 없어요')
    expect(w.text()).not.toContain(amount)
  })
})
