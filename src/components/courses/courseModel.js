// 코스 화면에서 쓰는 순수 함수(요청 본문 만들기, 순서 바꾸기, 표시용 변환).
// 화면 상태와 떨어져 있어 단위 테스트로 확인한다.
import { formatDistance, formatDuration, parseLocalDateTime, seoulNow, toLocalIsoString } from '@/utils/format'
import { isValidLatLng } from '@/components/map/geo'

/** 내 코스 목록. 마이페이지의 코스 구역(MyPageView의 id)이다 */
export const MY_COURSES_PATH = '/me#courses'
export const MAX_STOPS = 10
export const TITLE_MAX = 100
export const NAME_MAX = 150
export const ADDRESS_MAX = 255
/** 경유지 외부 ID(TourAPI contentId, TMAP POI ID) 최대 길이. 백엔드 CourseService.toStops와 같다 */
export const EXTERNAL_ID_MAX = 50
export const SOURCE_TYPES = ['TOUR_API', 'TMAP']
/** 코스의 이동 수단. 거리, 시간, 지도 경로를 이 기준으로 계산한다 */
export const TRAVEL_MODES = [
  { value: 'WALK', label: '도보' },
  { value: 'CAR', label: '자동차' },
]
/** 입력이 바뀐 뒤 경로를 다시 묻기까지 기다리는 시간. 위/아래를 여러 번 눌러도 요청은 한 번만 간다. */
export const ROUTE_DEBOUNCE_MS = 350

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** 코드 포인트 기준 글자 수(백엔드 검증과 같은 기준). */
export function textLength(value) {
  return typeof value === 'string' ? [...value].length : 0
}

function cut(value, max) {
  if (typeof value !== 'string') return value ?? null
  const chars = [...value]
  return chars.length > max ? chars.slice(0, max).join('') : value
}

/** 좌표를 숫자로. 숫자가 아니면 NaN. */
function num(v) {
  return typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
}

/**
 * 지점({lat, lng})의 좌표가 지도와 경로 요청에 쓸 수 있는 값인지.
 * 판단은 공용 지도의 isValidLatLng에 맡긴다((0, 0)은 빈 좌표로 본다). 문자열 숫자도 받는다.
 */
export function hasCoords(p) {
  return !!p && isValidLatLng(num(p.lat), num(p.lng))
}

/**
 * 출발지·도착지 한 곳. TMAP 검색 결과({placeName}) 또는 저장된 지점({name}) 모두 받는다.
 * @returns {{name: string, lat: number, lng: number}}
 */
export function toPoint(place) {
  return { name: place.name ?? place.placeName ?? '', lat: num(place.lat), lng: num(place.lng) }
}

let uidSeq = 0
/** 목록 key와 포커스 이동에 쓰는 화면 안 식별자. */
export function nextUid() {
  uidSeq += 1
  return `stop-${uidSeq}`
}

/**
 * 경유지 한 곳(화면 상태). TMAP 검색 결과, tourSpotToStop 결과, 저장된 경유지 모두 받는다.
 */
export function toStop(place) {
  return {
    uid: nextUid(),
    sourceType: place.sourceType,
    externalPlaceId: place.externalPlaceId == null ? '' : String(place.externalPlaceId).trim(),
    placeName: place.placeName ?? '',
    address: place.address || null,
    lat: num(place.lat),
    lng: num(place.lng),
  }
}

/** 같은 장소인지(출처와 외부 ID가 같으면 같은 장소). */
export function samePlace(a, b) {
  return !!a && !!b && a.sourceType === b.sourceType && String(a.externalPlaceId) === String(b.externalPlaceId)
}

// ---- 출발 시각 ----

/** 다음 정시. 10:20 → 11:00, 10:00 → 11:00 */
export function nextHour(now = seoulNow()) {
  const d = new Date(now.getTime())
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return d
}

