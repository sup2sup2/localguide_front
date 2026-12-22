// 참가비 결제·정산 화면에서 쓰는 순수 함수.
import { isActive } from '@/components/guides/guideModel'

/** 참가비 상태 이름. UNPAID와 MISSED는 결제 기록이 없는 신청을 나타내려고 화면에서 만든 값이다. */
export const FEE_STATUS = {
  UNPAID: '결제 전',
  MISSED: '결제 안 함',
  CONFIRMING: '결제 확인 중',
  PAID: '결제 완료',
  SETTLED: '결제 완료', // 가이드에게 정산됐을 뿐 낸 사람에게는 결제 완료와 같다
  REFUNDING: '환불 중',
  REFUNDED: '환불 완료',
}

export const SETTLEMENT_STATUS = { SCHEDULED: '정산 예정', COMPLETED: '정산 완료' }

/** 냈거나, 낸 돈을 확인하고 있는 상태. 이때는 다시 결제할 수 없다. */
const HELD = ['CONFIRMING', 'PAID', 'SETTLED']

/** 결과를 아직 모르거나 환불이 끝나지 않아 곧 바뀔 상태 */
export function isInProgress(status) {
  return status === 'CONFIRMING' || status === 'REFUNDING'
}

/** "10,000원" */
export function formatWon(amount) {
  return `${(amount || 0).toLocaleString('ko-KR')}원`
}

/**
 * 신청의 참가비 상태(FEE_STATUS의 키). 보여 줄 것이 없으면 빈 문자열.
 * 취소했다가 다시 승인받은 신청은 앞서 환불한 결제가 남아 있어도 새로 내야 한다.
 * @param {{status: string, meetingAt: string, feeAmount: number}} recruit
 * @param {{status: string, paymentStatus: string|null}|null} application
 */
export function feeStatus(recruit, application, now = new Date()) {
  const payment = application?.paymentStatus
  if (application?.status === 'APPROVED') {
    if (HELD.includes(payment)) return payment
    if (recruit.feeAmount > 0 && isActive(recruit, now)) return 'UNPAID'
    if (recruit.feeAmount > 0 && recruit.status !== 'CANCELED') return 'MISSED'
  } else if (application?.status !== 'CANCELED') {
    return ''
  }
  return Object.hasOwn(FEE_STATUS, payment || '') ? payment : ''
}

const first = (v) => {
  const value = Array.isArray(v) ? v[0] : v
  return typeof value === 'string' ? value : ''
}

/**
 * 결제창이 끝나고 주소에 붙어 온 값을 읽는다. 빠졌거나 형식이 틀리면 null.
 * @returns {{paymentKey: string, orderId: string, amount: number}|null}
 */
export function parsePaymentResult(query = {}) {
  const paymentKey = first(query.paymentKey)
  const orderId = first(query.orderId)
  const amount = first(query.amount)
  if (!paymentKey || !orderId || !/^\d{1,9}$/.test(amount)) return null
  return { paymentKey, orderId, amount: Number(amount) }
}

/**
 * 승인 요청이 실패했을 때, 결제됐는지 아직 알 수 없는 오류인지. 이때는 새로 결제하면 안 되고 같은 요청을 다시 보내야 한다.
 * 그 밖의 오류(4xx)는 서버가 결제하지 않았다고 확인한 것이다.
 */
export function isResultUnknown(error) {
  const status = error?.status || 0
  return status === 0 || status >= 500 || error?.code === 'PAYMENT_IN_PROGRESS'
}

/** 영수증 주소. https가 아니면 링크로 만들지 않는다. */
export function receiptHref(url) {
  return typeof url === 'string' && /^https:\/\//i.test(url) ? url : ''
}

/** 정산 예정·완료 금액의 합 */
export function settlementTotals(settlements) {
  const totals = { SCHEDULED: 0, COMPLETED: 0 }
  for (const s of settlements || []) if (Object.hasOwn(totals, s.status)) totals[s.status] += s.settlementAmount
  return totals
}
