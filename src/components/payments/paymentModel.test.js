import { describe, expect, it } from 'vitest'
import { failedPhase, feeStatus, parsePaymentResult, receiptHref, settlementTotals } from './paymentModel'

const NOW = new Date(2026, 11, 22, 12, 0)
const BEFORE = { status: 'OPEN', meetingAt: '2026-12-25T10:00:00', feeAmount: 10000 }
const STARTED = { ...BEFORE, status: 'CLOSED', meetingAt: '2026-12-22T11:00:00' }
const CANCELED = { ...BEFORE, status: 'CANCELED' }
const FREE = { ...BEFORE, feeAmount: 0 }

describe('feeStatus', () => {
  it.each([
    ['승인됐고 주문한 적 없음', BEFORE, 'APPROVED', null, 'UNPAID'],
    ['결제창만 열었음', BEFORE, 'APPROVED', 'READY', 'UNPAID'],
    ['승인되지 않은 결제', BEFORE, 'APPROVED', 'FAILED', 'UNPAID'],
    ['환불받은 뒤 다시 승인됨', BEFORE, 'APPROVED', 'REFUNDED', 'UNPAID'],
    ['마감한 투어도 시작 전이면 결제', { ...BEFORE, status: 'CLOSED' }, 'APPROVED', null, 'UNPAID'],
    ['확인 중', BEFORE, 'APPROVED', 'CONFIRMING', 'CONFIRMING'],
    ['결제함', BEFORE, 'APPROVED', 'PAID', 'PAID'],
    ['투어가 끝나고 정산됨', STARTED, 'APPROVED', 'SETTLED', 'SETTLED'],
    ['결제하지 않고 시작됨', STARTED, 'APPROVED', null, 'MISSED'],
    ['투어 취소로 환불됨', CANCELED, 'APPROVED', 'REFUNDED', 'REFUNDED'],
    ['결제 전에 투어가 취소됨', CANCELED, 'APPROVED', null, ''],
    ['신청 취소로 환불 중', BEFORE, 'CANCELED', 'REFUNDING', 'REFUNDING'],
    ['결제하지 않고 신청 취소', BEFORE, 'CANCELED', 'READY', ''],
    ['다시 신청해 대기 중', BEFORE, 'PENDING', 'REFUNDED', ''],
    ['거절됨', BEFORE, 'REJECTED', null, ''],
    ['무료 투어', FREE, 'APPROVED', null, ''],
  ])('%s', (_name, recruit, status, paymentStatus, expected) => {
    expect(feeStatus(recruit, { status, paymentStatus }, NOW)).toBe(expected)
  })

  it('신청하지 않았으면 빈 문자열', () => {
    expect(feeStatus(BEFORE, null, NOW)).toBe('')
  })
})

describe('parsePaymentResult', () => {
  const query = { paymentType: 'NORMAL', paymentKey: 'pk_1', orderId: 'masil-1', amount: '10000' }

  it('승인 요청에 필요한 값만 읽는다', () => {
    expect(parsePaymentResult(query)).toEqual({ paymentKey: 'pk_1', orderId: 'masil-1', amount: 10000 })
  })

  it.each([{ paymentKey: '' }, { orderId: undefined }, { amount: '1e4' }, { amount: '-1' }, { amount: '' }, { paymentKey: [] }])(
    '%o이면 null',
    (over) => expect(parsePaymentResult({ ...query, ...over })).toBeNull(),
  )
})

it.each([
  [{ status: 0, code: 'TIMEOUT' }, 'unknown'],
  [{ status: 503, code: 'PAYMENT_UNAVAILABLE' }, 'unknown'],
  [{ status: 409, code: 'PAYMENT_IN_PROGRESS' }, 'unknown'],
  [{ status: 409, code: 'PAYMENT_REJECTED' }, 'rejected'],
  [{ status: 409, code: 'PAYMENT_NOT_ALLOWED' }, 'rejected'],
  [{ status: 409, code: 'RECRUIT_NOT_OPEN' }, 'rejected'],
  [{ status: 409, code: 'ALREADY_PAID' }, 'unknown'],
  [{ status: 403, code: 'FORBIDDEN' }, 'unknown'],
  [{ status: 401, code: 'UNAUTHORIZED' }, 'unknown'],
  [{ status: 404, code: 'NOT_FOUND' }, 'missing'],
  [{ status: 400, code: 'INVALID_REQUEST' }, 'invalid'],
  [undefined, 'unknown'],
])('failedPhase(%o)는 %s', (error, expected) => {
  expect(failedPhase(error)).toBe(expected)
})

it('영수증은 https 주소만 링크로 만든다', () => {
  expect(receiptHref('https://dashboard.tosspayments.com/r/1')).toBe('https://dashboard.tosspayments.com/r/1')
  expect(receiptHref('javascript:alert(1)')).toBe('')
  expect(receiptHref(null)).toBe('')
})

it('정산 금액을 예정과 완료로 나눠 더한다', () => {
  const rows = [
    { status: 'SCHEDULED', settlementAmount: 9000 },
    { status: 'SCHEDULED', settlementAmount: 18000 },
    { status: 'COMPLETED', settlementAmount: 4500 },
  ]
  expect(settlementTotals(rows)).toEqual({ SCHEDULED: 27000, COMPLETED: 4500 })
})
