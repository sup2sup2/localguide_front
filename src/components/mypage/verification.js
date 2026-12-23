import { parseLocalDateTime, seoulNow } from '@/utils/format'

const DAY_MS = 24 * 60 * 60 * 1000

/** 기기의 서머타임이 하루 길이를 바꾸지 않게, 보이는 날짜와 시각만으로 잰 값(ms) */
const wallClock = (d) =>
  Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds())

/**
 * 인증 상태를 하나로 정리한다.
 * - active: 인증됨(만료 전)
 * - expired: 기록은 있지만 만료됨
 * - none: 인증한 적 없음
 * @param {import('@/api/verification').LocalVerification|null|undefined} v
 * @returns {'active'|'expired'|'none'}
 */
export function verificationState(v) {
  if (!v) return 'none'
  if (v.verified) return 'active'
  if (v.expired) return 'expired'
  return 'none'
}

/**
 * "서울특별시 종로구"처럼 지역 이름. 없으면 빈 문자열.
 * @param {{sidoName?: string|null, sigunguName?: string|null}|null|undefined} v
 */
export function regionNameOf(v) {
  if (!v) return ''
  return [v.sidoName, v.sigunguName].filter(Boolean).join(' ')
}

/**
 * 만료까지 남은 날수(올림). 이미 지났거나 값이 없으면 0.
 * @param {string|null|undefined} expiresAt
 * @param {Date} [now]
 */
export function daysLeft(expiresAt, now = seoulNow()) {
  const end = parseLocalDateTime(expiresAt)
  if (!end) return 0
  const diff = wallClock(end) - wallClock(now)
  return diff > 0 ? Math.ceil(diff / DAY_MS) : 0
}
