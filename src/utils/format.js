// 표시용 포맷 함수. 값이 없으면 빈 문자열을 돌려준다.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/**
 * 거리(m)를 "700m", "1.6km", "12km" 형태로.
 * @param {number|null|undefined} meters
 * @returns {string}
 */
export function formatDistance(meters) {
  if (!isNum(meters) || meters < 0) return ''
  const m = Math.round(meters)
  if (m < 1000) return `${m}m`
  const km = Math.round(m / 100) / 10
  return `${Number.isInteger(km) ? km : km.toFixed(1)}km`
}

/**
 * 시간(초)을 "35분", "1시간", "1시간 10분" 형태로. 0보다 크고 1분 미만이면 "1분".
 * @param {number|null|undefined} seconds
 * @returns {string}
 */
export function formatDuration(seconds) {
  if (!isNum(seconds) || seconds < 0) return ''
  let minutes = Math.round(seconds / 60)
  if (seconds > 0 && minutes === 0) minutes = 1
  if (minutes < 60) return `${minutes}분`
  const h = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${h}시간 ${rest}분` : `${h}시간`
}

const ISO_LOCAL = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/

/**
 * 시간대 없는 ISO 문자열("2026-12-20T09:00:00")을 로컬 시각 Date로 읽는다.
 * 시간대 표시(Z, +09:00)가 붙은 값은 Date 기본 해석에 맡긴다.
 * @param {string|null|undefined} value
 * @returns {Date|null}
 */
export function parseLocalDateTime(value) {
  if (!value || typeof value !== 'string') return null
  const m = ISO_LOCAL.exec(value.trim())
  if (m) {
    const [, y, mo, d, h = '0', mi = '0', s = '0'] = m
    const date = new Date(+y, +mo - 1, +d, +h, +mi, +s)
    return Number.isNaN(date.getTime()) ? null : date
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const pad = (n) => String(n).padStart(2, '0')

/**
 * "2026.12.20"
 * @param {string|Date|null|undefined} value
 */
export function formatDate(value) {
  const d = value instanceof Date ? value : parseLocalDateTime(value)
  if (!d) return ''
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`
}

/**
 * "09:05"
 * @param {string|Date|null|undefined} value
 */
export function formatTime(value) {
  const d = value instanceof Date ? value : parseLocalDateTime(value)
  if (!d) return ''
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * "2026.12.20 09:05"
 * @param {string|Date|null|undefined} value
 */
export function formatDateTime(value) {
  const d = value instanceof Date ? value : parseLocalDateTime(value)
  if (!d) return ''
  return `${formatDate(d)} ${formatTime(d)}`
}

/**
 * 요청 본문용 시간대 없는 ISO 문자열 "YYYY-MM-DDTHH:mm:ss" (코스 departureTime 등).
 * @param {Date} date
 * @returns {string}
 */
export function toLocalIsoString(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return ''
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  )
}
