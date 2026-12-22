import { http } from './http'

// TMAP 경로 조회는 최대 20초 걸릴 수 있다.
const ROUTE_TIMEOUT = 30000
// 영상 분석은 긴 영상이면 2분 넘게 걸릴 수 있다.
const VIDEO_TIMEOUT = 200000

/**
 * @typedef {{name?: string, lat: number, lng: number}} Point
 * @typedef {{sourceType: 'TOUR_API'|'TMAP', externalPlaceId: string, placeName: string, address?: string|null, lat: number, lng: number, legDistanceM?: number, legDurationSec?: number}} StopReq
 * @typedef {'CAR'|'WALK'} TravelMode 이동 수단. 보내지 않으면 서버는 CAR로 본다
 * @typedef {{departure: Point, arrival: Point, departureTime: string, travelMode?: TravelMode, stops: Array<{lat: number, lng: number}>}} RouteReq
 *   departureTime은 "YYYY-MM-DDTHH:mm:ss"(utils/format.js의 toLocalIsoString)
 * @typedef {{totalDistanceM: number, totalDurationSec: number, legs: Array<{distanceM: number, durationSec: number}>, routePolyline: Array<[number, number]>}} Route
 *   routePolyline은 [lng, lat] 순서. Leaflet에는 [lat, lng]로 뒤집어 넘긴다
 * @typedef {{title: string, departure: Point, arrival: Point, departureTime: string, travelMode?: TravelMode, stops: StopReq[], totalDistanceM?: number, totalDurationSec?: number, routePolyline?: Array<[number, number]>}} CourseReq
 * @typedef {Object} Course
 * @property {string} courseId
 * @property {string} title
 * @property {boolean} editable
 * @property {Point} departure
 * @property {Point} arrival
 * @property {string|null} departureTime 작성자가 아니면 null
 * @property {TravelMode} travelMode
 * @property {number|null} totalDistanceM
 * @property {number|null} totalDurationSec
 * @property {Array<[number, number]>|null} routePolyline
 * @property {Array<StopReq & {stopOrder: number}>} stops stopOrder는 1부터
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * TMAP 장소 검색(회원).
 * @param {{keyword: string, page?: number}} params keyword 1~100자, page 1~200
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<{content: Array<{sourceType: 'TMAP', externalPlaceId: string, placeName: string, address: string, lat: number, lng: number}>, page: number, size: number, totalElements: number, totalPages: number}>}
 */
export function searchTmapPlaces({ keyword, page = 1 }, { signal } = {}) {
  return http.get('/tmap/places', { params: { keyword, page }, signal })
}

/**
 * 경유지 순서 최적화(회원, stops 2~10). 도보는 서버가 직선거리로 추천한다.
 * @param {RouteReq} body
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<{stopOrder: number[], route: Route}>} stopOrder는 요청 stops의 0부터 인덱스
 */
export function optimizeCourse(body, { signal } = {}) {
  return http.post('/courses/optimize', body, { signal, timeout: ROUTE_TIMEOUT })
}

/**
 * 주어진 순서대로 경로 계산(회원, stops 0~10).
 * @param {RouteReq} body
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<Route>}
 */
export function getRoute(body, { signal } = {}) {
  return http.post('/courses/route', body, { signal, timeout: ROUTE_TIMEOUT })
}

/**
 * 유튜브 영상에 나온 장소 찾기(회원, 하루 10번). 같은 영상은 서버가 결과를 기억한다.
 * @param {string} videoUrl
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<{videoId: string, title: string, places: Array<{name: string, region: string, seconds: number|null, place: StopReq|null}>}>}
 *   places는 영상에 나온 순서. place는 TMAP에서 찾은 장소이고, 찾지 못했으면 null
 */
export function findVideoPlaces(videoUrl, { signal } = {}) {
  return http.post('/courses/video-places', { videoUrl }, { signal, timeout: VIDEO_TIMEOUT })
}

/**
 * @param {CourseReq} body
 * @returns {Promise<{courseId: string}>}
 */
export function createCourse(body) {
  return http.post('/courses', body)
}

/**
 * 코스 상세. 실제로는 작성자만 볼 수 있다(아니면 403/404).
 * @param {string} courseId
 * @returns {Promise<Course>}
 */
export function getCourse(courseId) {
  return http.get(`/courses/${encodeURIComponent(courseId)}`)
}

/**
 * 코스 수정. 경유지는 통째로 교체된다.
 * @param {string} courseId
 * @param {CourseReq} body
 * @returns {Promise<Course>}
 */
export function updateCourse(courseId, body) {
  return http.put(`/courses/${encodeURIComponent(courseId)}`, body)
}

/**
 * @param {string} courseId
 * @returns {Promise<null>}
 */
export function deleteCourse(courseId) {
  return http.delete(`/courses/${encodeURIComponent(courseId)}`)
}
