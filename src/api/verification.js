import { http } from './http'

/**
 * @typedef {Object} LocalVerification
 * @property {boolean} verified
 * @property {string|null} regionCode
 * @property {string|null} sidoName
 * @property {string|null} sigunguName
 * @property {string|null} verifiedAt
 * @property {string|null} expiresAt
 * @property {boolean|null} expired
 */

/** 내 현지인 인증 상태. 기록이 없으면 verified: false, 나머지 null. @returns {Promise<LocalVerification>} */
export function getMyVerification() {
  return http.get('/local-verifications/me')
}

/**
 * GPS 현지인 인증(최대 약 8초).
 * @param {{lat: number, lng: number, regionCode: string}} body regionCode는 5자리 시/군/구
 * @returns {Promise<LocalVerification>}
 */
export function verifyLocal(body) {
  return http.post('/local-verifications', body, { timeout: 20000 })
}
