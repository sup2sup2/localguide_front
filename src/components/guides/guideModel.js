// 동네 투어(백엔드 이름은 guide-recruits, 기획서 이름은 가이드 모집) 화면에서 쓰는 순수 함수와 제한 값. 제한은 백엔드 GuideRecruitService·GuideApplicationService와 같다.
import { textLength } from '@/components/courses/courseModel'
import { sameFiles } from '@/components/posts/postModel'
import { formatDate, formatTime, parseLocalDateTime, seoulNow, toLocalIsoString } from '@/utils/format'

export const TITLE_MAX = 150
export const DESCRIPTION_MAX = 10000
export const PLACE_MAX = 200
export const PARTICIPANTS_MAX = 100
export const FEE_MAX = 10000000
/** 투어 일시는 지금부터 이 햇수 안이어야 한다 */
export const MEETING_YEARS_MAX = 1
export const MESSAGE_MAX = 500
export const PAGE_MAX = 1000

export const RECRUIT_STATUS = { OPEN: '모집 중', CLOSED: '마감', CANCELED: '취소됨' }
export const APPLICATION_STATUS = { PENDING: '승인 대기', APPROVED: '승인됨', REJECTED: '거절됨', CANCELED: '신청 취소' }

export const STATUS_OPTIONS = [
  { value: '', label: '전체' },
  { value: 'OPEN', label: '모집 중' },
  { value: 'CLOSED', label: '마감' },
  { value: 'CANCELED', label: '취소됨' },
]

const WEEKDAYS = '일월화수목금토'

/** "2026.12.25 (금) 10:00" */
export function formatMeeting(value) {
  const d = parseLocalDateTime(value)
  return d ? `${formatDate(d)} (${WEEKDAYS[d.getDay()]}) ${formatTime(d)}` : ''
}

/** "무료", "10,000원" */
export function formatFee(amount) {
  return amount > 0 ? `${amount.toLocaleString('ko-KR')}원` : '무료'
}

/** 투어가 이미 시작했는지. 이때부터 수정·승인·거절·투어 취소를 할 수 없다. */
export function hasStarted(recruit, now = seoulNow()) {
  const at = parseLocalDateTime(recruit?.meetingAt)
  return !!at && at.getTime() <= now.getTime()
}

export function isFull(recruit) {
  return recruit.approvedCount >= recruit.maxParticipants
}

/** 취소하지 않았고 투어 전인지(마감한 글 포함). 수정·승인·거절·투어 취소·신청 취소를 할 수 있는 때다. */
export function isActive(recruit, now = seoulNow()) {
  return recruit.status !== 'CANCELED' && !hasStarted(recruit, now)
}

// ---- 목록 조건 ↔ URL 쿼리 ----

const first = (v) => {
  const value = Array.isArray(v) ? v[0] : v
  return typeof value === 'string' ? value : ''
}

/** 쿼리를 읽어 올바른 조건으로 만든다. 모르는 값은 기본값으로 바꾼다. */
export function parseGuideQuery(query = {}) {
  const sido = first(query.sidoCode)
  const sigungu = first(query.sigunguCode)
  const status = first(query.status).toUpperCase()
  const page = first(query.page)
  const sidoCode = /^\d{2}$/.test(sido) ? sido : ''
  return {
    sidoCode,
    sigunguCode: sidoCode && /^\d{5}$/.test(sigungu) && sigungu.startsWith(sidoCode) ? sigungu : '',
    status: Object.hasOwn(RECRUIT_STATUS, status) ? status : '',
    page: /^\d+$/.test(page) ? Math.min(Math.max(Number(page), 1), PAGE_MAX) : 1,
  }
}

/** 조건을 쿼리로. 기본값은 뺀다. */
export function toGuideQuery({ sidoCode, sigunguCode, status, page } = {}) {
  const q = {}
  if (sidoCode) q.sidoCode = sidoCode
  if (sidoCode && sigunguCode) q.sigunguCode = sigunguCode
  if (status) q.status = status
  if (page > 1) q.page = String(page)
  return q
}

/** API 요청 파라미터 */
export function toGuideParams({ sidoCode, sigunguCode, status, page }) {
  return { regionCode: sigunguCode || sidoCode, status, page }
}

// ---- 쓰기·수정 ----

export function emptyGuideForm() {
  return { title: '', description: '', meetingAt: '', meetingPlace: '', maxParticipants: 4, feeAmount: 0, courseId: '' }
}

/** 저장된 글을 입력값으로. meetingAt은 datetime-local 형식("YYYY-MM-DDTHH:mm")이다. */
export function toGuideForm(recruit) {
  return {
    title: recruit.title,
    description: recruit.description,
    meetingAt: toLocalIsoString(parseLocalDateTime(recruit.meetingAt)).slice(0, 16),
    meetingPlace: recruit.meetingPlace,
    maxParticipants: recruit.maxParticipants,
    feeAmount: recruit.feeAmount,
    courseId: recruit.course?.courseId || '',
  }
}

