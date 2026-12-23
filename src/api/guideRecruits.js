import { http } from './http'
import { compactParams } from './params'

const recruitPath = (recruitId) => `/guide-recruits/${encodeURIComponent(recruitId)}`
const applicationPath = (applicationId) => `/guide-applications/${encodeURIComponent(applicationId)}`

/**
 * @typedef {'OPEN'|'CLOSED'|'CANCELED'} RecruitStatus 모임 일시가 지난 OPEN 글은 서버가 CLOSED로 준다
 *
 * @typedef {Object} RecruitItem 목록 한 건
 * @property {string} recruitId
 * @property {string} nickname
 * @property {string} regionCode
 * @property {string} regionName
 * @property {string} title
 * @property {string} meetingAt
 * @property {string} meetingPlace
 * @property {number} maxParticipants
 * @property {number} approvedCount
 * @property {number} feeAmount 원. 0이면 무료
 * @property {RecruitStatus} status
 * @property {boolean} hidden
 * @property {string} createdAt
 * @property {{fileId: string, url: string}[]} images 보여 줄 순서. 없으면 빈 배열
 *
 * @typedef {Object} GuideApplication
 * @property {string} applicationId
 * @property {string} userId
 * @property {string} nickname
 * @property {string|null} message
 * @property {'PENDING'|'APPROVED'|'REJECTED'|'CANCELED'} status
 * @property {string|null} paymentStatus 가장 최근 결제 상태. 주문한 적이 없으면 null
 * @property {string} createdAt
 *
 * @typedef {Object} GuideRecruit 상세. 목록 한 건의 값에 아래를 더한다
 * @property {string} guideId 1:1 문의 방을 열 때 targetUserId
 * @property {boolean} editable 쓴 사람일 때 true
 * @property {string} description
 * @property {import('./courses').Course|null} course
 * @property {GuideApplication|null} myApplication
 * @property {string} updatedAt
 *
 * @typedef {Object} RecruitReq
 * @property {string} [regionCode] 등록할 때만. 시/군/구 5자리
 * @property {string|null} courseId 연결할 내 코스. 없으면 null
 * @property {string} title
 * @property {string} description
 * @property {string} meetingAt "YYYY-MM-DDTHH:mm:ss"
 * @property {string} meetingPlace
 * @property {number} maxParticipants
 * @property {number} feeAmount
 * @property {string[]} fileIds 올려 둔 사진(GUIDE_RECRUIT)을 보여 줄 순서대로 10장까지. 고칠 때 빼면 지워진다
 */

/**
 * 모집 글 목록(공개, 최신순).
 * @param {{regionCode?: string, status?: RecruitStatus|'', page?: number, size?: number}} [params] regionCode는 시/도 2자리나 시/군/구 5자리
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<{content: RecruitItem[], page: number, size: number, totalElements: number, totalPages: number}>}
 */
export function getGuideRecruits(params = {}, { signal } = {}) {
  return http.get('/guide-recruits', { params: compactParams(params), signal })
}

/** 상세(공개). 숨김 글은 쓴 사람이 아니면 404. @returns {Promise<RecruitItem & GuideRecruit>} */
export function getGuideRecruit(recruitId) {
  return http.get(recruitPath(recruitId))
}

/** 등록(그 동네의 현지인 인증 필요). @param {RecruitReq} body @returns {Promise<{recruitId: string}>} */
export function createGuideRecruit(body) {
  return http.post('/guide-recruits', body)
}

/** 지역을 뺀 내용을 통째로 바꾼다. @param {RecruitReq} body @returns {Promise<RecruitItem & GuideRecruit>} */
export function updateGuideRecruit(recruitId, body) {
  return http.put(recruitPath(recruitId), body)
}

/** 마감. 다시 열 수 없다. @returns {Promise<RecruitItem & GuideRecruit>} */
export function closeGuideRecruit(recruitId) {
  return http.patch(`${recruitPath(recruitId)}/close`)
}

/** 모집 취소(모임 전만). 받은 참가비를 환불하고 채팅방에 알린다. @returns {Promise<RecruitItem & GuideRecruit>} */
export function cancelGuideRecruit(recruitId) {
  return http.patch(`${recruitPath(recruitId)}/cancel`)
}

/** 참여 신청. @param {{message?: string}} body @returns {Promise<GuideApplication>} */
export function applyGuideRecruit(recruitId, body = {}) {
  return http.post(`${recruitPath(recruitId)}/applications`, body)
}

/** 내 신청 취소. @returns {Promise<null>} */
export function cancelMyApplication(recruitId) {
  return http.delete(`${recruitPath(recruitId)}/applications/me`)
}

/** 신청자 목록(쓴 사람만, 신청 순서). 취소·거절된 신청도 있다. @returns {Promise<GuideApplication[]>} */
export function getGuideApplications(recruitId) {
  return http.get(`${recruitPath(recruitId)}/applications`)
}

/** @returns {Promise<GuideApplication>} */
export function approveApplication(applicationId) {
  return http.patch(`${applicationPath(applicationId)}/approve`)
}

/** @returns {Promise<GuideApplication>} */
export function rejectApplication(applicationId) {
  return http.patch(`${applicationPath(applicationId)}/reject`)
}
