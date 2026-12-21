import { describe, expect, it } from 'vitest'
import { isValidLatLng, toLatLngs } from './geo'

describe('isValidLatLng', () => {
  it('범위 안의 숫자만 받는다', () => {
    expect(isValidLatLng(37.57, 126.98)).toBe(true)
    expect(isValidLatLng(-90, 180)).toBe(true)
    expect(isValidLatLng(91, 126)).toBe(false)
    expect(isValidLatLng(37, -181)).toBe(false)
    expect(isValidLatLng('37', 126)).toBe(false)
    expect(isValidLatLng(null, 126)).toBe(false)
    expect(isValidLatLng(NaN, 126)).toBe(false)
  })

  it('(0, 0)은 빈 좌표로 본다', () => {
    expect(isValidLatLng(0, 0)).toBe(false)
  })
})

describe('toLatLngs', () => {
  it('[lng, lat]를 [lat, lng]로 뒤집는다', () => {
    expect(
      toLatLngs([
        [126.978, 37.5665],
        [126.98, 37.57],
      ]),
    ).toEqual([
      [37.5665, 126.978],
      [37.57, 126.98],
    ])
  })

  it('형식이 틀리거나 범위를 벗어난 점은 뺀다', () => {
    expect(toLatLngs([[126.9, 37.5], null, [126.9], ['126', '37'], [37.5, 126.9], [0, 0], [127, 37.6]])).toEqual([
      [37.5, 126.9],
      [37.6, 127],
    ])
  })

  it('배열이 아니면 빈 배열', () => {
    expect(toLatLngs(null)).toEqual([])
    expect(toLatLngs(undefined)).toEqual([])
    expect(toLatLngs('x')).toEqual([])
  })
})
