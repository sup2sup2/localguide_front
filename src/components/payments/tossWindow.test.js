import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ORDER = { orderId: 'masil-1', orderName: '성곽길 산책', amount: 10000, clientKey: 'test_ck_x' }
let requestPayment
let destroy
let create

/** 스크립트를 넣는 순간 onload나 onerror를 부른다 */
function fakeScript(onAppend) {
  return vi.spyOn(document.head, 'append').mockImplementation((script) => queueMicrotask(() => onAppend(script)))
}

beforeEach(() => {
  vi.resetModules()
  requestPayment = vi.fn(async () => {})
  destroy = vi.fn()
  create = vi.fn(() => ({ payment: vi.fn(() => ({ requestPayment, destroy })) }))
  create.ANONYMOUS = '@@ANONYMOUS'
})

afterEach(() => {
  vi.restoreAllMocks()
  delete window.TossPayments
})

const load = () => import('./tossWindow')

describe('openPaymentWindow', () => {
  it('서버가 준 주문 값으로 열고, 투어의 결과 화면으로 돌아오게 한다', async () => {
    const append = fakeScript((s) => {
      window.TossPayments = create
      s.onload()
    })
    const { openPaymentWindow } = await load()
    expect(await openPaymentWindow(ORDER, '3')).toBe(true)
    expect(append.mock.calls[0][0].src).toBe('https://js.tosspayments.com/v2/standard')
    expect(create).toHaveBeenCalledWith('test_ck_x')
    expect(requestPayment).toHaveBeenCalledWith({
      method: 'CARD',
      amount: { currency: 'KRW', value: 10000 },
      orderId: 'masil-1',
      orderName: '성곽길 산책',
      successUrl: `${window.location.origin}/guides/3/payment/success`,
      failUrl: `${window.location.origin}/guides/3/payment/fail`,
    })
    await openPaymentWindow(ORDER, '3')
    expect(append).toHaveBeenCalledTimes(1)
  })

  it('구매자가 닫으면 false, 그 밖의 오류는 던진다', async () => {
    window.TossPayments = create
    const { openPaymentWindow } = await load()
    requestPayment.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'USER_CANCEL' }))
    expect(await openPaymentWindow(ORDER, '3')).toBe(false)
    requestPayment.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'INVALID_CLIENT_KEY' }))
    await expect(openPaymentWindow(ORDER, '3')).rejects.toMatchObject({ code: 'PAYMENT_WINDOW_FAILED' })
  })

  it('스크립트를 받지 못하면 알리고, 다음에 다시 받는다', async () => {
    const append = fakeScript((s) => s.onerror())
    const { openPaymentWindow } = await load()
    await expect(openPaymentWindow(ORDER, '3')).rejects.toMatchObject({ code: 'PAYMENT_WINDOW_FAILED' })
    append.mockImplementation((s) =>
      queueMicrotask(() => {
        window.TossPayments = create
        s.onload()
      }),
    )
    expect(await openPaymentWindow(ORDER, '3')).toBe(true)
  })

  it('떠 있는 창만 닫는다', async () => {
    window.TossPayments = create
    const { openPaymentWindow, closePaymentWindow } = await load()
    closePaymentWindow()
    expect(destroy).not.toHaveBeenCalled()
    let abort
    requestPayment.mockReturnValueOnce(new Promise((_, reject) => (abort = reject)))
    destroy.mockImplementation(() => abort(Object.assign(new Error('x'), { code: 'PAYMENT_REQUEST_ABORTED' })))
    const opened = openPaymentWindow(ORDER, '3')
    await Promise.resolve()
    closePaymentWindow()
    expect(await opened).toBe(false)
  })
})
