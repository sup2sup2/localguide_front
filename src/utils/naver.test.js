import { describe, expect, it } from 'vitest'
import { naverLinks, naverQuery } from './naver'

describe('naverQuery', () => {
  it.each([
    ['다도해 일출공원', '전남광주통합특별시 완도군', '다도해 일출공원 완도군'],
    ['코믹월드 341 일산', '경기도 고양시 일산서구', '코믹월드 341 일산 고양시'],
    ['카페 팡시온(팡시온카페)', '대전광역시 동구', '카페 팡시온 대전 동구'],
    ['[서울둘레길 9코스] 대모·구룡산코스', '서울특별시 강남구', '대모·구룡산코스 서울 강남구'],
    ['세종호수공원', '세종특별자치시', '세종호수공원 세종'],
    ['경복궁', null, '경복궁'],
    ['(구)서울역사', '서울특별시 중구', '서울역사 서울 중구'],
    ['[축제]', '강원특별자치도', '[축제] 강원'],
    ['', '경기도', ''],
  ])('%s, %s → %s', (title, region, query) => {
    expect(naverQuery(title, region)).toBe(query)
  })
})

it('naverLinks는 검색어를 주소에 안전하게 넣는다', () => {
  const { search, blog } = naverLinks('A&B 카페')
  expect(search).toBe('https://search.naver.com/search.naver?query=A%26B%20%EC%B9%B4%ED%8E%98')
  expect(new URL(blog).searchParams.get('query')).toBe('A&B 카페')
  expect(new URL(blog).searchParams.get('ssc')).toBe('tab.blog.all')
})
