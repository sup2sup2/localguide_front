// 추천 글(현지인 노트) 화면에서 쓰는 순수 함수와 제한 값. 제한은 백엔드 LocalPostService·CommentService와 같다.
import { MAX_FILE_BYTES } from '@/api/files'
import { textLength } from '@/components/courses/courseModel'
import { CONTENT_TYPES } from '@/utils/contentTypes'

export const TITLE_MAX = 150
export const CONTENT_MAX = 10000
export const COMMENT_MAX = 1000
export const MAX_PHOTOS = 10
export const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp']
export const PHOTO_ACCEPT = PHOTO_EXTENSIONS.map((e) => `.${e}`).join(',')

const COURSE_CONTENT_TYPE = 25
/** 장소 추천에 쓸 수 있는 유형(여행코스 제외 7종) */
export const PLACE_TYPES = CONTENT_TYPES.filter((t) => t.id !== COURSE_CONTENT_TYPE)

export const POST_TYPE_OPTIONS = [
  { value: 'PLACE', label: '장소 추천' },
  { value: 'COURSE', label: '코스 추천' },
]

/** 사진으로 올릴 수 없는 이유. 올릴 수 있으면 빈 문자열. */
export function photoProblem(file) {
  const name = file?.name || ''
  const extension = name.includes('.') ? name.split('.').pop().toLowerCase() : ''
  if (!PHOTO_EXTENSIONS.includes(extension)) return `${name || '고른 파일'}: jpg, png, gif, webp 사진만 올릴 수 있어요.`
  if (!file.size) return `${name}: 빈 파일은 올릴 수 없어요.`
  if (file.size > MAX_FILE_BYTES) return `${name}: 10MB 이하 사진만 올릴 수 있어요.`
  return ''
}

let photoCount = 0

/** 새로 고른 사진의 key. 사진 고르기 화면이 다시 만들어져도 겹치지 않는다. */
export function newPhotoKey() {
  photoCount += 1
  return `new-${photoCount}`
}

/** 검색 결과나 저장된 글의 장소에서 요청에 보낼 값만 남긴다. */
export function toPostPlace(place) {
  if (!place) return null
  return {
    sourceType: place.sourceType,
    externalPlaceId: String(place.externalPlaceId ?? ''),
    placeName: place.placeName ?? '',
    address: place.address || null,
    lat: Number(place.lat),
    lng: Number(place.lng),
  }
}

/**
 * 저장 전 확인. 문제가 없으면 빈 객체.
 * @param {{postType: string, title: string, content: string, contentTypeId: number|'', place: object|null, courseId: string}} form
 */
export function validatePost(form) {
  const errors = {}
  const title = textLength((form.title || '').trim())
  if (!title) errors.title = '제목을 입력해 주세요.'
  else if (title > TITLE_MAX) errors.title = `제목은 ${TITLE_MAX}자까지 쓸 수 있어요.`
  const content = textLength((form.content || '').trim())
  if (!content) errors.content = '내용을 입력해 주세요.'
  else if (content > CONTENT_MAX) errors.content = `내용은 ${CONTENT_MAX.toLocaleString('ko-KR')}자까지 쓸 수 있어요.`
  if (form.postType === 'COURSE') {
    if (!form.courseId) errors.course = '추천할 코스를 골라 주세요.'
  } else {
    if (!form.place) errors.place = '추천할 장소를 골라 주세요.'
    if (!form.contentTypeId) errors.contentTypeId = '장소 유형을 골라 주세요.'
  }
  return errors
}

/**
 * 등록·수정 요청 본문. 지역과 종류는 등록할 때만 보낸다.
 * @param {object} form validatePost와 같은 형태
 * @param {{fileIds?: string[], regionCode?: string}} [options] regionCode를 주면 등록 요청
 */
export function buildPostRequest(form, { fileIds = [], regionCode } = {}) {
  const body = { title: form.title.trim(), content: form.content.trim() }
  if (regionCode) {
    body.postType = form.postType
    body.regionCode = regionCode
  }
  if (form.postType === 'COURSE') {
    body.courseId = form.courseId
  } else {
    body.contentTypeId = Number(form.contentTypeId)
    body.place = toPostPlace(form.place)
    body.fileIds = fileIds
  }
  return body
}

/** 저장된 글(상세)이 이 등록 요청으로 만든 것과 같은 내용인지. 사진은 번호와 순서까지 같아야 한다. */
export function isSavedPost(post, body) {
  if (post.postType !== body.postType || post.regionCode !== body.regionCode) return false
  if (post.title !== body.title || post.content !== body.content) return false
  if (body.postType === 'COURSE') return post.course?.courseId === body.courseId
  return (
    post.contentTypeId === body.contentTypeId &&
    post.place?.sourceType === body.place.sourceType &&
    post.place.externalPlaceId === body.place.externalPlaceId &&
    sameFiles(post.images, body.fileIds)
  )
}

/** 저장된 사진이 보낸 사진 번호와 순서까지 같은지 */
export function sameFiles(images, fileIds = []) {
  return JSON.stringify((images || []).map((i) => i.fileId)) === JSON.stringify(fileIds)
}

/** 댓글과 답글을 모두 센 수 */
export function countComments(comments) {
  return (comments || []).reduce((sum, c) => sum + 1 + (c.replies?.length || 0), 0)
}
