import { http } from './http'
import { compactParams } from './params'

/**
 * @typedef {Object} ContentItem
 * @property {'TOUR'|'LOCAL'} source
 * @property {string} id 카드 키는 (source, id). LOCAL은 상세 API가 없다
 * @property {string} title
 * @property {string} regionCode
 * @property {string} regionName "시도명 시군구명"
 * @property {number} contentTypeId
 * @property {string} address
 * @property {string|null} thumbnailUrl TOUR는 외부 주소, LOCAL은 첫 사진의 다운로드 API 경로
 * @property {string|null} sortAt
 * @property {number|null} likeCount TOUR는 null
 * @property {number|null} commentCount TOUR는 null. 답글 포함
 */

/**
 * 통합 콘텐츠 목록(공개). 빈 값 파라미터는 보내지 않는다.
 * @param {Object} [params]
 * @param {'ALL'|'TOUR'|'LOCAL'} [params.source]
 * @param {string} [params.sidoCode] 2자리
 * @param {string} [params.sigunguCode] 5자리, sidoCode와 같은 시/도
 * @param {number} [params.contentTypeId]
 * @param {string} [params.keyword] 최대 100자
 * @param {'latest'|'title'|'likes'} [params.sort]
 * @param {number} [params.page] 1부터
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<{content: ContentItem[], page: number, size: number, totalElements: number, totalPages: number}>}
 */
export function getContents(params = {}, { signal } = {}) {
  const { size: _size, ...rest } = params // size는 생략 또는 12만 허용되므로 보내지 않는다
  return http.get('/contents', { params: compactParams(rest), signal })
}
