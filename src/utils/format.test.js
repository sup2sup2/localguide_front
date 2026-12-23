import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  formatDate,
  formatDateTime,
  formatDistance,
  formatDuration,
  formatTime,
  parseLocalDateTime,
  seoulNow,
  toLocalIsoString,
} from './format'

describe('formatDistance', () => {
  it.each([
    [0, '0m'],
    [700, '700m'],
    [999.4, '999m'],
    [999.6, '1km'],
    [1000, '1km'],
    [1600, '1.6km'],
    [1649, '1.6km'],
    [1650, '1.7km'],
    [12000, '12km'],
    [12340, '12.3km'],
  ])('%s m → %s', (m, expected) => {
    expect(formatDistance(m)).toBe(expected)
  })

  it.each([null, undefined, NaN, -1, '700'])('잘못된 값 %s → 빈 문자열', (v) => {
    expect(formatDistance(v)).toBe('')
  })
})

describe('formatDuration', () => {
  it.each([
    [0, '0분'],
    [20, '1분'],
    [2100, '35분'],
    [3600, '1시간'],
    [4200, '1시간 10분'],
    [7260, '2시간 1분'],
    [3599, '1시간'],
  ])('%s 초 → %s', (s, expected) => {
    expect(formatDuration(s)).toBe(expected)
  })

  it.each([null, undefined, -5])('잘못된 값 %s → 빈 문자열', (v) => {
    expect(formatDuration(v)).toBe('')
  })
})

describe('날짜', () => {
  it('시간대 없는 ISO 문자열을 로컬 시각으로 읽는다', () => {
    const d = parseLocalDateTime('2026-12-20T09:05:30')
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([
      2026, 11, 20, 9, 5, 30,
    ])
  })

  it('소수 초와 날짜만 있는 값도 읽는다', () => {
    expect(parseLocalDateTime('2026-12-20T09:05:30.123456').getSeconds()).toBe(30)
    expect(parseLocalDateTime('2026-12-20').getHours()).toBe(0)
  })

  it('빈 값과 잘못된 값은 null', () => {
    expect(parseLocalDateTime(null)).toBeNull()
    expect(parseLocalDateTime('')).toBeNull()
    expect(parseLocalDateTime('어제')).toBeNull()
  })

  it('표시 형식', () => {
    expect(formatDate('2026-12-20T09:05:00')).toBe('2026.12.20')
    expect(formatTime('2026-12-20T09:05:00')).toBe('09:05')
    expect(formatDateTime('2026-12-20T21:30:00')).toBe('2026.12.20 21:30')
    expect(formatDate(null)).toBe('')
    expect(formatDateTime('nope')).toBe('')
  })

  it('요청용 ISO 문자열은 시간대 없이 만든다', () => {
    expect(toLocalIsoString(new Date(2026, 0, 5, 7, 3, 9))).toBe('2026-01-05T07:03:09')
    expect(toLocalIsoString(parseLocalDateTime('2026-12-20T09:00:00'))).toBe('2026-12-20T09:00:00')
    expect(toLocalIsoString(new Date('x'))).toBe('')
  })
})

describe('연도를 치는 중인 값', () => {
  it.each(['0002-12-20T09:00:00', '0099-01-01T00:00:00', '0020-02-29T00:00:00', '0202-12-20T09:00:00'])('%s을 1900년대로 바꾸지 않는다', (value) => {
    expect(toLocalIsoString(parseLocalDateTime(value))).toBe(value)
  })
})

describe('seoulNow', () => {
  const zone = process.env.TZ
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }))
  afterEach(() => {
    vi.useRealTimers()
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  describe.each(['Asia/Seoul', 'UTC', 'America/New_York', 'Pacific/Auckland'])('기기 시간대 %s', (tz) => {
    beforeEach(() => {
      process.env.TZ = tz
    })

    it.each([
      ['2026-12-22T15:30:00Z', '2026-12-23T00:30:00'],
      ['2026-12-31T14:59:59Z', '2026-12-31T23:59:59'],
      ['2026-07-01T03:00:00Z', '2026-07-01T12:00:00'],
      ['2026-11-01T06:30:00Z', '2026-11-01T15:30:00'], // 뉴욕의 서머타임이 끝난 날
    ])('%s는 한국 시각 %s', (instant, expected) => {
      vi.setSystemTime(new Date(instant))
      expect(toLocalIsoString(seoulNow())).toBe(expected)
    })
  })
})
