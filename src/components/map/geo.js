// 좌표 도우미. 백엔드 경로(routePolyline)는 [lng, lat] 순서이고 Leaflet은 [lat, lng] 순서다.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/**
 * 위도·경도가 둘 다 유한한 숫자이고 범위 안인지.
 * (0, 0)은 좌표가 비어 있는 값으로 보고 받지 않는다.
 * @param {*} lat
 * @param {*} lng
 * @returns {boolean}
 */
export function isValidLatLng(lat, lng) {
  if (!isNum(lat) || !isNum(lng)) return false
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false
  return !(lat === 0 && lng === 0)
}

/**
 * 백엔드 routePolyline([[lng, lat], ...])을 Leaflet 순서([[lat, lng], ...])로 바꾼다.
 * 형식이 맞지 않거나 범위를 벗어난 점은 뺀다.
 * @param {*} routePolyline
 * @returns {Array<[number, number]>}
 */
export function toLatLngs(routePolyline) {
  if (!Array.isArray(routePolyline)) return []
  const out = []
  for (const point of routePolyline) {
    if (!Array.isArray(point) || point.length < 2) continue
    const [lng, lat] = point
    if (isValidLatLng(lat, lng)) out.push([lat, lng])
  }
  return out
}
