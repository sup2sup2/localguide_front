import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SpotTaste from './SpotTaste.vue'

const TASTE = {
  level: 'GOOD',
  placeCount: 12,
  saved: false,
  feature: '역사',
  shared: { name: '역사', count: 5 },
  usual: { name: '역사', count: 5 },
  region: null,
}
const show = (taste) => mount(SpotTaste, { props: { taste: taste && { ...TASTE, ...taste } } })
const filled = (w) => w.findAll('.taste__step--on').length

describe('SpotTaste', () => {
  it('잘 맞는 곳은 겹치는 특징과 지역을 센 수와 함께 알린다', () => {
    const w = show({ region: { name: '서울특별시', count: 8 } })
    expect(w.find('strong').text()).toBe('잘 맞아요')
    expect(filled(w)).toBe(3)
    expect(w.find('.taste__reason').text()).toBe(
      '지금까지 고른 12곳 가운데 5곳이 이곳처럼 역사 쪽이에요. 서울특별시에서는 8곳을 골랐어요.',
    )
    expect(w.find('.taste__source').exists()).toBe(true)
  })

  it('지역만 같으면 평소에 고르던 특징도 알린다', () => {
    const w = show({ level: 'SIMILAR', feature: '바다', shared: null, region: { name: '부산광역시', count: 4 } })
    expect(filled(w)).toBe(2)
    expect(w.find('.taste__reason').text()).toBe(
      '지금까지 고른 12곳 가운데 4곳이 이곳처럼 부산광역시에 있어요. 다만 평소에는 역사 쪽을 더 많이 골랐어요.',
    )
  })

  it('평소와 다른 곳은 무엇이 다른지 알린다', () => {
    const w = show({ level: 'DIFFERENT', feature: '바다', shared: null })
    expect(w.find('strong').text()).toBe('평소와 달라요')
    expect(filled(w)).toBe(1)
    expect(w.find('.taste__reason').text()).toBe('평소에는 역사 쪽을 많이 골랐는데, 이곳은 바다 쪽이에요.')
  })

  it('이미 고른 곳이면 그렇게 알린다', () => {
    const w = show({ saved: true, placeCount: 1 })
    expect(w.find('.taste__reason').text()).toBe('이미 코스에 담거나 좋아한 곳이에요.')
  })

  it.each([
    [{ placeCount: 1 }, '코스를 저장하거나'],
    [{ placeCount: 5, feature: null }, '정보가 아직 부족해요'],
    [{ placeCount: 5 }, '취향을 알기 어려워요'],
  ])('판단할 수 없으면 이유를 알리고 눈금을 비운다 %#', (taste, text) => {
    const w = show({ level: 'UNKNOWN', shared: null, usual: null, ...taste })
    expect(w.find('strong').text()).toBe('아직 몰라요')
    expect(filled(w)).toBe(0)
    expect(w.find('.taste__reason').text()).toContain(text)
    expect(w.find('.taste__source').exists()).toBe(false)
  })

  it('서버가 계산하지 못했거나 모르는 단계면 아무것도 보이지 않는다', () => {
    expect(show(null).find('section').exists()).toBe(false)
    expect(show({ level: 'NEW' }).find('section').exists()).toBe(false)
  })
})
