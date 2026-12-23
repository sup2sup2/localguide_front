// 홈과 마실 코스의 목록 조건 ↔ URL 쿼리.
// 기본값은 쿼리에서 빼고, 모르는 값·범위 밖 값은 기본값으로 보정한다.
import { CONTENT_TYPES } from '@/utils/contentTypes'

export const KEYWORD_MAX = 100
export const PAGE_MAX = 1000 // 백엔드 허용 범위 1~1000. totalPages에는 상한이 없으므로 쪽 이동도 여기까지만

/**
 * 키워드를 앞뒤 공백을 지우고 코드 포인트 기준 KEYWORD_MAX자로 자른다.
 * 백엔드도 코드 포인트(codePointCount)로 세고, UTF-16 단위로 자르면 이모지 같은 서로게이트 쌍이 깨진다.
 * @param {*} value
 * @returns {string}
 */
export function clipKeyword(value) {
  if (typeof value !== 'string') return ''
  return Array.from(value.trim()).slice(0, KEYWORD_MAX).join('').trim()
}

export const SORT_OPTIONS = [
  { value: 'latest', label: '최신순' },
  { value: 'title', label: '이름순' },
  { value: 'likes', label: '좋아요순' },
]

/** @typedef {{source: 'ALL'|'TOUR'|'LOCAL', sidoCode: string, sigunguCode: string, contentTypeId: number|null, keyword: string, sort: 'latest'|'title'|'likes', page: number}} ExploreState */

/** @type {ExploreState} */
export const DEFAULT_STATE = Object.freeze({
  source: 'ALL',
  sidoCode: '',
  sigunguCode: '',
  contentTypeId: null,
  keyword: '',
  sort: 'latest',
  page: 1,
})

const SOURCES = ['ALL', 'TOUR', 'LOCAL']
const SORTS = SORT_OPTIONS.map((o) => o.value)
const TYPE_IDS = new Set(CONTENT_TYPES.map((t) => t.id))

// ?a=1&a=2 처럼 배열로 오면 첫 값만 본다
function first(v) {
  if (Array.isArray(v)) v = v[0]
  return typeof v === 'string' ? v : ''
}

/**
 * 쿼리를 읽어 올바른 조건으로 만든다.
 * @param {Record<string, any>} query
 * @returns {ExploreState}
 */
export function parseExploreQuery(query = {}) {
  const source = first(query.source).toUpperCase()
  const sidoCode = first(query.sidoCode)
  const sigunguCode = first(query.sigunguCode)
  const typeRaw = first(query.contentTypeId)
  const typeId = /^\d+$/.test(typeRaw) ? Number(typeRaw) : NaN
  const sort = first(query.sort).toLowerCase()
  const pageRaw = first(query.page)
  const page = /^\d+$/.test(pageRaw) ? Number(pageRaw) : NaN

  const validSido = /^\d{2}$/.test(sidoCode) ? sidoCode : ''
  // 시/군/구는 시/도와 함께, 같은 시/도의 5자리 법정동 코드만 받는다
  const validSigungu = validSido && /^\d{5}$/.test(sigunguCode) && sigunguCode.startsWith(validSido) ? sigunguCode : ''

  return {
    source: SOURCES.includes(source) ? source : DEFAULT_STATE.source,
    sidoCode: validSido,
    sigunguCode: validSigungu,
    contentTypeId: TYPE_IDS.has(typeId) ? typeId : null,
    keyword: clipKeyword(first(query.keyword)),
    sort: SORTS.includes(sort) ? sort : DEFAULT_STATE.sort,
    // 정수가 아니거나 1보다 작으면 1쪽, 1000보다 크면 볼 수 있는 마지막 쪽(1000)으로
    page: page >= 1 ? Math.min(page, PAGE_MAX) : 1,
  }
}

/**
 * 조건을 쿼리로. 기본값은 뺀다.
 * @param {Partial<ExploreState>} state
 * @returns {Record<string, string>}
 */
export function toExploreQuery(state = {}) {
  const s = { ...DEFAULT_STATE, ...state }
  const q = {}
  if (s.source && s.source !== 'ALL') q.source = s.source
  if (s.sidoCode) q.sidoCode = s.sidoCode
  if (s.sidoCode && s.sigunguCode) q.sigunguCode = s.sigunguCode
  if (s.contentTypeId !== null && s.contentTypeId !== undefined && s.contentTypeId !== '') {
    q.contentTypeId = String(s.contentTypeId)
  }
  const keyword = clipKeyword(s.keyword || '')
  if (keyword) q.keyword = keyword
  if (s.sort && s.sort !== 'latest') q.sort = s.sort
  if (s.page && s.page > 1) q.page = String(Math.min(s.page, PAGE_MAX))
  return q
}

/**
 * 두 쿼리가 같은지(키 순서 무시). 배열 값은 다른 것으로 본다.
 * @param {Record<string, any>} a
 * @param {Record<string, any>} b
 */
export function sameQuery(a = {}, b = {}) {
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  return ka.every((k) => typeof a[k] === 'string' && a[k] === b[k])
}

/**
 * API 요청 파라미터. 기본값은 빼고 page는 항상 넣는다.
 * @param {ExploreState} state
 */
export function toContentParams(state) {
  const q = toExploreQuery(state)
  const params = { page: state.page || 1 }
  if (q.source) params.source = q.source
  if (q.sidoCode) params.sidoCode = q.sidoCode
  if (q.sigunguCode) params.sigunguCode = q.sigunguCode
  if (q.contentTypeId) params.contentTypeId = Number(q.contentTypeId)
  if (q.keyword) params.keyword = q.keyword
  if (q.sort) params.sort = q.sort
  return params
}

/** 기본값이 아닌 조건(쪽 번호 제외)이 하나라도 있는지 */
export function hasFilters(state) {
  const q = toExploreQuery({ ...state, page: 1 })
  return Object.keys(q).length > 0
}
