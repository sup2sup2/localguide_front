// 시/도·시/군/구 목록은 잘 바뀌지 않으므로 화면 사이에서 한 번 받은 것을 다시 쓴다.
// 실패한 요청은 캐시에 남기지 않아 다시 시도할 수 있다.
import { getSido, getSigungu } from '@/api/regions'

let sidoPromise = null
const sigunguPromises = new Map()

/** @returns {Promise<Array<{sidoCode: string, sidoName: string}>>} */
export function loadSido() {
  if (!sidoPromise) {
    sidoPromise = getSido()
      .then((list) => (Array.isArray(list) ? list : []))
      .catch((e) => {
        sidoPromise = null
        throw e
      })
  }
  return sidoPromise
}

/**
 * @param {string} sidoCode
 * @returns {Promise<Array<{sigunguCode: string, sigunguName: string}>>}
 */
export function loadSigungu(sidoCode) {
  if (!sidoCode) return Promise.resolve([])
  let p = sigunguPromises.get(sidoCode)
  if (!p) {
    p = getSigungu(sidoCode)
      .then((list) => (Array.isArray(list) ? list : []))
      .catch((e) => {
        sigunguPromises.delete(sidoCode)
        throw e
      })
    sigunguPromises.set(sidoCode, p)
  }
  return p
}

/** 테스트용: 캐시 비우기 */
export function clearRegionCache() {
  sidoPromise = null
  sigunguPromises.clear()
}