/** datetime-local 입력값 "YYYY-MM-DDTHH:mm" */
export function toInputValue(date) {
  const iso = toLocalIsoString(date)
  return iso ? iso.slice(0, 16) : ''
}

/** datetime-local 입력값을 Date로. 비었거나 형식이 틀렸거나 연도를 아직 다 쓰지 않았으면("0002-…") null. */
export function parseInputValue(value) {
  const date = parseLocalDateTime(value)
  return date && date.getFullYear() >= 1000 ? date : null
}

// ---- 요청 본문 ----

/**
 * POST /courses/route, /courses/optimize 본문(RouteReq).
 * 경유지는 좌표만 보낸다(백엔드는 좌표만 쓴다).
 * @param {{departure: object, arrival: object, departureTime: Date, travelMode: string, stops: Array<object>}} input
 */
export function buildRouteRequest({ departure, arrival, departureTime, travelMode, stops }) {
  const point = (p) => ({ name: p.name, lat: num(p.lat), lng: num(p.lng) })
  return {
    departure: point(departure),
    arrival: point(arrival),
    departureTime: toLocalIsoString(departureTime),
    travelMode,
    stops: stops.map((s) => ({ lat: num(s.lat), lng: num(s.lng) })),
  }
}

/**
 * 경로 결과가 어떤 입력에 대한 것인지 나타내는 키. 이름은 경로와 상관없으므로 빼고,
 * 출발 시각은 분 단위(백엔드도 분 단위로 자른다)로 맞춘다. 걷는 시간은 출발 시각과 상관없으므로 도보에서는 시각을 뺀다.
 * 경로를 계산할 수 없는 입력(출발지·도착지·시각이 없음)이면 null.
 */
export function routeKey({ departure, arrival, departureTime, travelMode, stops }) {
  if (!hasCoords(departure) || !hasCoords(arrival)) return null
  if (!(departureTime instanceof Date) || Number.isNaN(departureTime.getTime())) return null
  if (stops.some((s) => !hasCoords(s))) return null
  const at = (p) => `${num(p.lat)},${num(p.lng)}`
  const by = travelMode === 'WALK' ? travelMode : toLocalIsoString(departureTime).slice(0, 16)
  return [by, at(departure), ...stops.map(at), at(arrival)].join('|')
}

/**
 * 경로 결과가 경유지 수와 맞는지(legs = 경유지 + 1).
 * @param {{legs?: Array}|null} route
 * @param {number} stopCount
 */
export function isRouteConsistent(route, stopCount) {
  return !!route && Array.isArray(route.legs) && route.legs.length === stopCount + 1
}

/**
 * POST·PUT /courses 본문(CourseReq).
 * - 경유지 i의 legDistanceM·legDurationSec = route.legs[i] (직전 지점에서 이 경유지까지, 백엔드 CourseStopRequest 주석).
 * - 마지막 leg(마지막 경유지 → 도착지)는 넣을 자리가 없어 보내지 않는다. 총 거리·시간에서 빼면 다시 구할 수 있다(courseLegs).
 * - routePolyline은 백엔드 순서 [[lng, lat]] 그대로 보낸다.
 * @param {{title: string, departure: object, arrival: object, departureTime: Date, travelMode: string, stops: Array<object>, route: object}} input
 */
export function buildCourseRequest({ title, departure, arrival, departureTime, travelMode, stops, route }) {
  const legs = Array.isArray(route?.legs) ? route.legs : []
  const point = (p) => ({ name: (p.name || '').trim(), lat: num(p.lat), lng: num(p.lng) })
  const legValue = (v) => (isNum(v) ? v : null)
  return {
    title: (title || '').trim(),
    departure: point(departure),
    arrival: point(arrival),
    departureTime: toLocalIsoString(departureTime),
    travelMode,
    stops: stops.map((s, i) => ({
      sourceType: s.sourceType,
      externalPlaceId: String(s.externalPlaceId),
      placeName: (s.placeName || '').trim(),
      address: s.address ? cut(s.address.trim(), ADDRESS_MAX) || null : null,
      lat: num(s.lat),
      lng: num(s.lng),
      legDistanceM: legValue(legs[i]?.distanceM),
      legDurationSec: legValue(legs[i]?.durationSec),
    })),
    totalDistanceM: isNum(route?.totalDistanceM) ? route.totalDistanceM : null,
    totalDurationSec: isNum(route?.totalDurationSec) ? route.totalDurationSec : null,
    routePolyline: Array.isArray(route?.routePolyline) && route.routePolyline.length ? route.routePolyline : null,
  }
}

