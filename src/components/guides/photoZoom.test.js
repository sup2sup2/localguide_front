import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/files', () => ({ downloadBlob: vi.fn(async (id) => new File(['x'], id)) }))

const { default: GuideCard } = await import('./GuideCard.vue')
const { coverThumb, ease, zoomFrame } = await import('./photoZoom')

const numbers = (text) => text.match(/-?[\d.]+(e-?\d+)?/g).map(Number)

describe('모양 계산', () => {
  const thumb = { x: 250, y: 20, width: 88, height: 88 }
  const cover = coverThumb({ width: 358, stage: 240, natural: { width: 4000, height: 3000 }, thumb })
  const geometry = { width: 358, height: 300, thumb, radius: [12, 13], cover, fade: 0.06 }

  it('사진은 작은 사진 자리의 가운데를 꽉 채우는 크기에서 시작한다', () => {
    expect(240 * cover.scale).toBeCloseTo(88) // 가로 사진이라 높이를 맞춘다
    expect(cover.x + (358 / 2) * cover.scale).toBeCloseTo(294)
    expect(cover.y + (240 / 2) * cover.scale).toBeCloseTo(64)
  })

  it.each([0, 0.3, 0.7, 1])('펼친 정도 %s: 사진이 찌그러지지 않고 모서리가 둥근 원으로 남는다', (p) => {
    const frame = zoomFrame(geometry, p)
    const [, , sx, sy] = numbers(frame.window.transform)
    const [, , kx, ky] = numbers(frame.photos.transform)
    expect(sx * kx).toBeCloseTo(sy * ky)
    const [rx, ry] = numbers(frame.corner.borderRadius)
    expect(rx * sx).toBeCloseTo(12 + p)
    expect(ry * sy).toBeCloseTo(12 + p)
  })

  it('작은 사진 자리에서 시작해 제자리에서 끝난다', () => {
    expect(numbers(zoomFrame(geometry, 0).window.transform)).toEqual([250, 20, 88 / 358, 88 / 300])
    expect(numbers(zoomFrame(geometry, 1).window.transform)).toEqual([0, 0, 1, 1])
    expect(numbers(zoomFrame(geometry, 1).photos.transform)).toEqual([0, 0, 1, 1])
    expect([ease(0), ease(1)]).toEqual([0, 1])
  })
})

describe('여닫는 움직임', () => {
  let wrapper
  let running
  let reduced
  const widths = () => running.filter((a) => a.el.className === 'viewer__window' && a.frames[0].transform)
  const scaleX = (frame) => numbers(frame.transform)[2]
  const settle = async () => {
    await flushPromises()
    await flushPromises()
  }

  beforeEach(async () => {
    running = []
    reduced = false
    URL.createObjectURL = vi.fn((blob) => `blob:${blob.name}`)
    URL.revokeObjectURL = vi.fn()
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      return this.className.includes?.('guide-card__photo')
        ? { left: 250, top: 20, width: 100, height: 100 }
        : { left: 0, top: 0, width: 400, height: 300 }
    })
    Element.prototype.animate = function (frames) {
      const animation = { el: this, frames, currentTime: 0, cancel: vi.fn() }
      running.push(animation)
      return animation
    }
    Element.prototype.scrollIntoView = vi.fn()
    wrapper = mount(GuideCard, {
      props: { item: { recruitId: '3', title: '산책', meetingAt: '2099-12-25T10:00:00', status: 'OPEN', images: [{ fileId: 'a' }, { fileId: 'b' }] } },
      global: { stubs: { RouterLink: RouterLinkStub, transition: false } },
      attachTo: document.body,
    })
    await settle()
  })

  afterEach(() => {
    wrapper.unmount()
    delete Element.prototype.animate
    delete Element.prototype.scrollIntoView
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const open = async () => {
    await wrapper.find('.guide-card__photo').trigger('click')
    await settle()
  }
  const close = async () => {
    await wrapper.find('.viewer__back').trigger('click')
    await settle()
  }

  it('다 펼친 뒤에 스크롤하고, 다 줄어든 뒤에 사라진다', async () => {
    await open()
    const [opening] = widths()
    expect(scaleX(opening.frames[0])).toBe(0.25)
    expect(scaleX(opening.frames.at(-1))).toBe(1)
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    opening.onfinish()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' })

    await close()
    const closing = widths()[1]
    expect(scaleX(closing.frames.at(-1))).toBe(0.25)
    expect(wrapper.find('.viewer').exists()).toBe(true)
    expect(document.activeElement).toBe(wrapper.find('.guide-card__photo').element)
    closing.onfinish()
    expect(wrapper.find('.viewer').exists()).toBe(false)
  })

  it('여는 중에 닫고 닫는 중에 다시 열면 그 자리에서 이어 간다', async () => {
    await open()
    const [opening] = widths()
    opening.currentTime = 160
    await close()
    const closing = widths()[1]
    const middle = 0.25 + 0.75 * ease(0.5)
    expect(scaleX(closing.frames[0])).toBeCloseTo(middle)
    expect(opening.cancel).toHaveBeenCalled()
    await open()
    expect(wrapper.findAll('.viewer')).toHaveLength(1)
    expect(scaleX(widths()[2].frames[0])).toBeCloseTo(middle)
    closing.onfinish() // 멈춘 움직임이 뒤늦게 끝나도 다시 연 사진을 닫지 않는다
    expect(wrapper.find('.viewer').exists()).toBe(true)
  })

  it('움직임을 줄이면 바로 여닫는다', async () => {
    reduced = true
    await open()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' })
    await close()
    expect(wrapper.find('.viewer').exists()).toBe(false)
    expect(running).toHaveLength(0)
  })
})
