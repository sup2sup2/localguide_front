// 뒤로·앞으로 갔을 때 보던 위치로 되돌린다.
// 목록 화면은 들어온 뒤에 내용을 불러오므로 처음에는 문서가 짧다. 내용이 그려져 그 위치까지
// 내려갈 수 있을 때 옮기고, 위쪽 구역이 늦게 채워져 밀리는 동안에도 잠시 같은 위치를 지킨다.
// 사용자가 스크롤하거나 누르거나, 다른 화면으로 가거나, 상한 시간이 지나면 그만둔다.
//
// 되돌리기 전에 그 화면을 떠나면 vue-router는 아직 내려가지 않은 위치(0 등)를 저장한다
// (뒤로·앞으로는 popstate 때, 링크 이동은 이동이 끝날 때, 새로고침은 pagehide 때).
// 그때는 원래 위치를 여기 따로 적어 두었다가, 그 기록으로 돌아오면 vue-router의 값 대신 쓴다.

/** 내용을 기다리는 상한. 넘으면 옮기지 않고 그만둔다 */
export const MAX_WAIT_MS = 5000
/** 다 불러왔는데도 문서가 짧으면(목록이 줄었음) 이만큼 높이가 그대로일 때 갈 수 있는 끝으로 옮긴다 */
export const SETTLE_MS = 300
/** 옮긴 뒤 높이가 이만큼 그대로면 끝낸다 */
export const HOLD_MS = 1000
/** 되돌리기 전에 떠난 화면과 새로고침한 화면의 위치. 새로고침해도 남게 sessionStorage에 둔다 */
export const STORAGE_KEY = 'masil:scroll'

const BUSY = 'main [aria-busy="true"], main .loading-block'
const USER_EVENTS = ['wheel', 'touchmove', 'pointerdown', 'keydown']
const MODIFIER_KEYS = ['Alt', 'Control', 'Meta', 'Shift']

/** @type {Record<string, {path: string, left: number, top: number}>} 방문 기록 순번(history.state.position)별 */
let kept = readKept()

/**
 * 지금 화면의 방문 기록. target은 되돌릴 위치이고, 다 되돌렸거나 사용자가 스크롤했으면 null이다.
 * keep은 이동을 시작할 때 target을 남기기로 했는지다. path가 비어 있으면 아직 첫 화면을 그리기 전이다.
 */
let entry = newEntry('')
/** 옮기는 일을 그만두는 함수. 옮기는 중이 아니면 null */
let stop = null

function newEntry(path) {
  return { position: window.history.state?.position ?? -1, path, target: null, lastY: 0, keep: false }
}

function readKept() {
  try {
    return { ...JSON.parse(sessionStorage.getItem(STORAGE_KEY)) }
  } catch {
    return {}
  }
}

function writeKept() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(kept))
  } catch {
    // 저장소를 못 쓰면 새로고침 뒤에만 잃는다
  }
}

function maxScroll() {
  const root = document.documentElement
  return Math.max(0, root.scrollHeight - root.clientHeight)
}

const isBusy = () => !!document.querySelector(BUSY)

/** 여기서 옮기지 않았는데 위치가 바뀌었는지. 문서가 짧아져 끝으로 밀린 것은 뺀다 */
function movedByUser() {
  const y = window.scrollY
  const pushed = y < entry.lastY && y >= maxScroll() - 1
  if (Math.abs(y - entry.lastY) > 1 && !pushed) return true
  entry.lastY = y
  return false
}

/** 사용자가 스크롤했으면 되돌릴 위치를 버린다. 그 뒤로는 지금 위치가 이 화면의 위치다 */
function onScroll() {
  if (entry.target && movedByUser()) forgetTarget()
}

function forgetTarget() {
  stop?.()
  entry.target = null
  window.removeEventListener('scroll', onScroll)
}

/** 지금 떠나면 되돌릴 위치를 남길지. 옮기기를 그만뒀어도 내용이 아직 없으면 위치를 고를 수 없었으므로 남긴다 */
function shouldKeep() {
  onScroll()
  if (!entry.target) return false
  return !!stop || (isBusy() && maxScroll() < entry.target.top - 1)
}

