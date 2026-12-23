import { describe, expect, it } from 'vitest'
import {
  buildGuideRequest,
  emptyGuideForm,
  formatFee,
  formatMeeting,
  isActive,
  isSavedGuide,
  parseGuideQuery,
  toGuideForm,
  toGuideParams,
  toGuideQuery,
  validateGuide,
} from './guideModel'

const NOW = new Date(2026, 11, 21, 12, 0)
const FORM = {
  title: ' 성곽길 산책 ',
  description: ' 천천히 걸어요 ',
  meetingAt: '2026-12-25T10:00',
  meetingPlace: ' 창의문 앞 ',
  maxParticipants: 4,
  feeAmount: 10000,
  courseId: '',
}
const RECRUIT = {
  title: '성곽길 산책',
  description: '천천히 걸어요',
  meetingAt: '2026-12-25T10:00:30',
  meetingPlace: '창의문 앞',
  maxParticipants: 4,
  approvedCount: 2,
  feeAmount: 10000,
  status: 'OPEN',
  course: { courseId: '5' },
}

describe('표시', () => {
  it('일시에는 요일을, 참가비 0원은 무료로 쓴다', () => {
    expect(formatMeeting('2026-12-25T10:00:00')).toBe('2026.12.25 (금) 10:00')
    expect(formatMeeting(null)).toBe('')
    expect(formatFee(0)).toBe('무료')
    expect(formatFee(10000)).toBe('10,000원')
  })

  it('마감한 글도 투어 전이면 진행 중이고, 취소했거나 시작했으면 아니다', () => {
    expect(isActive({ ...RECRUIT, status: 'CLOSED' }, NOW)).toBe(true)
    expect(isActive({ ...RECRUIT, status: 'CANCELED' }, NOW)).toBe(false)
    expect(isActive({ ...RECRUIT, meetingAt: '2026-12-21T12:00:00' }, NOW)).toBe(false)
  })
})

describe('목록 조건', () => {
  it('모르는 값은 버리고 쿼리와 요청으로 바꾼다', () => {
    const state = parseGuideQuery({ sidoCode: '11', sigunguCode: '11110', status: 'open', page: '2' })
    expect(state).toEqual({ sidoCode: '11', sigunguCode: '11110', status: 'OPEN', page: 2 })
    expect(toGuideQuery(state)).toEqual({ sidoCode: '11', sigunguCode: '11110', status: 'OPEN', page: '2' })
    expect(toGuideParams(state)).toEqual({ regionCode: '11110', status: 'OPEN', page: 2 })
    expect(toGuideParams({ ...state, sigunguCode: '' }).regionCode).toBe('11')
    expect(parseGuideQuery({ sidoCode: '1', sigunguCode: '26110', status: 'constructor', page: '0' })).toEqual({
      sidoCode: '', sigunguCode: '', status: '', page: 1,
    })
    expect(parseGuideQuery({ sidoCode: '11', sigunguCode: '26110' }).sigunguCode).toBe('')
  })
})

describe('저장 전 확인', () => {
  it('올바르면 오류가 없고, 비면 칸마다 알린다', () => {
    expect(validateGuide(FORM, { now: NOW })).toEqual({})
    expect(Object.keys(validateGuide(emptyGuideForm(), { now: NOW }))).toEqual([
      'title', 'description', 'meetingPlace', 'meetingAt',
    ])
  })

  it('지난 시각, 범위를 벗어난 정원과 참가비를 막는다', () => {
    expect(validateGuide({ ...FORM, meetingAt: '2026-12-21T12:00' }, { now: NOW }).meetingAt).toContain('뒤의 시각')
    for (const maxParticipants of [0, 101, 1.5, '']) {
      expect(validateGuide({ ...FORM, maxParticipants }, { now: NOW }).maxParticipants).toBeTruthy()
    }
    for (const feeAmount of [-1, 10000001, 0.5, '']) {
      expect(validateGuide({ ...FORM, feeAmount }, { now: NOW }).feeAmount).toBeTruthy()
    }
  })

  it('투어 일시는 지금부터 1년 안이어야 한다', () => {
    expect(validateGuide({ ...FORM, meetingAt: '2027-12-21T12:00' }, { now: NOW })).toEqual({})
    expect(validateGuide({ ...FORM, meetingAt: '2027-12-21T12:01' }, { now: NOW }).meetingAt).toContain('1년 안')
  })

  it('고칠 때: 바꾸지 않은 일시는 다시 검사하지 않고, 정원은 승인 인원보다 줄일 수 없다', () => {
    const farAway = { ...RECRUIT, meetingAt: '2099-12-25T10:00:30' }
    expect(validateGuide(toGuideForm(farAway), { recruit: farAway, now: NOW })).toEqual({})
    const form = toGuideForm(RECRUIT)
    expect(validateGuide({ ...form, maxParticipants: 1 }, { recruit: RECRUIT, now: NOW }).maxParticipants).toContain('이미 2명')
  })
})

describe('요청 본문', () => {
  it('등록: 앞뒤 공백을 빼고 지역을 넣는다', () => {
    expect(buildGuideRequest(FORM, { regionCode: '11110' })).toEqual({
      regionCode: '11110', courseId: null, title: '성곽길 산책', description: '천천히 걸어요',
      meetingAt: '2026-12-25T10:00:00', meetingPlace: '창의문 앞', maxParticipants: 4, feeAmount: 10000, fileIds: [],
    })
    expect(buildGuideRequest(FORM, { regionCode: '11110', fileIds: ['7', '3'] }).fileIds).toEqual(['7', '3'])
  })

  it('수정: 일시를 그대로 두면 저장된 초까지 보내고, 바꾸면 새 값을 보낸다', () => {
    const form = toGuideForm(RECRUIT)
    expect(form).toMatchObject({ meetingAt: '2026-12-25T10:00', courseId: '5' })
    const same = buildGuideRequest(form, { recruit: RECRUIT })
    expect(same.meetingAt).toBe('2026-12-25T10:00:30')
    expect(same).not.toHaveProperty('regionCode')
    expect(buildGuideRequest({ ...form, meetingAt: '2026-12-25T11:00' }, { recruit: RECRUIT }).meetingAt).toBe('2026-12-25T11:00:00')
  })
})

it('isSavedGuide: 보낸 내용과 모두 같을 때만 같은 투어다', () => {
  const body = buildGuideRequest(FORM, { regionCode: '11110', fileIds: ['1'] })
  const saved = { ...body, meetingAt: '2026-12-25T10:00:00', images: [{ fileId: '1' }], course: null }
  expect(isSavedGuide(saved, body)).toBe(true)
  const others = [
    { description: '다름' }, { meetingAt: '2026-12-25T10:01:00' }, { meetingPlace: '다름' }, { feeAmount: 0 },
    { maxParticipants: 5 }, { regionCode: '11140' }, { images: [] }, { course: { courseId: '5' } },
  ]
  for (const other of others) expect(isSavedGuide({ ...saved, ...other }, body)).toBe(false)
})
