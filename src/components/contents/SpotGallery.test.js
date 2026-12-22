import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SpotGallery from './SpotGallery.vue'

const PHOTOS = ['https://t.kr/a.jpg', 'https://t.kr/b.jpg', 'https://t.kr/c.jpg']
const main = (w) => w.find('.photo__img').attributes('src')
const button = (w, name) => w.find(`button[aria-label="${name}"]`)

describe('SpotGallery', () => {
  it('앞뒤로 넘기고, 끝에서는 처음으로 돌아간다', async () => {
    const w = mount(SpotGallery, { props: { photos: PHOTOS } })
    expect(main(w)).toBe(PHOTOS[0])
    expect(w.find('.gallery__count').text()).toContain('1 / 3')
    await button(w, '앞 사진').trigger('click')
    expect(main(w)).toBe(PHOTOS[2])
    await button(w, '다음 사진').trigger('click')
    expect(main(w)).toBe(PHOTOS[0])
  })

  it('작은 사진을 누르면 그 사진을 크게 보인다', async () => {
    const w = mount(SpotGallery, { props: { photos: PHOTOS } })
    await button(w, '2번째 사진').trigger('click')
    expect(main(w)).toBe(PHOTOS[1])
    expect(w.findAll('[aria-current="true"]').map((b) => b.attributes('aria-label'))).toEqual(['2번째 사진'])
  })

  it('볼 수 없는 사진은 빼고, 한 장만 남으면 넘기는 버튼을 숨긴다', async () => {
    const w = mount(SpotGallery, { props: { photos: ['javascript:alert(1)', PHOTOS[0], PHOTOS[1]] } })
    expect(w.findAll('.gallery__thumb')).toHaveLength(2)
    await w.find('.photo__img').trigger('error')
    expect(main(w)).toBe(PHOTOS[1])
    expect(w.findAll('button')).toHaveLength(0)
    await w.find('.photo__img').trigger('error')
    expect(w.find('section').exists()).toBe(false)
  })

  it('장소가 바뀌면 첫 사진부터 보인다', async () => {
    const w = mount(SpotGallery, { props: { photos: PHOTOS } })
    await button(w, '다음 사진').trigger('click')
    await w.setProps({ photos: ['https://t.kr/x.jpg', 'https://t.kr/y.jpg'] })
    expect(main(w)).toBe('https://t.kr/x.jpg')
  })
})