function saveEntry() {
  if (!entry.path) return
  if (entry.target && entry.keep) kept[entry.position] = { path: entry.path, ...entry.target }
  else delete kept[entry.position]
}

/** 다른 곳으로 가기 시작할 때(router.beforeEach) 부른다. 이동이 취소되면 되돌리기를 그대로 이어 간다. */
export function beginLeave() {
  entry.keep = shouldKeep()
}

/**
 * 새로고침하거나 사이트를 떠날 때(pagehide) 부른다. 다시 열리는 도중에 또 새로고침해도 잃지 않게
 * 되돌리는 중이 아니어도 지금 위치를 적는다. 첫 화면이 아직 그려지기 전이면 앞서 적은 것을 그대로 둔다.
 */
export function saveOnPageHide() {
  if (!entry.path) return
  beginLeave()
  const position = entry.keep ? entry.target : { left: window.scrollX, top: window.scrollY }
  kept[entry.position] = { path: entry.path, ...position }
  writeKept()
}

/**
 * 이동이 끝나 새 화면이 그려졌을 때 부른다. 앞 화면을 마무리하고 이 화면에서 되돌릴 위치를 돌려준다.
 * @param {string} path 새 화면의 fullPath
 * @param {{left: number, top: number}|null} saved vue-router가 저장한 위치. 뒤로·앞으로·새로고침이 아니면 null
 */
export function enterEntry(path, saved) {
  saveEntry()
  forgetTarget()
  entry = newEntry(path)
  const mine = kept[entry.position]
  delete kept[entry.position]
  writeKept()
  return saved && mine?.path === path ? { left: mine.left, top: mine.top } : saved
}

/** @param {{left?: number, top?: number}} position 되돌릴 위치 */
export function restoreScroll({ left = 0, top = 0 }) {
  forgetTarget()
  if (top <= 0) {
    window.scrollTo({ left, top: 0 })
    return
  }

  const root = document.documentElement
  const anchor = root.style.overflowAnchor
  const startedAt = performance.now()
  let changedAt = startedAt
  let height = -1
  let applied = false
  let frame = 0

  function stopMoving() {
    cancelAnimationFrame(frame)
    for (const type of USER_EVENTS) window.removeEventListener(type, onUser, true)
    root.style.overflowAnchor = anchor
    stop = null
  }

  function onUser(e) {
    if (e.type === 'keydown' && MODIFIER_KEYS.includes(e.key)) return
    stopMoving()
  }

  function step() {
    if (movedByUser()) {
      forgetTarget()
      return
    }
    const now = performance.now()
    if (root.scrollHeight !== height) {
      height = root.scrollHeight
      changedAt = now
    }
    const busy = isBusy()
    const max = maxScroll()
    const still = now - changedAt
    if (max >= top - 1 || (!busy && still >= SETTLE_MS)) {
      const goal = Math.min(top, max)
      if (Math.abs(window.scrollY - goal) > 1) window.scrollTo({ left, top: goal })
      applied = true
    }
    entry.lastY = window.scrollY
    if (applied && !busy && still >= HOLD_MS) {
      // 떠나는 중이면(뒤로·앞으로는 이미 저장이 끝났다) 되돌릴 위치를 남겨 둔다
      if (entry.keep) stopMoving()
      else forgetTarget()
    } else if (now - startedAt >= MAX_WAIT_MS) stopMoving()
    else frame = requestAnimationFrame(step)
  }

  entry.target = { left, top }
  entry.lastY = window.scrollY
  stop = stopMoving
  // 브라우저의 스크롤 고정(위쪽 내용이 늘면 위치를 밀어 줌)이 사용자의 스크롤로 보이지 않게 잠시 끈다
  root.style.overflowAnchor = 'none'
  for (const type of USER_EVENTS) window.addEventListener(type, onUser, { capture: true, passive: true })
  window.addEventListener('scroll', onScroll, { passive: true })
  step()
}
