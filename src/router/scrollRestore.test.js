import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HOLD_MS,
  MAX_WAIT_MS,
  SETTLE_MS,
  STORAGE_KEY,
  beginLeave,
  enterEntry,
  restoreScroll,
  saveOnPageHide,
} from './scrollRestore'

const VIEW = 800
const root = document.documentElement
let y = 0
let height = 0

/** 문서 높이를 바꾼다. 짧아지면 브라우저처럼 스크롤이 끝으로 밀린다 */
function setHeight(v) {
  height = v
  y = Math.min(y, Math.max(0, v - VIEW))
}
function setBusy(on) {
  document.body.innerHTML = `<main><section ${on ? 'aria-busy="true"' : ''}></section></main>`
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  y = 0
  Object.defineProperty(root, 'scrollHeight', { configurable: true, get: () => height })
  Object.defineProperty(root, 'clientHeight', { configurable: true, get: () => VIEW })
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y)
  window.scrollTo = vi.fn(({ top }) => {
    y = Math.min(top, Math.max(0, height - VIEW))
  })
  setHeight(1000)
  setBusy(true)
})

afterEach(() => {
  window.history.replaceState(null, '')
  enterEntry('', null)
  delete root.scrollHeight
  delete root.clientHeight
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('restoreScroll', () => {
  it('이미 충분히 길면 바로 옮긴다', () => {
    setHeight(5000)
    restoreScroll({ left: 0, top: 2500 })
    expect(y).toBe(2500)
  })

  it('목록이 그려져 문서가 길어진 뒤에 옮긴다', () => {
    restoreScroll({ left: 0, top: 2500 })
    vi.advanceTimersByTime(1000)
    expect(window.scrollTo).not.toHaveBeenCalled()

    setBusy(false)
    setHeight(5000)
    vi.advanceTimersByTime(50)
    expect(y).toBe(2500)
  })

  it('옮긴 뒤 위쪽 구역이 늦게 채워져도 같은 위치를 지키고, 잠잠해지면 끝낸다', () => {
    setBusy(false)
    setHeight(4000)
    restoreScroll({ left: 0, top: 2500 })
    expect(root.style.overflowAnchor).toBe('none')
    vi.advanceTimersByTime(HOLD_MS - 200)
    setHeight(3000) // 잠깐 짧아져 끝으로 밀렸다가
    vi.advanceTimersByTime(50)
    expect(y).toBe(2200)
    setHeight(5000)
    vi.advanceTimersByTime(50)
    expect(y).toBe(2500)

    vi.advanceTimersByTime(HOLD_MS + 50)
    expect(vi.getTimerCount()).toBe(0)
    expect(root.style.overflowAnchor).toBe('')
  })

  it('목록이 줄어 저장된 위치까지 못 가면 갈 수 있는 끝으로 옮긴다', () => {
    setBusy(false)
    setHeight(1500)
    restoreScroll({ left: 0, top: 2500 })
    expect(y).toBe(0)
    vi.advanceTimersByTime(SETTLE_MS + 50)
    expect(y).toBe(700)
  })

  it('상한까지 불러오지 못하면 옮기지 않고 그만둔다', () => {
    restoreScroll({ left: 0, top: 2500 })
    vi.advanceTimersByTime(MAX_WAIT_MS + 50)
    expect(vi.getTimerCount()).toBe(0)
    setBusy(false)
    setHeight(5000)
    vi.advanceTimersByTime(1000)
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it.each([
    ['휠', () => window.dispatchEvent(new Event('wheel'))],
    ['키보드', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown' }))],
    ['스크롤 막대 등으로 바뀐 위치', () => (y = 120)],
    ['다른 화면으로 이동', () => enterEntry('/chat', null)],
  ])('기다리는 동안 사용자가 움직이면(%s) 옮기지 않는다', (_name, act) => {
    restoreScroll({ left: 0, top: 2500 })
    vi.advanceTimersByTime(100)
    act()
    vi.advanceTimersByTime(50)
    setBusy(false)
    setHeight(5000)
    vi.advanceTimersByTime(1000)
    expect(window.scrollTo).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('브라우저가 위치를 옮길 때', () => {
  // 앞 화면의 아래쪽에서 돌아와, 새로 그린 짧은 문서의 끝(539)으로 밀린 상태
  function pushedToEnd() {
    setHeight(VIEW + 539)
    y = 539
    restoreScroll({ left: 0, top: 2500 })
    vi.advanceTimersByTime(100)
    expect(y).toBe(539)
  }
  function listArrives() {
    setBusy(false)
    setHeight(6789)
    vi.advanceTimersByTime(100)
  }
  const scrollEvent = () => window.dispatchEvent(new Event('scroll'))

  it.each([
    ['높이와 함께', 0],
    ['높이보다 한 프레임 늦게', 16],
  ])('위쪽이 늘어난 만큼 위치가 %s 늘어도 목록이 오면 원래 위치로 간다', (_name, delay) => {
    pushedToEnd()
    height += 88
    vi.advanceTimersByTime(delay)
    y += 88
    scrollEvent()
    vi.advanceTimersByTime(100)
    listArrives()
    expect(y).toBe(2500)
  })

  it('위쪽이 줄어든 만큼 올라가도 원래 위치로 간다', () => {
    pushedToEnd()
    height += 1000
    vi.advanceTimersByTime(100)
    height -= 60
    y -= 60
    scrollEvent()
    vi.advanceTimersByTime(100)
    listArrives()
    expect(y).toBe(2500)
  })

  it('옮긴 뒤 위쪽이 늘어 밀려도 같은 위치를 지킨다', () => {
    setBusy(false)
    setHeight(5000)
    restoreScroll({ left: 0, top: 2500 })
    vi.advanceTimersByTime(100)
    height += 300
    y += 300
    scrollEvent()
    vi.advanceTimersByTime(50)
    expect(y).toBe(2500)
  })

  it.each([
    ['늘어난 높이보다 멀리', () => (y += 200)],
    ['늘었는데 위로', () => (y -= 88)],
  ])('높이가 바뀔 때라도 %s 움직였으면 사용자가 옮긴 것으로 본다', (_name, move) => {
    pushedToEnd()
    height += 88
    move()
    const at = y
    scrollEvent()
    listArrives()
    expect(y).toBe(at)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('목록이 와서 여기서 옮긴 바로 뒤의 이동은 사용자가 옮긴 것으로 본다', () => {
    pushedToEnd()
    setBusy(false)
    setHeight(6789)
    vi.advanceTimersByTime(16)
    expect(y).toBe(2500)
    y += 20
    scrollEvent()
    vi.advanceTimersByTime(100)
    expect(y).toBe(2520)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('높이가 바뀌고 잠시 지난 뒤의 이동은 작아도 사용자가 옮긴 것으로 본다', () => {
    pushedToEnd()
    height += 88
    vi.advanceTimersByTime(80)
    y += 40
    const at = y
    scrollEvent()
    listArrives()
    expect(y).toBe(at)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('높이가 바뀐 뒤 이어지는 스크롤은 사용자가 옮긴 것으로 본다', () => {
    pushedToEnd()
    height += 88
    for (let i = 0; i < 5; i++) {
      y += 20
      scrollEvent()
      vi.advanceTimersByTime(16)
    }
    const at = y
    listArrives()
    expect(y).toBe(at)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('되돌리기 전에 떠난 화면의 위치', () => {
  const SAVED = { left: 0, top: 2500 }
  const EARLY = { left: 0, top: 0 } // 덜 내려간 채 떠나 vue-router가 저장한 값

  /** 방문 기록의 순번(vue-router가 history.state에 둔다)으로 옮겨 화면을 그린다 */
  function enter(position, path, saved = null) {
    window.history.replaceState({ position }, '')
    return enterEntry(path, saved)
  }
  /** 2번째 기록(/guides)으로 돌아와 위치를 되돌리는 중 */
  function restoring() {
    enter(2, '/guides', SAVED)
    restoreScroll(SAVED)
    vi.advanceTimersByTime(100)
  }
  /** 다른 화면(3번째)으로 갔다가 2번째 기록으로 돌아왔을 때 되돌릴 위치 */
  function leaveAndReturn() {
    beginLeave()
    enter(3, '/chat')
    return enter(2, '/guides', EARLY)
  }
  function userScroll(top) {
    y = top
    window.dispatchEvent(new Event('scroll'))
  }

  it('되돌리는 중에 떠나면 원래 위치를 남기고, 한 번 쓰면 지운다', () => {
    restoring()
    expect(leaveAndReturn()).toEqual(SAVED)
    expect(leaveAndReturn()).toEqual(EARLY)
  })

  it('링크를 누르거나 상한이 지나 그만뒀어도 아직 불러오는 중이면 남긴다', () => {
    restoring()
    window.dispatchEvent(new Event('pointerdown'))
    expect(leaveAndReturn()).toEqual(SAVED)

    restoreScroll(SAVED)
    vi.advanceTimersByTime(MAX_WAIT_MS + 50)
    expect(leaveAndReturn()).toEqual(SAVED)
  })

  it('사용자가 스크롤했으면 그 위치를 쓴다', () => {
    restoring()
    window.dispatchEvent(new Event('wheel'))
    userScroll(120)
    expect(leaveAndReturn()).toEqual(EARLY)
  })

  it('누른 뒤 다 불러온 화면을 맨 위에서 보다 떠났으면 남기지 않는다', () => {
    restoring()
    window.dispatchEvent(new Event('pointerdown'))
    setBusy(false)
    setHeight(5000)
    expect(leaveAndReturn()).toEqual(EARLY)
  })

  it('다 되돌린 뒤에는 남기지 않는다', () => {
    setBusy(false)
    setHeight(5000)
    restoring()
    vi.advanceTimersByTime(HOLD_MS + 50)
    expect(leaveAndReturn()).toEqual(EARLY)
  })

  it('이동이 취소되면 되돌리기를 이어 간다', () => {
    restoring()
    beginLeave()
    setBusy(false)
    setHeight(5000)
    vi.advanceTimersByTime(50)
    expect(y).toBe(2500)
  })

  it('같은 순번에 새로 생긴 기록이나 다른 화면에는 쓰지 않는다', () => {
    restoring()
    beginLeave()
    enter(1, '/explore', { left: 0, top: 900 })
    // 1번째에서 링크로 이동해 2번째 기록이 새로 생겼다
    expect(enter(2, '/guides', null)).toBeNull()
    beginLeave()
    enter(3, '/chat')
    expect(enter(2, '/guides', EARLY)).toEqual(EARLY)

    restoreScroll(SAVED)
    beginLeave()
    enter(3, '/chat')
    expect(enter(2, '/courses', EARLY)).toEqual(EARLY)
  })

  it('되돌리는 중에 새로고침하면 원래 위치를 sessionStorage에 남기고, 다시 열리는 도중의 새로고침에도 지키며, 열린 뒤 쓴다', async () => {
    restoring()
    saveOnPageHide()
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY))).toEqual({ 2: { path: '/guides', ...SAVED } })

    vi.resetModules()
    const again = await import('./scrollRestore')
    again.saveOnPageHide() // 첫 화면을 그리기 전
    expect(again.enterEntry('/guides', EARLY)).toEqual(SAVED)
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY))).toEqual({})
  })
})

it('sessionStorage의 값이 깨져 있어도 vue-router가 저장한 위치를 쓴다', async () => {
  sessionStorage.setItem(STORAGE_KEY, '{깨짐')
  vi.resetModules()
  const fresh = await import('./scrollRestore')
  expect(fresh.enterEntry('/explore', { left: 0, top: 700 })).toEqual({ left: 0, top: 700 })
  sessionStorage.removeItem(STORAGE_KEY)
})
