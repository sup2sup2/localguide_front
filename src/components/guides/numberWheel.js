/**
 * 포커스가 있는 숫자 칸 위에서 휠을 굴리면 브라우저가 값을 바꾸고 페이지는 멈춘다.
 * 이 휠을 처리하는 동안만 읽기 전용으로 두면 값은 그대로이고 페이지가 스크롤된다. 포커스도 잃지 않는다.
 * @param {WheelEvent} event
 */
export function keepValueOnWheel(event) {
  const input = event.currentTarget
  if (input.readOnly) return
  input.readOnly = true
  setTimeout(() => {
    input.readOnly = false
  })
}
