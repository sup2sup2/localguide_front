import { afterEach, describe, expect, it, vi } from 'vitest'
import { shrinkPhoto } from './shrinkPhoto'

const photo = (name = 'a.png') => new File(['x'.repeat(1000)], name, { type: 'image/png' })

/** 브라우저의 그리기 기능을 흉내 낸다. 그린 크기를 돌려준다. */
function stubDrawing(width, height, blob = new Blob(['small'], { type: 'image/jpeg' }), alpha = 255) {
  const drawn = {}
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close: () => (drawn.closed = true) })))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray([9, 9, 9, 255, 9, 9, 9, alpha]) }),
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function toBlob(done) {
    Object.assign(drawn, { width: this.width, height: this.height })
    done(blob)
  })
  return drawn
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('shrinkPhoto', () => {
  it('큰 사진은 비율을 지켜 긴 변 1600px JPEG로 줄인다', async () => {
    const drawn = stubDrawing(3000, 4000)
    const small = await shrinkPhoto(photo('산책.png'))
    expect(drawn).toEqual({ width: 1200, height: 1600, closed: true })
    expect(small.name).toBe('산책.jpg')
    expect(small.type).toBe('image/jpeg')
  })

  it('작은 사진, gif, 줄여도 커지는 사진은 그대로 둔다', async () => {
    const file = photo()
    stubDrawing(1600, 900)
    expect(await shrinkPhoto(file)).toBe(file)
    stubDrawing(4000, 3000)
    const gif = photo('a.GIF')
    expect(await shrinkPhoto(gif)).toBe(gif)
    stubDrawing(4000, 3000, new Blob(['x'.repeat(2000)]))
    expect(await shrinkPhoto(file)).toBe(file)
  })

  it('투명한 곳이 있는 사진은 배경이 바뀌지 않게 그대로 두고, 투명한 곳이 없는 PNG·WebP는 줄인다', async () => {
    const file = photo()
    stubDrawing(4000, 3000, undefined, 254)
    expect(await shrinkPhoto(file)).toBe(file)
    stubDrawing(4000, 3000)
    expect((await shrinkPhoto(file)).name).toBe('a.jpg')
    expect((await shrinkPhoto(photo('b.webp'))).name).toBe('b.jpg')
  })

  const bytes = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)))
  const webp = (flags) => bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0, flags, 0, 0, 0], Array(1000).fill(0))
  const png = (...chunks) =>
    bytes([0x89], 'PNG', [13, 10, 26, 10], ...chunks.flatMap((name) => [[0, 0, 0, 4], name, [0, 0, 0, 0], [0, 0, 0, 0]]), Array(1000).fill(0))

  it.each([
    ['움직이는 WebP', 'a.webp', webp(0x02), true],
    ['움직이지 않는 WebP', 'a.webp', webp(0x08), false],
    ['움직이는 PNG', 'a.png', png('IHDR', 'acTL', 'IDAT'), true],
    ['움직이지 않는 PNG', 'a.png', png('IHDR', 'IDAT', 'acTL'), false],
    ['이름만 jpg인 GIF', 'a.jpg', bytes('GIF89a', Array(1000).fill(0)), true],
  ])('%s', async (_, name, data, kept) => {
    stubDrawing(4000, 3000)
    const file = new File([data], name)
    expect((await shrinkPhoto(file)) === file).toBe(kept)
  })

  const jpeg = bytes([0xff, 0xd8, 0xff, 0xe1], Array(1000).fill(0))
  it('이름과 상관없이 내용이 JPEG면 투명한 곳을 찾지 않고, 앞부분만 읽는다', async () => {
    stubDrawing(4000, 3000)
    const context = HTMLCanvasElement.prototype.getContext()
    context.getImageData = vi.fn()
    for (const name of ['a.jpg', 'a.png']) {
      const file = new File([jpeg], name)
      file.arrayBuffer = vi.fn() // 전체를 읽는 것
      expect((await shrinkPhoto(file)).name).toBe('a.jpg')
      expect(file.arrayBuffer).not.toHaveBeenCalled()
    }
    expect(context.getImageData).not.toHaveBeenCalled()
  })

  it.each([
    ['PNG', png('IHDR', 'IDAT')],
    ['WebP', webp(0x10)],
  ])('이름만 jpg인 투명한 %s도 그대로 둔다', async (_, data) => {
    stubDrawing(4000, 3000, undefined, 254)
    const file = new File([data], 'a.jpg', { type: 'image/jpeg' })
    expect(await shrinkPhoto(file)).toBe(file)
  })

  it('읽지 못하는 사진이나 기능이 없는 브라우저에서도 원본을 올린다', async () => {
    const file = photo()
    expect(await shrinkPhoto(file)).toBe(file)
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('x')))
    expect(await shrinkPhoto(file)).toBe(file)
  })
})
