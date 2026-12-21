// 탭 간 상호 배제 락.
// refresh 요청이 탭을 포함해 동시에 두 개 나가면 백엔드가 토큰 재사용(REFRESH_TOKEN_REUSED)으로 보고
// 로그인 세션 전체를 폐기한다. 그래서 refresh는 반드시 이 락 안에서만 보낸다.
//
// 1순위: Web Locks API (navigator.locks)
// 대체: localStorage 기반 락 (Web Locks 미지원 브라우저). 완벽한 원자성은 없지만
//       "쓰고 잠시 뒤 다시 읽어 내 것인지 확인"하는 방식으로 충돌 가능성을 크게 줄인다.

// 락을 잡은 탭이 닫히거나 멈춰도 이 시간이 지나면 풀린 것으로 본다.
// refresh 타임아웃(http.js REFRESH_TIMEOUT, 60초)보다 길어야 진행 중인 refresh와 겹치지 않는다.
const STALE_MS = 75000
const CONFIRM_MS = 30
const POLL_MS = 100

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function readLock(store, key) {
  try {
    return JSON.parse(store.getItem(key) || 'null')
  } catch {
    return null
  }
}

async function withStorageLock(name, task) {
  const store = storage()
  if (!store) return task()
  const key = `lock:${name}`
  const owner = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const giveUpAt = Date.now() + STALE_MS * 2

  // 락 획득
  for (;;) {
    const cur = readLock(store, key)
    if (!cur || cur.expires < Date.now()) {
      store.setItem(key, JSON.stringify({ owner, expires: Date.now() + STALE_MS }))
      await sleep(CONFIRM_MS)
      if (readLock(store, key)?.owner === owner) break
    }
    if (Date.now() > giveUpAt) break // 비정상 상태에서 영원히 기다리지 않는다
    await sleep(POLL_MS)
  }

  try {
    return await task()
  } finally {
    if (readLock(store, key)?.owner === owner) store.removeItem(key)
  }
}

/**
 * 이름이 같은 작업을 탭 전체에서 한 번에 하나씩만 실행한다.
 * @template T
 * @param {string} name 락 이름
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
export function withCrossTabLock(name, task) {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(name, { mode: 'exclusive' }, () => task())
  }
  return withStorageLock(name, task)
}
