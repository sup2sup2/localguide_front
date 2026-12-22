import { afterEach, describe, expect, it, vi } from 'vitest'
import { shrinkPhoto } from './shrinkPhoto'

const photo = (name = 'a.png') => new File(['x'.repeat(1000)], name, { type: 'image/png' })

/** 브라우저의 그리기 기능을 흉내 낸다. 그린 크기를 돌려준다. */
function stubDrawing(width, height, blob = new Blob(['small'], { type: 'image/jpeg' })) {
  const drawn = {}
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close: () => (drawn.closed = true) })))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn() })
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

  it('읽지 못하는 사진이나 기능이 없는 브라우저에서도 원본을 올린다', async () => {
    const file = photo()
    expect(await shrinkPhoto(file)).toBe(file)
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('x')))
    expect(await shrinkPhoto(file)).toBe(file)
  })
})
