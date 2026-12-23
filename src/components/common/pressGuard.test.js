import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPressGuard } from './pressGuard'

let now = 0
let frames = []
/** 다음 화면이 그려진다 */
const paint = () => frames.splice(0).forEach((f) => f())
/** 포인터 누름. at은 누른 때, now는 처리하는 때 */
function press(at = now, detail = 1) {
  const e = new MouseEvent('click', { detail, bubbles: true, cancelable: true })
  Object.defineProperty(e, 'timeStamp', { value: at })
  return e
}

describe('연 직후의 누름 막기', () => {
  let guard

  beforeEach(() => {
    now = 1000
    frames = []
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('requestAnimationFrame', (f) => frames.push(f))
    guard = createPressGuard()
    guard.start()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('보인 뒤 500ms 동안의 포인터 누름만 막는다', () => {
    paint()
    now = 1499
    const e = press()
    const stop = vi.spyOn(e, 'stopImmediatePropagation')
    expect(guard.block(e)).toBe(true)
    expect(e.defaultPrevented).toBe(true)
    expect(stop).toHaveBeenCalled()
  })

  it('500ms가 지난 누름은 막지 않는다', () => {
    paint()
    now = 1500
    const e = press()
    expect(guard.block(e)).toBe(false)
    expect(e.defaultPrevented).toBe(false)
  })

  it('키보드와 보조기기의 누름(detail 0)은 바로 받는다', () => {
    expect(guard.block(press(now, 0))).toBe(false)
  })

  it('늦게 그려지면 그려진 때부터 세고, 끝내 그려졌다는 신호가 없어도 1.5초 뒤에는 받는다', () => {
    now = 1800
    expect(guard.block(press())).toBe(true)
    paint()
    now = 2299
    expect(guard.block(press())).toBe(true)

    now = 5000
    guard.start()
    now = 6500
    expect(guard.block(press())).toBe(false)
  })

  it('밀려 있다가 늦게 처리된 누름은 누른 때로 판단한다', () => {
    paint()
    now = 3000
    expect(guard.block(press(1200))).toBe(true)
  })

  it('막은 누름이 있으면 거기서 다시 500ms를 세지만, 계속 눌러도 1.5초를 넘기지 않는다', () => {
    paint()
    const passed = []
    for (now = 1300; now <= 3000; now += 300) if (!guard.block(press())) passed.push(now)
    expect(passed[0]).toBe(2500)
  })

  it.each([
    ['1970년부터 센 값', () => 1.79e12],
    ['음수', () => -5],
    ['0', () => 0],
    ['숫자가 아님', () => NaN],
    ['지나치게 오래된 값', () => now - 5001],
  ])('누른 때가 이상하면(%s) 처리하는 때로 판단한다', (_name, at) => {
    now = 10_000
    guard.start()
    paint()
    now = 10_499
    expect(guard.block(press(at()))).toBe(true)
    now = 11_000
    expect(guard.block(press(at()))).toBe(false)
  })

  it('다시 시작하면 처음부터 센다', () => {
    paint()
    now = 9000
    expect(guard.block(press())).toBe(false)
    guard.start()
    paint()
    now = 9400
    expect(guard.block(press())).toBe(true)
  })
})
