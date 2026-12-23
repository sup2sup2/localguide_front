// 토스페이먼츠 결제창(JavaScript SDK v2). 카드 정보는 토스 화면에서만 입력하고 우리 화면과 서버를 거치지 않는다.
import { ApiError } from '@/api/http'

// 결제할 때만 쓰므로 묶어 두지 않고 토스 주소에서 받는다
const SDK_URL = 'https://js.tosspayments.com/v2/standard'

const CANCEL_CODES = ['USER_CANCEL', 'PAY_PROCESS_CANCELED', 'PAYMENT_REQUEST_ABORTED']

let loading = null
/** 지금 떠 있는 결제창 */
let current = null
/** 여는 순번. 새로 열거나 닫으면 올라가, 그 전에 SDK를 기다리던 결제창은 열리지 않는다 */
let turn = 0

/** 결제할 때 한 번만 받는다. 실패하면 다음에 다시 받는다. */
function loadSdk() {
  if (window.TossPayments) return Promise.resolve(window.TossPayments)
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      loading = null
      script.remove()
      reject(new ApiError(0, 'PAYMENT_WINDOW_FAILED', '토스 SDK를 받지 못했습니다.'))
    }
    script.src = SDK_URL
    script.onload = () => (window.TossPayments ? resolve(window.TossPayments) : fail())
    script.onerror = fail
    document.head.append(script)
  })
  return loading
}

/** 구매자가 스스로 그만둔 것인지 */
export function isWindowCanceled(code) {
  return CANCEL_CODES.includes(code)
}

/**
 * 결제창을 연다. 인증이 끝나면 토스가 결과 화면(/guides/:recruitId/payment/success, fail)으로 보낸다.
 * PC에서는 화면 위에 뜨고, 휴대폰에서는 토스 화면으로 옮겨 간다.
 * @param {import('@/api/payments').PaymentOrder} order
 * @param {string} recruitId
 * @returns {Promise<boolean>} 구매자가 창을 닫거나, 열기 전에 closePaymentWindow를 부르면 false. 열지 못하면 ApiError를 던진다.
 */
export async function openPaymentWindow(order, recruitId) {
  const mine = ++turn
  const TossPayments = await loadSdk()
  if (mine !== turn) return false
  const base = `${window.location.origin}/guides/${encodeURIComponent(recruitId)}/payment`
  let payment = null
  try {
    // 카드를 저장해 두지 않으므로 회원을 구분하는 값은 넘기지 않는다
    payment = TossPayments(order.clientKey).payment({ customerKey: TossPayments.ANONYMOUS })
    current = payment
    await payment.requestPayment({
      method: 'CARD',
      amount: { currency: 'KRW', value: order.amount },
      orderId: order.orderId,
      orderName: order.orderName,
      successUrl: `${base}/success`,
      failUrl: `${base}/fail`,
    })
    return true
  } catch (e) {
    if (isWindowCanceled(e?.code)) return false
    throw new ApiError(0, 'PAYMENT_WINDOW_FAILED', e?.message || '결제창을 열지 못했습니다.', e)
  } finally {
    if (current === payment) current = null // 그사이 새로 연 창은 그대로 둔다
  }
}

/** 떠 있거나 열리는 중인 결제창을 닫는다. 기다리던 openPaymentWindow는 false로 끝난다. */
export function closePaymentWindow() {
  turn += 1
  const payment = current
  current = null
  payment?.destroy?.()
}
