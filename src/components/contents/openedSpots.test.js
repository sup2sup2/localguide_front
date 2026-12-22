import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isSpotOpened, rememberOpenedSpot } from './openedSpots'

beforeEach(() => localStorage.clear())

describe('openedSpots', () => {
  it('회원마다 따로 기억한다', () => {
    rememberOpenedSpot('1', '7')
    expect(isSpotOpened('1', '7')).toBe(true)
    expect(isSpotOpened('1', '8')).toBe(false)
    expect(isSpotOpened('2', '7')).toBe(false)
    expect(isSpotOpened(undefined, '7')).toBe(false)
  })

  it('오래전에 펼친 장소부터 지운다', () => {
    for (let i = 0; i < 200; i++) rememberOpenedSpot('1', String(i))
    rememberOpenedSpot('1', '0')
    rememberOpenedSpot('1', '200')
    expect(isSpotOpened('1', '0')).toBe(true)
    expect(isSpotOpened('1', '1')).toBe(false)
    expect(isSpotOpened('1', '2')).toBe(true)
  })

  it('저장된 값이 깨졌거나 저장소를 못 써도 멈추지 않는다', () => {
    localStorage.setItem('masil-opened-spots:1', '{')
    expect(isSpotOpened('1', '7')).toBe(false)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    try {
      expect(() => rememberOpenedSpot('1', '7')).not.toThrow()
    } finally {
      spy.mockRestore()
    }
  })
})
