// 창을 여는 버튼을 두 번 누르면 두 번째 누름이 방금 열린 창의 버튼에 닿는다(좁은 화면에서는 자리가 겹친다).
// 되돌릴 수 없는 일이 읽기도 전에 실행되지 않게, 창이 보인 직후의 포인터 누름을 잠깐 무시한다.

/** 보인 뒤 이 시간(ms) 동안의 포인터 누름을 무시한다. 두 번 누르기로 보는 흔한 간격(Windows 기본값)과 같다 */
export const GUARD_MS = 500
/** 이어서 계속 눌러도 이보다 오래 막지 않는다 */
const GUARD_MAX_MS = 1500
/** 누른 때와 처리하는 때의 차이가 이보다 크면 다른 기준으로 센 값으로 본다 */
const LAG_MAX_MS = 5000

/**
 * 누른 때(performance.now() 기준). 기기가 느려 늦게 처리된 누름도 누른 때로 가려낸다.
 * 브라우저가 다른 기준으로 센 값이면 처리하는 때를 쓴다.
 */
function pressedAt(event) {
  const now = performance.now()
  const at = event.timeStamp
  return at > 0 && at <= now && now - at <= LAG_MAX_MS ? at : now
}

/**
 * 창을 열거나 창 안의 버튼 자리가 바뀔 때 start()를 부르고, 창의 click을 캡처 단계에서 block()에 넘긴다.
 * 키보드와 보조기기의 누름(detail 0)은 막지 않는다. 보조기기의 누름이 포인터처럼 와도 GUARD_MS 뒤에는 받는다.
 */
export function createPressGuard() {
  let shownAt = 0
  let until = 0

  function start() {
    shownAt = performance.now()
    until = shownAt + GUARD_MAX_MS // 아직 그려지지 않았다. 보지 못한 버튼은 누를 수 없다
    requestAnimationFrame(() => {
      shownAt = performance.now()
      until = shownAt + GUARD_MS
    })
  }

  /** 막아야 할 누름이면 멈추고 true를 돌려준다. 막은 누름부터 GUARD_MS를 다시 세어 세 번, 네 번 누르기도 막는다 */
  function block(event) {
    if (!event.detail) return false
    const at = pressedAt(event)
    if (at >= until) return false
    until = Math.max(until, Math.min(at + GUARD_MS, shownAt + GUARD_MAX_MS))
    event.preventDefault()
    event.stopImmediatePropagation()
    return true
  }

  return { start, block }
}
