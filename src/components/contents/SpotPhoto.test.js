import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SpotPhoto from './SpotPhoto.vue'

const SMALL = 'https://tong.visitkorea.or.kr/cms/resource/80/4276080_image2_1.jpg'
const ORIGINAL = 'https://tong.visitkorea.or.kr/cms/resource/80/4276080_image1_1.jpg'

// jsdom은 사진을 받지 않으므로 원본을 미리 받는 Image를 대역으로 바꾼다.
let requested = []
/** 사진 틀의 크기. jsdom은 배치를 하지 않으므로 직접 정한다 */
let frame = { width: 0, height: 0 }
let resized = []
const resize = (width, height = width / 1.5) => {
  frame = { width, height }
  resized.forEach((notify) => notify())
}
beforeEach(() => {
  requested = []
  resized = []
  frame = { width: 1200, height: 800 }
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => frame.width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => frame.height)
  vi.stubGlobal('devicePixelRatio', 1)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(notify) {
        this.notify = notify
      }
      observe() {
        resized.push(this.notify)
        this.notify() // 브라우저도 지켜보기 시작하면 한 번 알린다
      }
      disconnect() {
        resized = resized.filter((n) => n !== this.notify)
      }
    },
  )
  vi.stubGlobal(
    'Image',
    class {
      constructor() {
        requested.push(this)
      }
    },
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const shown = (w) => w.find('.photo__img').attributes('src')

async function loaded(w, width, height) {
  const img = w.find('.photo__img')
  Object.defineProperty(img.element, 'naturalWidth', { value: width, configurable: true })
  Object.defineProperty(img.element, 'naturalHeight', { value: height, configurable: true })
  await img.trigger('load')
}

describe('SpotPhoto', () => {
  it('줄인 사진을 먼저 보이고, 더 큰 원본이 받아지면 바꾼다', async () => {
    const w = mount(SpotPhoto, { props: { src: SMALL } })
    expect(shown(w)).toBe(SMALL)
    await loaded(w, 940, 627)
    expect(requested.map((i) => i.src)).toEqual([ORIGINAL])
    expect(shown(w)).toBe(SMALL)

    Object.assign(requested[0], { naturalWidth: 1620 }).onload()
    await w.vm.$nextTick()
    expect(shown(w)).toBe(ORIGINAL)

    // 바꾼 뒤에는 다시 찾지 않고, 원본이 실패하면 처음 사진으로 돌아간다
    await loaded(w, 1620, 1080)
    expect(requested).toHaveLength(1)
    await w.find('.photo__img').trigger('error')
    expect(shown(w)).toBe(SMALL)
    await loaded(w, 940, 627)
    expect(requested).toHaveLength(1)
  })

  it.each([
    ['폭 390, 배율 3(2까지만 센다)', 390, 3, 0],
    ['폭 648, 배율 1', 648, 1, 0],
    ['폭 648, 배율 2', 648, 2, 1],
    ['폭 1000, 배율 1', 1000, 1, 1],
  ])('줄인 사진으로 모자랄 때만 원본을 받는다: %s', async (_name, width, scale, times) => {
    vi.stubGlobal('devicePixelRatio', scale)
    frame = { width, height: width / 1.5 }
    const w = mount(SpotPhoto, { props: { src: SMALL } })
    await loaded(w, 940, 627)
    expect(requested).toHaveLength(times)
  })

  it('세로 사진은 틀이 아니라 실제로 보이는 폭으로 잰다', async () => {
    vi.stubGlobal('devicePixelRatio', 2)
    frame = { width: 560, height: 560 }
    const w = mount(SpotPhoto, { props: { src: SMALL } })
    await loaded(w, 627, 940) // 560 높이에 맞춰 폭 374px로 보인다
    expect(requested).toHaveLength(1)
    const wide = mount(SpotPhoto, { props: { src: SMALL } })
    await loaded(wide, 800, 1200)
    expect(requested).toHaveLength(1)
  })

  it('화면이 넓어져 모자라면 그때 한 번 받고, 다시 좁아져도 큰 사진을 그대로 둔다', async () => {
    vi.stubGlobal('devicePixelRatio', 2)
    frame = { width: 368, height: 245 }
    const w = mount(SpotPhoto, { props: { src: SMALL } })
    await loaded(w, 940, 627)
    resize(400)
    expect(requested).toHaveLength(0)
    resize(836)
    resize(900)
    expect(requested).toHaveLength(1)
    Object.assign(requested[0], { naturalWidth: 1620 }).onload()
    await w.vm.$nextTick()
    await loaded(w, 1620, 1080)
    resize(368)
    await w.vm.$nextTick()
    expect(shown(w)).toBe(ORIGINAL)
    expect(requested).toHaveLength(1)
  })

  it('원본이 더 크지 않거나, 그사이 다른 장소로 바뀌었으면 그대로 둔다', async () => {
    const w = mount(SpotPhoto, { props: { src: SMALL } })
    await loaded(w, 940, 627)
    Object.assign(requested[0], { naturalWidth: 940 }).onload()
    await w.vm.$nextTick()
    expect(shown(w)).toBe(SMALL)

    const next = 'https://tong.visitkorea.or.kr/cms/resource/1/1.jpg'
    await w.setProps({ src: next })
    Object.assign(requested[0], { naturalWidth: 1620 }).onload()
    await w.vm.$nextTick()
    expect(shown(w)).toBe(next)
    // 이름 규칙이 다르면 원본을 찾지 않는다
    await loaded(w, 940, 627)
    expect(requested).toHaveLength(1)
  })

  it('틀을 사진 비율에 맞추고, 세로 사진은 정사각형 틀에 담는다', async () => {
    const w = mount(SpotPhoto, { props: { src: SMALL } })
    const ratio = () => Number(w.find('.photo').element.style.aspectRatio.split('/')[0])
    expect(ratio()).toBeCloseTo(1.5)
    await loaded(w, 940, 470)
    expect(ratio()).toBeCloseTo(2)
    await loaded(w, 503, 627)
    expect(ratio()).toBe(1)
  })

  it('주소가 없거나 받지 못하면 자리도 차지하지 않는다', async () => {
    const w = mount(SpotPhoto, { props: { src: 'javascript:alert(1)' } })
    expect(w.find('.photo').exists()).toBe(false)
    await w.setProps({ src: SMALL })
    await w.find('.photo__img').trigger('error')
    expect(w.find('.photo').exists()).toBe(false)
  })
})