/**
 * 남의 공개 코스(상세)를 내 코스로 저장하는 POST /courses 본문. 저장된 거리·시간·경로선을 그대로 쓰고, 없는 값은 비워 둔다.
 * 남의 출발 시각은 알 수 없으므로 코스 만들기의 기본값(다음 정시)을 넣는다.
 */
export function buildCopyRequest(course) {
  return buildCourseRequest({
    title: cut((course.title || '').trim(), TITLE_MAX),
    departure: course.departure,
    arrival: course.arrival,
    departureTime: nextHour(),
    travelMode: course.travelMode,
    stops: sortedStops(course),
    route: { ...course, legs: courseLegs(course) },
  })
}

/** 저장된 코스(상세)가 이 등록 요청으로 만든 것과 같은 내용인지. 서버는 좌표를 소수 7자리로 반올림한다. */
export function isSavedCourse(course, body) {
  const samePoint = (a, b) =>
    a?.name === b.name && num(a.lat).toFixed(7) === b.lat.toFixed(7) && num(a.lng).toFixed(7) === b.lng.toFixed(7)
  const stops = sortedStops(course)
  return (
    course.title === body.title &&
    course.travelMode === body.travelMode &&
    toLocalIsoString(parseLocalDateTime(course.departureTime)) === body.departureTime &&
    samePoint(course.departure, body.departure) &&
    samePoint(course.arrival, body.arrival) &&
    stops.length === body.stops.length &&
    stops.every((s, i) => samePlace(s, body.stops[i]))
  )
}

// ---- 순서 ----

/**
 * 목록에서 한 항목을 옮긴 새 배열.
 * @template T
 * @param {T[]} list
 * @param {number} from
 * @param {number} to
 * @returns {T[]}
 */
