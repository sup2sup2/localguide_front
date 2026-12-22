// "AI로 한눈에 보기"로 펼친 장소를 회원별로 localStorage에 기억한다. 저장소를 못 쓰면 기억하지 않는다.

/** 가장 최근에 펼친 순서로 이만큼만 남긴다 */
const MAX_SPOTS = 200

const storageKey = (userId) => `masil-opened-spots:${userId}`

function read(userId) {
  try {
    const list = JSON.parse(localStorage.getItem(storageKey(userId)))
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/**
 * @param {string|undefined} userId 비회원이면 undefined
 * @param {string} spotId
 */
export function isSpotOpened(userId, spotId) {
  return !!userId && read(userId).includes(spotId)
}

/**
 * @param {string} userId
 * @param {string} spotId
 */
export function rememberOpenedSpot(userId, spotId) {
  const list = [spotId, ...read(userId).filter((id) => id !== spotId)].slice(0, MAX_SPOTS)
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(list))
  } catch {
    // 기억하지 못해도 다음에 다시 누르면 된다
  }
}
