import { mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SpotNearby from './SpotNearby.vue'

const near = (spotId, title, contentTypeId, distance) => ({
  spotId,
  title,
  contentTypeId,
  distance,
  addr1: null,
  firstImage: `https://t.kr/${spotId}.jpg`,
})
const SIGHTS = [near('8', '완도타워', 12, 538), near('9', '완도향교', 14, 1240)]
const FOODS = [near('10', '미락식당', 39, 534)]
const mountNearby = (props = {}) =>
  mount(SpotNearby, {
    props: { spotId: '7', sights: SIGHTS, foods: FOODS, ...props },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
const pick = (w, name) => w.find(`button[aria-label="${name} 코스에 담기"]`)
const courseLink = (w) => w.findAllComponents(RouterLinkStub).find((a) => a.text().includes('코스 만들기'))

describe('SpotNearby', () => {
  it('관광지와 맛집을 나눠 거리와 함께 보이고 상세로 잇는다', () => {
    const w = mountNearby()
    expect(w.findAll('h3').map((h) => h.text())).toEqual(['관광지', '맛집'])
    expect(w.findAll('.nearby__name').map((n) => n.text())).toEqual(['완도타워', '완도향교', '미락식당'])
    expect(w.findAll('.nearby__meta')[1].text()).toContain('1.2km')
    expect(w.findComponent(RouterLinkStub).props('to')).toBe('/places/8')
  })

  it('사진을 받지 못하면 그 자리에 "사진 없음"을 보이고 링크는 둔다', async () => {
    const w = mountNearby()
    await w.findAll('.nearby__item')[0].find('img').trigger('error')
    expect(w.findAll('.nearby__item').map((i) => i.find('img').exists())).toEqual([false, true, true])
    expect(w.findAll('.nearby__photo').map((p) => p.text())).toEqual(['사진 없음', '', ''])
    expect(w.find('.nearby__photo > [aria-hidden="true"]').exists()).toBe(true) // 링크 이름에 끼지 않는다
    // 다른 장소의 근처에 같은 사진이 다시 나와도 깨진 그림을 보이지 않는다
    await w.setProps({ spotId: '20', sights: [SIGHTS[1], SIGHTS[0]] })
    expect(w.findAll('.nearby__item').map((i) => i.find('img').exists())).toEqual([true, false, true])
  })

  it('고른 순서대로 지금 장소 뒤에 붙여 코스 만들기로 넘긴다', async () => {
    const w = mountNearby()
    expect(courseLink(w)).toBeUndefined()
    await pick(w, '미락식당').trigger('click')
    await pick(w, '완도타워').trigger('click')
    expect(pick(w, '미락식당').attributes('aria-pressed')).toBe('true')
    expect(courseLink(w).text()).toBe('이곳과 고른 2곳으로 코스 만들기')
    expect(courseLink(w).props('to')).toEqual({ path: '/courses/new', query: { spotId: ['7', '10', '8'] } })
    await pick(w, '미락식당').trigger('click')
    expect(courseLink(w).props('to').query.spotId).toEqual(['7', '8'])
  })

  it('장소가 바뀌면 고른 것을 비운다', async () => {
    const w = mountNearby()
    await pick(w, '완도타워').trigger('click')
    await w.setProps({ spotId: '20' })
    expect(courseLink(w)).toBeUndefined()
  })

  it('한쪽만 있으면 그쪽만, 둘 다 없으면 자리를 비운다', async () => {
    const w = mountNearby({ sights: [] })
    expect(w.findAll('h3').map((h) => h.text())).toEqual(['맛집'])
    await w.setProps({ foods: [] })
    expect(w.find('section').exists()).toBe(false)
  })
})
