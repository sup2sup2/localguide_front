// 서버는 한국 시각을 시간대 없이 준다. 기기의 시간대가 달라도 "지금"과 "오늘"을 한국 시각으로 판단하는지 확인한다.
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatRoomTime } from '@/components/chat/chatUtils'
import SpotUsage from '@/components/contents/SpotUsage.vue'
import { nextHour, toInputValue } from '@/components/courses/courseModel'
import { emptyGuideForm, hasStarted, isActive, latestMeeting, validateGuide } from '@/components/guides/guideModel'
import { daysLeft } from '@/components/mypage/verification'
import { feeStatus } from '@/components/payments/paymentModel'

const zone = process.env.TZ

describe.each(['Asia/Seoul', 'UTC', 'America/New_York', 'Pacific/Auckland'])('기기 시간대 %s', (tz) => {
  beforeEach(() => {
    process.env.TZ = tz
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-22T15:30:00Z')) // 한국 12월 23일 00:30
  })
  afterEach(() => {
    vi.useRealTimers()
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  it('투어가 시작했는지와 참가비를 낼 수 있는지', () => {
    const past = { status: 'OPEN', feeAmount: 1000, meetingAt: '2026-12-23T00:29:00' }
    const soon = { ...past, meetingAt: '2026-12-23T00:31:00' }
    expect([hasStarted(past), hasStarted(soon)]).toEqual([true, false])
    expect([isActive(past), isActive(soon)]).toEqual([false, true])
    const approved = { status: 'APPROVED', paymentStatus: null }
    expect([feeStatus(past, approved), feeStatus(soon, approved)]).toEqual(['MISSED', 'UNPAID'])
  })

  it('고를 수 있는 투어 일시', () => {
    const at = (meetingAt) => validateGuide({ ...emptyGuideForm(), meetingAt }).meetingAt
    expect(at('2026-12-23T00:29')).toBe('지금보다 뒤의 시각을 골라 주세요.')
    expect(at('2026-12-23T00:31')).toBeUndefined()
    expect(at('2027-12-23T00:30')).toBeUndefined()
    expect(at('2027-12-23T00:31')).toContain('1년 안')
    expect(toInputValue(latestMeeting())).toBe('2027-12-23T00:30')
  })

  it('코스의 기본 출발 시각은 한국의 다음 정시', () => {
    expect(toInputValue(nextHour())).toBe('2026-12-23T01:00')
  })

  it('채팅 목록의 오늘', () => {
    expect(formatRoomTime('2026-12-23T00:05:00')).toBe('00:05')
    expect(formatRoomTime('2026-12-22T23:50:00')).toBe('12월 22일')
  })

  it.each([
    ['2026-12-23', '2026-12-23', '진행 중'],
    ['2026-12-20', '2026-12-22', '끝났어요'],
    ['2026-12-24', '2026-12-25', '예정'],
  ])('축제 기간 %s ~ %s는 %s', (startDate, endDate, state) => {
    const w = mount(SpotUsage, { props: { spot: { spotId: '1', usage: { startDate, endDate, items: [] } } } })
    expect(w.text()).toContain(state)
  })

  it.each([
    ['2026-12-23T00:30:00', 0],
    ['2026-12-23T00:31:00', 1],
    ['2027-03-23T00:30:00', 90], // 뉴욕은 그사이 서머타임이 시작된다
  ])('인증 만료 %s까지 %i일', (expiresAt, days) => {
    expect(daysLeft(expiresAt)).toBe(days)
  })

  it('서머타임이 끝나는 기간을 지나도 인증 남은 날이 하루 늘지 않는다', () => {
    vi.setSystemTime(new Date('2026-09-20T03:00:00Z'))
    expect(daysLeft('2026-12-19T12:00:00')).toBe(90)
  })
})
