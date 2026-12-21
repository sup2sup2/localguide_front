// 브라우저 위치 읽기. 좌표는 인증 요청에만 쓰고 어디에도 저장하지 않는다.

/** 백엔드가 받는 국내 좌표 범위 */
export const KOREA_BOUNDS = { minLat: 33, maxLat: 39, minLng: 124, maxLng: 132 }

/**
 * @param {number} lat
 * @param {number} lng
 */
export function isInKorea(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= KOREA_BOUNDS.minLat &&
    lat <= KOREA_BOUNDS.maxLat &&
    lng >= KOREA_BOUNDS.minLng &&
    lng <= KOREA_BOUNDS.maxLng
  )
}

export class LocationError extends Error {
  /** @param {'denied'|'unavailable'|'timeout'|'unsupported'} kind */
  constructor(kind) {
    super(kind)
    this.name = 'LocationError'
    this.kind = kind
  }
}

export const LOCATION_MESSAGES = {
  denied: '위치 권한이 꺼져 있어요. 브라우저 주소창 옆의 위치 권한을 허용한 뒤 다시 시도해 주세요.',
  unavailable: '현재 위치를 찾지 못했어요. 창가나 실외로 옮기거나 와이파이를 켠 뒤 다시 시도해 주세요.',
  timeout: '위치를 찾는 데 시간이 너무 걸렸어요. 다시 시도해 주세요.',
  unsupported: '이 브라우저에서는 위치를 확인할 수 없어요. 다른 브라우저로 시도해 주세요.',
}

const GEO_OPTIONS = { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }

/**
 * 현재 위치 한 번 읽기.
 * @returns {Promise<{lat: number, lng: number}>} 실패하면 LocationError
 */
export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null
    if (!geo || typeof geo.getCurrentPosition !== 'function') {
      reject(new LocationError('unsupported'))
      return
    }
    geo.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        // 1 PERMISSION_DENIED, 2 POSITION_UNAVAILABLE, 3 TIMEOUT
        const kind = err?.code === 1 ? 'denied' : err?.code === 3 ? 'timeout' : 'unavailable'
        reject(new LocationError(kind))
      },
      GEO_OPTIONS,
    )
  })
}
