import { http } from './http'

/** @returns {Promise<Array<{sidoCode: string, sidoName: string}>>} 시/도 목록(코드 2자리) */
export function getSido() {
  return http.get('/regions/sido')
}

/**
 * @param {string} sidoCode 2자리 시/도 코드
 * @returns {Promise<Array<{sigunguCode: string, sigunguName: string}>>} 시/군/구 목록(코드 5자리)
 */
export function getSigungu(sidoCode) {
  return http.get('/regions/sigungu', { params: { sidoCode } })
}