export function moveItem(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list.slice()
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/**
 * optimize 응답의 stopOrder(요청 stops의 0부터 인덱스)대로 경유지를 다시 놓는다.
 * 순열이 아니면 Error를 던진다.
 * @template T
 * @param {T[]} stops
 * @param {number[]} order
 * @returns {T[]}
 */
export function applyStopOrder(stops, order) {
  const n = stops.length
  if (!Array.isArray(order) || order.length !== n) throw new Error('stopOrder 길이가 경유지 수와 다릅니다.')
  const seen = new Set()
  for (const i of order) {
    if (!Number.isInteger(i) || i < 0 || i >= n || seen.has(i)) throw new Error('stopOrder가 올바른 순서가 아닙니다.')
    seen.add(i)
  }
  return order.map((i) => stops[i])
}

// ---- 저장된 코스 읽기 ----

/** 저장된 경유지를 방문 순서대로. */
export function sortedStops(course) {
  const stops = Array.isArray(course?.stops) ? course.stops.slice() : []
  return stops.sort((a, b) => (a.stopOrder ?? 0) - (b.stopOrder ?? 0))
}

function remainder(total, parts) {
  if (!isNum(total) || parts.some((p) => !isNum(p))) return null
  const rest = total - parts.reduce((sum, p) => sum + p, 0)
  return rest >= 0 ? rest : null
}

/**
 * 저장된 코스의 구간 목록(경유지 수 + 1). 경유지 구간은 저장된 값, 마지막 구간(도착지까지)은
 * 총 거리·시간에서 경유지 구간을 뺀 값이다. 구할 수 없으면 null.
 * @returns {Array<{distanceM: number|null, durationSec: number|null}>}
 */
export function courseLegs(course) {
  const stops = sortedStops(course)
  const legs = stops.map((s) => ({
    distanceM: isNum(s.legDistanceM) ? s.legDistanceM : null,
    durationSec: isNum(s.legDurationSec) ? s.legDurationSec : null,
  }))
  legs.push({
    distanceM: remainder(course?.totalDistanceM, legs.map((l) => l.distanceM)),
    durationSec: remainder(course?.totalDurationSec, legs.map((l) => l.durationSec)),
  })
  return legs
}

/**
 * 저장된 코스를 경로 결과(Route) 모양으로. 총 거리·시간이 없으면 null(다시 계산해야 함).
 */
export function courseRoute(course) {
  if (!isNum(course?.totalDistanceM) || !isNum(course?.totalDurationSec)) return null
  return {
    totalDistanceM: course.totalDistanceM,
    totalDurationSec: course.totalDurationSec,
    legs: courseLegs(course),
    routePolyline: Array.isArray(course.routePolyline) ? course.routePolyline : [],
  }
}

// ---- 표시 ----

/** 마지막 글자 받침에 맞는 조사. 한글이 아니면 "을(를)"처럼 둘 다 쓴다. */
function particle(text, withFinal, withoutFinal) {
  const code = text.charCodeAt(text.length - 1) - 0xac00
  if (!text || Number.isNaN(code) || code < 0 || code > 11171) return `${withFinal}(${withoutFinal})`
  return code % 28 ? withFinal : withoutFinal
}

/** 목적격 조사를 붙인다. "백석동천 터를", "남산공원을", 한글이 아니면 "Cafe을(를)". */
export function withObject(word) {
  const text = String(word ?? '').trim()
  return `${text}${particle(text, '을', '를')}`
}

/** 보조사 은/는을 붙인다. quote면 이름을 따옴표로 감싼다: "백석동천 터"는 */
export function withTopic(word, { quote = false } = {}) {
  const text = String(word ?? '').trim()
  return `${quote ? `"${text}"` : text}${particle(text, '은', '는')}`
}

/** "0.7km, 10분". 값이 없으면 빈 문자열. */
export function legText(leg) {
  if (!leg) return ''
  return [formatDistance(leg.distanceM), formatDuration(leg.durationSec)].filter(Boolean).join(', ')
}

/** "도보", "자동차". 모르는 값이면 빈 문자열. */
export function travelModeLabel(mode) {
  return TRAVEL_MODES.find((m) => m.value === mode)?.label ?? ''
}

/** "도보 약 40분". 이동 수단을 모르면 "약 40분", 시간이 없으면 빈 문자열. */
export function travelTimeText({ travelMode, totalDurationSec }) {
  const t = formatDuration(totalDurationSec)
  return t ? [travelModeLabel(travelMode), `약 ${t}`].filter(Boolean).join(' ') : ''
}

/** "3.1km, 도보 약 40분" */
export function totalText(route) {
  if (!route) return ''
  return [formatDistance(route.totalDistanceM), travelTimeText(route)].filter(Boolean).join(', ')
}

/**
 * 지도 마커. 출발 start, 경유지 1..n 번호, 도착 end. 좌표가 없는 곳은 뺀다.
 * 출발지로 돌아오는 코스는 핀이 겹치므로 "출발·도착" 하나로 합친다.
 * @returns {Array<{lat: number, lng: number, label: string, name: string, title: string, variant: string}>}
 */
export function buildMarkers({ departure, arrival, stops }) {
  const marker = (place, label, name, title, variant) => ({ lat: num(place.lat), lng: num(place.lng), label, name, title, variant })
  const end = (place, label, variant) => marker(place, label, place.name, `${label}: ${place.name}`, variant)
  const hasStart = hasCoords(departure)
  const hasEnd = hasCoords(arrival)
  const isLoop =
    hasStart && hasEnd && num(departure.lat) === num(arrival.lat) && num(departure.lng) === num(arrival.lng)

  const markers = []
  if (hasStart) markers.push(end(departure, isLoop ? '출발·도착' : '출발', 'start'))
  stops.forEach((s, i) => {
    if (hasCoords(s)) markers.push(marker(s, String(i + 1), s.placeName, `${i + 1}. ${s.placeName}`, 'default'))
  })
  if (hasEnd && !isLoop) markers.push(end(arrival, '도착', 'end'))
  return markers
}

// ---- 검증 ----

/**
 * 경유지 하나를 저장할 수 있는지. 백엔드 CourseService.toStops 검증과 같은 기준이다.
 * 문제가 있으면 안내 문구, 없으면 빈 문자열.
 */
export function stopProblem(stop) {
  const name = (stop?.placeName || '').trim()
  const label = withTopic(name, { quote: true })
  if (!name) return '이름이 없는 장소는 경유지로 넣을 수 없어요. 다른 장소를 골라 주세요.'
  if (textLength(name) > NAME_MAX) return `${label} 이름이 ${NAME_MAX}자를 넘어 경유지로 넣을 수 없어요.`
  if (!SOURCE_TYPES.includes(stop.sourceType)) return `${label} 출처를 알 수 없어 경유지로 넣을 수 없어요.`
  const id = String(stop.externalPlaceId ?? '').trim()
  if (!id || textLength(id) > EXTERNAL_ID_MAX) {
    return `${label} 장소 식별 정보가 없거나 올바르지 않아 경유지로 넣을 수 없어요. 다른 장소를 골라 주세요.`
  }
  if (!hasCoords(stop)) return `${label} 위치 정보가 없어 경유지로 넣을 수 없어요. 다른 장소를 골라 주세요.`
  return ''
}

/**
 * 출발지·도착지 한 곳을 쓸 수 있는지. 문제가 있으면 안내 문구, 없으면 빈 문자열.
 * @param {{name: string, lat: number, lng: number}|null} p
 * @param {'출발지'|'도착지'} label
 */
export function pointProblem(p, label) {
  if (!p) return `${label}를 골라 주세요.`
  if (!hasCoords(p)) return `${label}의 위치를 알 수 없어요. 다른 장소를 골라 주세요.`
  const n = (p.name || '').trim()
  if (!n) return `${label} 이름이 비어 있어요. 다른 장소를 골라 주세요.`
  if (textLength(n) > NAME_MAX) return `${label} 이름은 ${NAME_MAX}자까지 쓸 수 있어요. 다른 장소를 골라 주세요.`
  return ''
}

/**
 * 저장 전 입력 검증. 문제가 있는 항목만 문구를 담아 돌려준다.
 * @returns {{title?: string, departureTime?: string, departure?: string, arrival?: string, stops?: string}}
 */
export function validateCourse({ title, departure, arrival, departureTime, stops }) {
  const errors = {}
  const t = (title || '').trim()
  if (!t) errors.title = '코스 이름을 입력해 주세요.'
  else if (textLength(t) > TITLE_MAX) errors.title = `코스 이름은 ${TITLE_MAX}자까지 쓸 수 있어요.`

  if (!(departureTime instanceof Date) || Number.isNaN(departureTime.getTime())) {
    errors.departureTime = '출발 시각을 입력해 주세요.'
  }

  const dep = pointProblem(departure, '출발지')
  if (dep) errors.departure = dep
  const arr = pointProblem(arrival, '도착지')
  if (arr) errors.arrival = arr

  if (stops.length > MAX_STOPS) {
    errors.stops = `경유지는 ${MAX_STOPS}곳까지 넣을 수 있어요.`
  } else {
    const problem = stops.map(stopProblem).find(Boolean)
    if (problem) errors.stops = `${problem} 이 경유지를 빼면 저장할 수 있어요.`
  }
  return errors
}
