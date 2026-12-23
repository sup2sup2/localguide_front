// TourAPI 콘텐츠 유형(contentTypeId) 8개
export const CONTENT_TYPES = [
  { id: 12, name: '관광지' },
  { id: 14, name: '문화시설' },
  { id: 15, name: '축제공연행사' },
  { id: 25, name: '여행코스' },
  { id: 28, name: '레포츠' },
  { id: 32, name: '숙박' },
  { id: 38, name: '쇼핑' },
  { id: 39, name: '음식점' },
]

const NAME_BY_ID = new Map(CONTENT_TYPES.map((t) => [t.id, t.name]))

/**
 * @param {number|string|null|undefined} id
 * @returns {string} 모르는 값이면 빈 문자열
 */
export function contentTypeName(id) {
  return NAME_BY_ID.get(Number(id)) || ''
}

/** 칩 옵션용. 맨 앞에 "전체"(value: null) */
export const CONTENT_TYPE_OPTIONS = [
  { value: null, label: '전체' },
  ...CONTENT_TYPES.map((t) => ({ value: t.id, label: t.name })),
]

/** 콘텐츠 출처 */
export const SOURCE_OPTIONS = [
  { value: 'ALL', label: '전체' },
  { value: 'LOCAL', label: '현지인 노트' },
  { value: 'TOUR', label: '관광공사 정보' },
]

/** 카드 출처 태그 문구 */
export const SOURCE_TAG = {
  LOCAL: '현지인',
  TOUR: '관광공사',
}

/** 노트 사진의 주소(파일 다운로드 API 경로)인지. 공개 글의 사진은 로그인 없이 받는다 */
export function isNotePhotoUrl(url) {
  return typeof url === 'string' && /^\/api\/v1\/files\/\d+\/download$/.test(url)
}
