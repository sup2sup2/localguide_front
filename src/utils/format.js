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
    if (+y < 100) date.setFullYear(+y, +mo - 1, +d) // Date는 0~99년을 1900년대로 읽는다
    return Number.isNaN(date.getTime()) ? null : date
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000

/**
 * 지금의 한국 시각을 로컬 시각으로 가진 Date. 서버 시각은 시간대 없는 한국 시각이므로,
 * parseLocalDateTime으로 읽은 값과 비교할 "지금"이나 "오늘"은 new Date() 대신 이것을 쓴다.
 * 실제 시점이 아니므로 다른 시점과 비교하거나 서버에 UTC로 보내지 않는다.
 * @returns {Date}
 */
export function seoulNow() {
  const d = new Date(Date.now() + SEOUL_OFFSET_MS) // 한국은 서머타임이 없다
  return new Date(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate(),
    d.getUTCHours(),
    d.getUTCMinutes(),
    d.getUTCSeconds(),
    d.getUTCMilliseconds(),
  )
}

const pad = (n, length = 2) => String(n).padStart(length, '0')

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
    `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  )
}