/** 입력한 일시가 저장된 일시와 같은지(입력칸은 분까지만 다룬다) */
function sameMeeting(form, recruit) {
  return !!recruit && form.meetingAt === toGuideForm(recruit).meetingAt
}

/** 고를 수 있는 가장 늦은 투어 일시 */
export function latestMeeting(now = seoulNow()) {
  const latest = new Date(now)
  latest.setFullYear(latest.getFullYear() + MEETING_YEARS_MAX)
  return latest
}

function meetingProblem(at, now) {
  if (at.getTime() <= now.getTime()) return '지금보다 뒤의 시각을 골라 주세요.'
  return at.getTime() > latestMeeting(now).getTime() ? `지금부터 ${MEETING_YEARS_MAX}년 안의 시각을 골라 주세요.` : ''
}

function textProblem(value, max, label, particle) {
  const length = textLength((value || '').trim())
  if (!length) return `${label}${particle} 입력해 주세요.`
  return length > max ? `${label}${particle} ${max.toLocaleString('ko-KR')}자까지 쓸 수 있어요.` : ''
}

/**
 * 저장 전 확인. 문제가 없으면 빈 객체.
 * @param {ReturnType<typeof emptyGuideForm>} form
 * @param {{recruit?: object|null, now?: Date}} [options] recruit는 고치는 글(새 글이면 없음)
 */
export function validateGuide(form, { recruit = null, now = seoulNow() } = {}) {
  const errors = {}
  const put = (name, problem) => {
    if (problem) errors[name] = problem
  }
  put('title', textProblem(form.title, TITLE_MAX, '제목', '을'))
  put('description', textProblem(form.description, DESCRIPTION_MAX, '소개', '를'))
  put('meetingPlace', textProblem(form.meetingPlace, PLACE_MAX, '모이는 곳', '을'))

  const at = parseLocalDateTime(form.meetingAt)
  if (!at) errors.meetingAt = '투어 일시를 입력해 주세요.'
  else if (!sameMeeting(form, recruit)) put('meetingAt', meetingProblem(at, now))

  const approved = recruit?.approvedCount || 0
  const max = form.maxParticipants
  if (!Number.isInteger(max) || max < 1 || max > PARTICIPANTS_MAX) {
    errors.maxParticipants = `정원은 1명부터 ${PARTICIPANTS_MAX}명까지 넣을 수 있어요.`
  } else if (max < approved) {
    errors.maxParticipants = `이미 ${approved}명을 승인해서 그보다 줄일 수 없어요.`
  }

  const fee = form.feeAmount
  if (!Number.isInteger(fee) || fee < 0 || fee > FEE_MAX) {
    errors.feeAmount = `참가비는 0원부터 ${FEE_MAX.toLocaleString('ko-KR')}원까지 숫자로 넣어 주세요. 무료면 0을 넣어요.`
  }
  return errors
}

/**
 * 등록·수정 요청 본문. 지역은 등록할 때만 보낸다.
 * 일시를 바꾸지 않았으면 저장된 값을 그대로 보낸다. 초가 잘리면 서버가 일시를 바꾼 것으로 본다.
 * @param {ReturnType<typeof emptyGuideForm>} form
 * @param {{regionCode?: string, recruit?: object|null, fileIds?: string[]}} [options] fileIds는 올려 둔 사진을 보여 줄 순서대로
 */
export function buildGuideRequest(form, { regionCode, recruit = null, fileIds = [] } = {}) {
  return {
    ...(regionCode ? { regionCode } : {}),
    courseId: form.courseId || null,
    title: form.title.trim(),
    description: form.description.trim(),
    meetingAt: sameMeeting(form, recruit) ? recruit.meetingAt : toLocalIsoString(parseLocalDateTime(form.meetingAt)),
    meetingPlace: form.meetingPlace.trim(),
    maxParticipants: form.maxParticipants,
    feeAmount: form.feeAmount,
    fileIds,
  }
}

/** 목록 한 건(또는 상세)의 값이 이 등록 요청과 같은지. 소개와 코스는 목록에 없어 isSavedGuide가 본다. */
export function isSimilarGuide(item, body) {
  return (
    item.regionCode === body.regionCode &&
    item.title === body.title &&
    toLocalIsoString(parseLocalDateTime(item.meetingAt)) === body.meetingAt &&
    item.meetingPlace === body.meetingPlace &&
    item.maxParticipants === body.maxParticipants &&
    item.feeAmount === body.feeAmount &&
    sameFiles(item.images, body.fileIds)
  )
}

/** 저장된 투어(상세)가 이 등록 요청으로 만든 것과 같은 내용인지 */
export function isSavedGuide(recruit, body) {
  return (
    isSimilarGuide(recruit, body) &&
    recruit.description === body.description &&
    (recruit.course?.courseId ?? null) === body.courseId
  )
}
