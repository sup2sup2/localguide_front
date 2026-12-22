import { http } from './http'

// 서버가 토스의 응답을 30초까지 기다린다. 화면이 먼저 끊으면 결제됐는데도 결과를 모르게 된다.
const CONFIRM_TIMEOUT = 45000

/**
 * @typedef {'READY'|'CONFIRMING'|'PAID'|'SETTLED'|'FAILED'|'REFUNDING'|'REFUNDED'} PaymentStatus
 *
 * @typedef {Object} PaymentOrder 토스 결제창을 여는 데 필요한 값
 * @property {string} orderId
 * @property {string} orderName
 * @property {number} amount
 * @property {string} clientKey 브라우저에 공개되는 키
 *
 * @typedef {Object} Payment
 * @property {string} paymentId
 * @property {string} orderId
 * @property {string|null} recruitId 투어가 지워졌으면 null
 * @property {string} orderName 결제할 때의 투어 제목
 * @property {number} amount
 * @property {PaymentStatus} status
 * @property {string|null} method
 * @property {string|null} receiptUrl
 * @property {string|null} cancelReason
 * @property {string|null} approvedAt
 * @property {string|null} refundedAt
 * @property {string} createdAt
 *
 * @typedef {Object} Settlement 투어 하나로 받는 정산
 * @property {string|null} recruitId 투어가 지워졌으면 null
 * @property {string} title
 * @property {number} paymentCount
 * @property {number} totalAmount
 * @property {number} platformFee
 * @property {number} settlementAmount
 * @property {'SCHEDULED'|'COMPLETED'} status
 * @property {string} settleDueAt
 * @property {string|null} settledAt
 */

/** 승인된 내 신청의 주문을 만든다. 결제하지 않은 주문이 있으면 그대로 돌려준다. @returns {Promise<PaymentOrder>} */
export function createPaymentOrder(applicationId) {
  return http.post('/payments', { applicationId })
}

/**
 * 결제 승인. 결제창이 돌려준 값을 그대로 보낸다. 같은 값을 여러 번 보내도 한 번만 결제된다.
 * @param {{paymentKey: string, orderId: string, amount: number}} body
 * @returns {Promise<Payment>}
 */
export function confirmPayment(body) {
  return http.post('/payments/confirm', body, { timeout: CONFIRM_TIMEOUT })
}

/** 내 결제 내역(최신순). 결제창만 열었거나 승인되지 않은 주문은 빠진다. @returns {Promise<Payment[]>} */
export function getMyPayments() {
  return http.get('/users/me/payments')
}

/** 내 투어로 받는 정산 내역. 환불한 결제는 빠진다. @returns {Promise<Settlement[]>} */
export function getMySettlements() {
  return http.get('/users/me/settlements')
}
