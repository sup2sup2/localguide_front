import { parseLocalDateTime } from '@/utils/format'

const DAY_MS = 24 * 60 * 60 * 1000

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
export function daysLeft(expiresAt, now = new Date()) {
  const end = parseLocalDateTime(expiresAt)
  if (!end) return 0
  const diff = end.getTime() - now.getTime()
  return diff > 0 ? Math.ceil(diff / DAY_MS) : 0
}
