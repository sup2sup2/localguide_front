import { describe, expect, it } from 'vitest'
import { MAX_FILE_BYTES } from '@/api/files'
import {
  CONTENT_MAX,
  PLACE_TYPES,
  TITLE_MAX,
  buildPostRequest,
  countComments,
  photoProblem,
  validatePost,
} from './postModel'

const PLACE = { sourceType: 'TMAP', externalPlaceId: '12', placeName: '백사실계곡', address: '서울 종로구', lat: 37.5, lng: 126.9 }
const placeForm = { postType: 'PLACE', title: ' 제목 ', content: ' 내용 ', contentTypeId: 12, place: PLACE, courseId: '' }
const courseForm = { postType: 'COURSE', title: '제목', content: '내용', contentTypeId: '', place: null, courseId: '5' }

describe('validatePost', () => {
  it('빠진 값을 모두 알린다', () => {
    const empty = { postType: 'PLACE', title: ' ', content: '', contentTypeId: '', place: null, courseId: '' }
    expect(Object.keys(validatePost(empty)).sort()).toEqual(['content', 'contentTypeId', 'place', 'title'])
    expect(Object.keys(validatePost({ ...empty, postType: 'COURSE' })).sort()).toEqual(['content', 'course', 'title'])
  })

  it('다 채우면 문제가 없다. 다른 종류의 값은 보지 않는다', () => {
    expect(validatePost(placeForm)).toEqual({})
    expect(validatePost(courseForm)).toEqual({})
  })

  it('글자 수는 이모지도 한 글자로 센다', () => {
    expect(validatePost({ ...placeForm, title: '🌳'.repeat(TITLE_MAX) })).toEqual({})
    expect(validatePost({ ...placeForm, title: '🌳'.repeat(TITLE_MAX + 1) }).title).toContain('150자')
    expect(validatePost({ ...placeForm, content: 'a'.repeat(CONTENT_MAX + 1) }).content).toContain('10,000자')
  })
})

describe('buildPostRequest', () => {
  it('장소 추천 등록: 종류와 지역, 사진 순서를 보낸다', () => {
    const picked = { ...placeForm, place: { ...PLACE, lat: '37.5', extra: 'x' } }
    expect(buildPostRequest(picked, { fileIds: ['3', '1'], regionCode: '11110' })).toEqual({
      postType: 'PLACE',
      regionCode: '11110',
      title: '제목',
      content: '내용',
      contentTypeId: 12,
      place: PLACE,
      fileIds: ['3', '1'],
    })
  })

  it('사진이 없어도 빈 배열을 보낸다(빠뜨리면 서버가 400을 준다)', () => {
    expect(buildPostRequest(placeForm).fileIds).toEqual([])
  })

  it('수정에는 종류와 지역이 없고, 코스 추천에는 장소와 사진이 없다', () => {
    expect(buildPostRequest(courseForm)).toEqual({ title: '제목', content: '내용', courseId: '5' })
  })
})

describe('photoProblem', () => {
  const file = (name, size = 10) => ({ name, size })

  it('사진 확장자만 받고 대소문자는 가리지 않는다', () => {
    expect(photoProblem(file('a.JPG'))).toBe('')
    expect(photoProblem(file('a.webp'))).toBe('')
    expect(photoProblem(file('a.pdf'))).toContain('jpg, png, gif, webp')
    expect(photoProblem(file('jpg'))).toContain('jpg, png, gif, webp')
  })

  it('빈 파일과 10MB를 넘는 파일은 받지 않는다', () => {
    expect(photoProblem(file('a.jpg', 0))).toContain('빈 파일')
    expect(photoProblem(file('a.jpg', MAX_FILE_BYTES))).toBe('')
    expect(photoProblem(file('a.jpg', MAX_FILE_BYTES + 1))).toContain('10MB')
  })
})

it('여행코스는 장소 유형으로 고를 수 없다', () => {
  expect(PLACE_TYPES).toHaveLength(7)
  expect(PLACE_TYPES.some((t) => t.id === 25)).toBe(false)
})

it('댓글 수에는 답글도 들어간다', () => {
  expect(countComments([{ replies: [{}, {}] }, { replies: [] }])).toBe(4)
  expect(countComments(null)).toBe(0)
})
