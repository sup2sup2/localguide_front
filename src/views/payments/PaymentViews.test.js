import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/payments', () => ({ confirmPayment: vi.fn(), getMyPayments: vi.fn(), getMySettlements: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { confirmPayment, getMyPayments, getMySettlements } = await import('@/api/payments')
const { default: PaymentResultView } = await import('./PaymentResultView.vue')
const { default: PaymentHistoryView } = await import('./PaymentHistoryView.vue')
const { default: SettlementView } = await import('./SettlementView.vue')

const Blank = { template: '<div />' }
let wrapper = null

const PAYMENT = {
  paymentId: '1', orderId: 'masil-1', recruitId: '3', orderName: '성곽길 산책', amount: 10000, status: 'PAID', method: '카드',
  receiptUrl: 'https://dashboard.tosspayments.com/receipt/1', cancelReason: null, approvedAt: '2026-12-22T10:05:00',
  refundedAt: null, createdAt: '2026-12-22T10:00:00',
}
const SUCCESS = '/guides/3/payment/success?paymentType=NORMAL&paymentKey=pk_1&orderId=masil-1&amount=10000'

async function open(url) {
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
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [router] }, attachTo: document.body })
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
    expect(button(w, '다시 확인')).toBeUndefined()
  })

  it('승인하는 사이 취소됐으면 환불을 알린다', async () => {
    vi.mocked(confirmPayment).mockResolvedValue({ ...PAYMENT, status: 'REFUNDING' })
    const { w } = await open(SUCCESS)
    expect(w.find('h1').text()).toBe('결제한 참가비를 환불해요')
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

  it.each([
    ['PAY_PROCESS_CANCELED', '결제를 취소했어요', false],
    ['REJECT_CARD_COMPANY', '참가비를 결제하지 못했어요', true],
    ['SOMETHING_ELSE', '참가비를 결제하지 못했어요', true],
  ])('실패 주소 %s: 승인을 요청하지 않고, 주소의 문구는 보여 주지 않는다', async (code, title, alert) => {
    const { w } = await open(`/guides/3/payment/fail?code=${code}&message=${encodeURIComponent('여기로 전화하세요')}`)
    expect(confirmPayment).not.toHaveBeenCalled()
    expect(w.find('h1').text()).toBe(title)
    expect(w.find('[role="alert"]').exists()).toBe(alert)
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
