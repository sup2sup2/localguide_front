// 투어 카드의 작은 사진과 카드를 채우는 사진 보기 사이의 움직임.
// 사진 창(.viewer__window)은 작은 사진 자리에서 카드 전체로 커지고, 안의 사진(.viewer__photos)은 창의 배율을 되돌려 찌그러지지 않는다.
// 배율과 투명도만 바꾸므로 큰 사진을 프레임마다 다시 그리지 않는다.

const OPEN_MS = 320
const CLOSE_MS = 280
/** 사진이 준비되기를 기다리는 가장 긴 시간. 넘으면 창부터 펼치고 사진은 준비되는 대로 보인다 */
const READY_MS = 100
/** 되돌리는 배율은 직선으로 변하지 않으므로 나누어 적는다 */
const STEPS = 32

const lerp = (from, to, p) => from + (to - from) * p
const clamp = (v) => Math.min(Math.max(v, 0), 1)
/** 천천히 출발해 빨리 움직이고 길게 멈춘다. 여닫을 때 모두 앞으로 돌린다 */
export const ease = (t) => 1 - (1 - t) ** 3 * (1 + 3 * t)

/**
 * 펼친 정도 p(0 작은 사진, 1 카드 전체)일 때의 모양.
 * @param {{ width: number, height: number, thumb: {x,y,width,height}, radius: [number, number],
 *           cover: {x,y,scale}|null, fade: number }} geometry 카드 왼쪽 위가 원점인 px.
 *   cover는 사진 전체가 작은 사진 자리를 채우는 위치와 배율, 사진이 없으면 null
 */
