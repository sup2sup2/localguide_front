import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import ContentCard from './ContentCard.vue'

const Blank = { template: '<div />' }
let wrapper = null

function mountCard(item) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/places/:spotId', component: Blank },
      { path: '/posts/:postId', component: Blank },
    ],
  })
  wrapper = mount(ContentCard, { props: { item }, global: { plugins: [router] } })
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

const TOUR = {
  source: 'TOUR',
  id: '101',
  title: '경복궁',
  regionCode: '11110',
  regionName: '서울특별시 종로구',
  contentTypeId: 12,
  address: '서울특별시 종로구 사직로 161',
  thumbnailUrl: 'https://tong.visitkorea.or.kr/a.jpg',
  sortAt: '2026-12-01T09:00:00',
  likeCount: null,
}

const LOCAL = {
  source: 'LOCAL',
  id: '7',
  title: '서촌 골목 손칼국수 집',
  regionCode: '11110',
  regionName: '서울특별시 종로구',
  contentTypeId: 39,
  address: '',
  thumbnailUrl: null,
  sortAt: '2026-12-02T09:00:00',
  likeCount: 1248,
}

describe('ContentCard', () => {
  it('TOUR: 제목이 /places/:id 링크의 이름이고, 이미지는 장식이다', () => {
    const w = mountCard(TOUR)
    const links = w.findAll('a')
    expect(links).toHaveLength(1)
    expect(links[0].attributes('href')).toBe('/places/101')
    expect(links[0].text()).toBe('경복궁')
    expect(w.find('h3').text()).toBe('경복궁')

    const img = w.find('img')
    expect(img.attributes('src')).toBe(TOUR.thumbnailUrl)
    expect(img.attributes('alt')).toBe('')
    expect(img.attributes('loading')).toBe('lazy')
    expect(img.attributes('decoding')).toBe('async')
    expect(img.attributes('referrerpolicy')).toBe('no-referrer')
    expect(w.find('.content-card__media').attributes('aria-hidden')).toBe('true')

    expect(w.find('.tag--tour').text()).toBe('관광공사')
    expect(w.text()).toContain('관광지')
    expect(w.text()).toContain('서울특별시 종로구 사직로 161')
  })

  it('TOUR: 이미지를 못 불러오면 틴트 위에 "사진 없음"을 보이고, 불러오는 동안에는 보이지 않는다', async () => {
    const w = mountCard(TOUR)
    expect(w.text()).not.toContain('사진 없음')
    await w.find('img').trigger('error')
    expect(w.find('img').exists()).toBe(false)
    expect(w.find('.content-card__media--tour').text()).toBe('사진 없음')

    await w.setProps({ item: { ...TOUR, id: '102', thumbnailUrl: 'https://tong.visitkorea.or.kr/b.jpg' } })
    expect(w.find('img').exists()).toBe(true)
    expect(w.text()).not.toContain('사진 없음')
  })

  it('TOUR: 이미지가 없으면 img를 그리지 않는다', () => {
    const w = mountCard({ ...TOUR, thumbnailUrl: null })
    expect(w.find('img').exists()).toBe(false)
  })

  it('LOCAL: 제목이 /posts/:id 링크이고 좋아요 수를 보여 준다', () => {
    const w = mountCard(LOCAL)
    expect(w.element.tagName).toBe('ARTICLE')
    expect(w.find('a').attributes('href')).toBe('/posts/7')
    expect(w.find('a').text()).toBe(LOCAL.title)
    expect(w.find('img').exists()).toBe(false)
    expect(w.find('.content-card__media--local').text()).toBe('사진 없음')
    expect(w.find('.content-card__media--local').attributes('aria-hidden')).toBe('true')
    expect(w.find('.tag--local').text()).toBe('현지인')
    expect(w.text()).toContain('음식점')
    expect(w.find('.content-card__meta').text()).toBe('서울특별시 종로구, 좋아요 1,248')
  })

  it('LOCAL: 대표 사진과 댓글 수를 보여 준다', () => {
    const w = mountCard({ ...LOCAL, thumbnailUrl: '/api/v1/files/31/download', commentCount: 3 })
    expect(w.find('img').attributes('src')).toBe('/api/v1/files/31/download')
    expect(w.find('.content-card__meta').text()).toBe('서울특별시 종로구, 좋아요 1,248, 댓글 3')
  })

  it('LOCAL: 파일 API 경로가 아닌 이미지는 그리지 않는다', () => {
    const w = mountCard({ ...LOCAL, thumbnailUrl: 'https://example.com/a.jpg' })
    expect(w.find('img').exists()).toBe(false)
  })
})
