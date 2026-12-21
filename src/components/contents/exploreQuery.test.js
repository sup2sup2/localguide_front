import { describe, expect, it } from 'vitest'
import {
  DEFAULT_STATE,
  clipKeyword,
  hasFilters,
  parseExploreQuery,
  sameQuery,
  toContentParams,
  toExploreQuery,
} from './exploreQuery'
import { pageItems } from './pagination'

describe('parseExploreQuery', () => {
  it('올바른 값을 그대로 읽는다', () => {
    expect(
      parseExploreQuery({
        source: 'LOCAL',
        sidoCode: '11',
        sigunguCode: '11110',
        contentTypeId: '39',
        keyword: '  국수 ',
        sort: 'likes',
        page: '3',
      }),
    ).toEqual({
      source: 'LOCAL',
      sidoCode: '11',
      sigunguCode: '11110',
      contentTypeId: 39,
      keyword: '국수',
      sort: 'likes',
      page: 3,
    })
  })

  it('빈 쿼리는 기본값', () => {
    expect(parseExploreQuery({})).toEqual(DEFAULT_STATE)
  })

  it('모르는 값과 범위 밖 값은 기본값으로 보정한다', () => {
    expect(
      parseExploreQuery({
        source: 'BLOG',
        sidoCode: '1',
        contentTypeId: '99',
        sort: 'random',
        page: 'abc',
      }),
    ).toEqual(DEFAULT_STATE)
    expect(parseExploreQuery({ page: '0' }).page).toBe(1)
    expect(parseExploreQuery({ page: '-2' }).page).toBe(1)
    expect(parseExploreQuery({ page: '2.5' }).page).toBe(1)
    expect(parseExploreQuery({ page: '1000' }).page).toBe(1000)
    // 1000쪽보다 크면 볼 수 있는 마지막 쪽(1000)으로
    expect(parseExploreQuery({ page: '1001' }).page).toBe(1000)
    expect(parseExploreQuery({ page: '99999999999999999999' }).page).toBe(1000)
    expect(toExploreQuery({ page: 4500 })).toEqual({ page: '1000' })
    expect(parseExploreQuery({ contentTypeId: '12abc' }).contentTypeId).toBeNull()
  })

  it('시/군/구는 같은 시/도와 함께 있을 때만 받는다', () => {
    expect(parseExploreQuery({ sigunguCode: '11110' }).sigunguCode).toBe('')
    expect(parseExploreQuery({ sidoCode: '26', sigunguCode: '11110' }).sigunguCode).toBe('')
    expect(parseExploreQuery({ sidoCode: '11', sigunguCode: '1111' }).sigunguCode).toBe('')
  })

  it('키워드는 100자로 자르고, 배열 쿼리는 첫 값만 본다', () => {
    expect(parseExploreQuery({ keyword: '가'.repeat(120) }).keyword).toHaveLength(100)
    expect(parseExploreQuery({ source: ['TOUR', 'LOCAL'] }).source).toBe('TOUR')
  })

  it('키워드는 코드 포인트 기준으로 잘라 서로게이트 쌍을 깨지 않는다', () => {
    const fits = 'a'.repeat(99) + '😀' // 코드 포인트 100개, UTF-16 101개
    const parsed = parseExploreQuery({ keyword: fits }).keyword
    expect(parsed).toBe(fits)
    expect(() => encodeURIComponent(parsed)).not.toThrow()
    expect(() => toExploreQuery({ keyword: fits })).not.toThrow()
    expect(toExploreQuery({ keyword: fits }).keyword).toBe(fits)

    const over = 'a'.repeat(99) + '😀😀'
    expect(clipKeyword(over)).toBe(fits)
    const cut = clipKeyword('a'.repeat(100) + '😀')
    expect(cut).toBe('a'.repeat(100))
    expect(() => encodeURIComponent(clipKeyword('a'.repeat(99) + '😀'.repeat(3)))).not.toThrow()
  })
})

describe('toExploreQuery', () => {
  it('기본값은 빼고 문자열로 만든다', () => {
    expect(toExploreQuery(DEFAULT_STATE)).toEqual({})
    expect(toExploreQuery({ source: 'TOUR', contentTypeId: 12, page: 2, keyword: ' 궁 ' })).toEqual({
      source: 'TOUR',
      contentTypeId: '12',
      page: '2',
      keyword: '궁',
    })
  })

  it('시/도 없이 시/군/구만 넣지 않는다', () => {
    expect(toExploreQuery({ sigunguCode: '11110' })).toEqual({})
  })

  it('읽고 다시 쓰면 같은 쿼리가 된다', () => {
    const q = { source: 'LOCAL', sidoCode: '11', sigunguCode: '11110', contentTypeId: '39', keyword: '국수', sort: 'title', page: '4' }
    expect(sameQuery(toExploreQuery(parseExploreQuery(q)), q)).toBe(true)
  })
})

describe('sameQuery / toContentParams / hasFilters', () => {
  it('키 순서는 무시하고 배열 값은 다르게 본다', () => {
    expect(sameQuery({ a: '1', b: '2' }, { b: '2', a: '1' })).toBe(true)
    expect(sameQuery({ a: '1' }, { a: '1', b: '2' })).toBe(false)
    expect(sameQuery({ a: ['1'] }, { a: ['1'] })).toBe(false)
  })

  it('API 파라미터는 기본값을 빼고 page는 항상 넣는다', () => {
    expect(toContentParams(DEFAULT_STATE)).toEqual({ page: 1 })
    expect(toContentParams({ ...DEFAULT_STATE, contentTypeId: 14, sort: 'likes', page: 2 })).toEqual({
      contentTypeId: 14,
      sort: 'likes',
      page: 2,
    })
  })

  it('쪽 번호만 다르면 조건이 없는 것으로 본다', () => {
    expect(hasFilters({ ...DEFAULT_STATE, page: 3 })).toBe(false)
    expect(hasFilters({ ...DEFAULT_STATE, sort: 'title' })).toBe(true)
  })
})

describe('pageItems', () => {
  it('쪽이 적으면 모두 보인다', () => {
    expect(pageItems(1, 1)).toEqual([1])
    expect(pageItems(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('많으면 처음·끝과 현재 근처만 보이고 사이는 생략한다', () => {
    expect(pageItems(1, 20)).toEqual([1, 2, 3, 4, 5, 'gap-end', 20])
    expect(pageItems(10, 20)).toEqual([1, 'gap-start', 9, 10, 11, 'gap-end', 20])
    expect(pageItems(20, 20)).toEqual([1, 'gap-start', 16, 17, 18, 19, 20])
    expect(pageItems(4, 20)).toEqual([1, 2, 3, 4, 5, 'gap-end', 20])
    expect(pageItems(17, 20)).toEqual([1, 'gap-start', 16, 17, 18, 19, 20])
  })

  it('잘못된 값은 범위 안으로', () => {
    expect(pageItems(99, 3)).toEqual([1, 2, 3])
    expect(pageItems(1, 0)).toEqual([])
  })
})