export function zoomFrame({ width, height, thumb, radius, cover, fade }, p) {
  const x = lerp(thumb.x, 0, p)
  const y = lerp(thumb.y, 0, p)
  const sx = lerp(thumb.width / width, 1, p)
  const sy = lerp(thumb.height / height, 1, p)
  const from = cover || { x: 0, y: 0, scale: 1 }
  const scale = lerp(from.scale, 1, p)
  const r = lerp(radius[0], radius[1], p)
  return {
    window: {
      transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})`,
      // 작은 사진과 겹쳐 바뀌어 장수 표시가 갑자기 사라지거나 나타나지 않는다
      opacity: clamp(p / fade),
    },
    corner: { borderRadius: `${r / sx}px / ${r / sy}px` },
    photos: {
      transform: `translate(${(lerp(from.x, 0, p) - x) / sx}px, ${(lerp(from.y, 0, p) - y) / sy}px) scale(${scale / sx}, ${scale / sy})`,
    },
    controls: { opacity: clamp((p - 0.8) / 0.2) },
  }
}

/** 사진(칸 안에 전체가 보이는 크기)이 작은 사진 자리를 꽉 채우는 위치와 배율 */
export function coverThumb({ width, stage, natural, thumb }) {
  const contain = Math.min(width / natural.width, stage / natural.height)
  const scale = Math.max(thumb.width / (natural.width * contain), thumb.height / (natural.height * contain))
  return {
    x: thumb.x + thumb.width / 2 - (width / 2) * scale,
    y: thumb.y + thumb.height / 2 - (stage / 2) * scale,
    scale,
  }
}

/** 지금 보이는 사진. 받는 중이거나 실패했으면 null */
const currentImage = (el) => [...el.querySelectorAll('.tour-photo__img')].find((img) => img.offsetParent) || null

function measure(el, button) {
  const box = el.getBoundingClientRect()
  const within = (node) => {
    const r = node.getBoundingClientRect()
    return { x: r.left - box.left, y: r.top - box.top, width: r.width, height: r.height }
  }
  const thumb = within(button)
  const image = currentImage(el)
  const isFirst = image === el.querySelector('.tour-photo__img')
  const small = button.querySelector('img')
  // 방금 만든 큰 사진은 크기를 아직 모를 수 있다. 첫 사진이면 작은 사진과 같은 파일이다
  const source = image?.naturalWidth || !isFirst ? image : small
  return {
    width: box.width,
    height: box.height,
    thumb,
    radius: [button, el.querySelector('.viewer__window')].map((n) => parseFloat(getComputedStyle(n).borderTopLeftRadius) || 0),
    cover: image && source?.naturalWidth
      ? coverThumb({
          width: box.width,
          stage: image.offsetHeight,
          natural: { width: source.naturalWidth, height: source.naturalHeight },
          thumb: within(small || button), // 마우스를 올려 조금 커진 사진에서 그대로 이어진다
        })
      : null,
    // 다른 사진을 보다 닫으면 작은 사진(첫 사진)으로 바뀌는 시간을 더 준다
    fade: image && isFirst ? 0.06 : 0.2,
  }
}

/** 큰 사진이 그려질 준비가 되면 끝난다 */
const decoded = (img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve())

/**
 * 카드 하나의 사진 보기를 여닫는 움직임. 도중에 방향을 바꾸면 그 자리에서 이어 간다.
 * @param {() => HTMLElement|null} getButton 작은 사진 버튼
 */
export function createPhotoZoom(getButton) {
  /** 펼친 정도. 움직이는 동안에는 progress()로 읽는다 */
  let rest = 0
  let run = null

  const still = (el) => !el.animate || !getButton() || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  function progress() {
    if (!run?.main) return rest
    const t = clamp((run.main.currentTime || 0) / run.duration)
    return lerp(run.from, run.to, ease(t))
  }

  /** 움직임을 멈추고 그때까지 펼친 정도를 기억한다 */
  function stop() {
    rest = progress()
    const last = run
    run = null
    last?.release()
  }

  function play(el, to, duration, done) {
    const from = rest
    if (from === to) return done()
    const geometry = measure(el, getButton())
    const frames = Array.from({ length: STEPS + 1 }, (_, i) => zoomFrame(geometry, lerp(from, to, ease(i / STEPS))))
    const animate = (selector, part) =>
      el.querySelector(selector).animate(frames.map((f) => f[part]), { duration, fill: 'both' })
    // 모서리는 화면 합성만으로 바꿀 수 없어 따로 움직인다. 이것이 늦어도 사진은 끊기지 않는다
    const animations = [
      animate('.viewer__window', 'window'),
      animate('.viewer__photos', 'photos'),
      animate('.viewer__controls', 'controls'),
      animate('.viewer__window', 'corner'),
    ]
    const finish = () => {
      if (run !== mine) return
      rest = to
      run = null
      done()
      mine.release()
    }
    // 움직이는 중에 카드 크기가 바뀌면 잰 자리가 맞지 않으므로 바로 끝낸다
    const { offsetWidth, offsetHeight } = el
    const resize = new ResizeObserver(() => {
      if (el.offsetWidth !== offsetWidth || el.offsetHeight !== offsetHeight) finish()
    })
    resize.observe(el)
    const mine = {
      main: animations[0],
      from,
      to,
      duration,
      release() {
        resize.disconnect()
        animations.forEach((a) => a.cancel())
      },
    }
    run = mine
    animations[0].onfinish = finish
  }

  /** <Transition @enter>. 사진이 준비될 때까지 잠깐 작은 사진을 그대로 두었다가 펼친다 */
  function enter(el, done) {
    stop()
    if (still(el)) {
      rest = 1
      return done()
    }
    const image = currentImage(el)
    const photo = image?.closest('.tour-photo') // 바탕색은 남기고 사진만 늦게 보인다
    let timer = null
    const mine = {
      release() {
        clearTimeout(timer)
        el.style.opacity = ''
      },
    }
    run = mine
    const start = () => {
      if (run !== mine) return
      run = null
      mine.release()
      play(el, 1, OPEN_MS, done)
    }
    // 닫히던 중이면 멈춘 자리에서 바로 이어 간다
    if (!image || rest > 0) return start()
    el.style.opacity = '0'
    timer = setTimeout(() => {
      photo.style.visibility = 'hidden'
      start()
    }, READY_MS)
    decoded(image).then(() => {
      if (photo.style.visibility) {
        photo.style.visibility = ''
        photo.animate({ opacity: [0, 1] }, 160)
      }
      start()
    })
  }

  /** <Transition @leave> */
  function leave(el, done) {
    stop()
    el.inert = true
    if (still(el)) {
      rest = 0
      return done()
    }
    play(el, 0, CLOSE_MS, done)
  }

  return { enter, leave, stop }
}
