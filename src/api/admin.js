import { http } from './http'
import { compactParams } from './params'

// 관리자 대시보드(F901). /admin/** 은 서버가 ADMIN만 허용하고, 아니면 403 FORBIDDEN이다.

/** 수동 동기화는 끝날 때까지 응답하지 않으므로 이 요청만 10분까지 기다린다. */
export const TOUR_SYNC_TIMEOUT = 10 * 60 * 1000

/**
 * @template T
 * @typedef {{content: T[], page: number, size: number, totalElements: number, totalPages: number}} Page
 */

/**
 * @typedef {Object} AdminUser
 * @property {string} userId
 * @property {string} nickname
 * @property {'KAKAO'|'GOOGLE'} provider
 * @property {'USER'|'ADMIN'} role
 * @property {string} createdAt
 * @property {'NONE'|'VERIFIED'|'EXPIRED'} verificationStatus
 * @property {{regionCode: string, regionName: string, verifiedAt: string, expiresAt: string, status: string}|null} verification
 *
 * @typedef {Object} TourSyncLog
 * @property {string} syncId
 * @property {'INITIAL'|'SCHEDULED'|'MANUAL'} syncType
 * @property {string|null} targetDate yyyyMMdd. 최초 적재는 null
 * @property {'RUNNING'|'SUCCESS'|'FAILED'} status
 * @property {number} insertedCount
 * @property {number} updatedCount
 * @property {number} hiddenCount
 * @property {string|null} errorMessage 성공해도 제외한 건수 안내가 들어올 수 있다
 * @property {string} startedAt
 * @property {string|null} finishedAt
 *
 * @typedef {Object} RecruitItem
 * @property {string} recruitId
 * @property {string} nickname
 * @property {string} regionName
 * @property {string} title
 * @property {string} meetingAt
 * @property {'OPEN'|'CLOSED'|'CANCELED'} status
 *
 * @typedef {'post'|'recruit'|'comment'} AdminContentType
 *
 * @typedef {Object} HiddenContent 숨긴 시각은 없다
 * @property {AdminContentType} contentType
 * @property {string} id
 * @property {string|null} postId 댓글이 달린 글. 댓글만
 * @property {string|null} title 추천 글·모집 글만
 * @property {string|null} content 댓글만
 * @property {string} authorId
 * @property {string} authorNickname
 * @property {string} createdAt
 */

const userPath = (userId) => `/admin/users/${encodeURIComponent(userId)}`
const contentPath = (type, id) => `/admin/contents/${encodeURIComponent(type)}/${encodeURIComponent(id)}`

/**
 * 회원 목록(가입 최신순).
 * @param {{nickname?: string, verificationStatus?: string, page?: number, size?: number}} [params]
 * @returns {Promise<Page<AdminUser>>}
 */
export function getAdminUsers(params = {}) {
  return http.get('/admin/users', { params: compactParams(params) })
}

/** 강제 탈퇴. 관리자 계정이면 409 ADMIN_ACCOUNT_PROTECTED. @returns {Promise<null>} */
export function withdrawUser(userId) {
  return http.delete(userPath(userId))
}

/** 현지인 인증 해제. 인증 기록이 없으면 404. @returns {Promise<null>} */
export function revokeUserVerification(userId) {
  return http.delete(`${userPath(userId)}/local-verification`)
}

/**
 * 숨긴 콘텐츠 목록(ID 내림차순). 누가 숨겼든 모두 나온다.
 * @param {AdminContentType} type
 * @param {{page?: number, size?: number}} [params] size 1~50(기본 12)
 * @returns {Promise<Page<HiddenContent>>}
 */
export function getHiddenContents(type, params = {}) {
  return http.get(`/admin/contents/${encodeURIComponent(type)}/hidden`, { params: compactParams(params) })
}

/**
 * 숨기거나(true) 복구한다(false). 이미 그 상태여도 성공하므로 다시 보내도 결과가 같다.
 * @param {AdminContentType} type
 * @param {string} id
 * @param {boolean} hidden
 * @returns {Promise<{contentType: AdminContentType, id: string, hidden: boolean}>}
 */
export function setContentHidden(type, id, hidden) {
  return http.patch(`${contentPath(type, id)}/hide`, { hidden })
}

/** 영구 삭제. @param {AdminContentType} type @param {string} id @returns {Promise<null>} */
export function deleteContent(type, id) {
  return http.delete(contentPath(type, id))
}

/** 동기화 이력(시작 최신순). @param {{page?: number, size?: number}} [params] @returns {Promise<Page<TourSyncLog>>} */
export function getTourSyncLogs(params = {}) {
  return http.get('/admin/tour-sync/logs', { params: compactParams(params) })
}

/**
 * 변경분 동기화를 실행하고 끝날 때까지 기다린다.
 * @returns {Promise<{insertedCount: number, updatedCount: number, hiddenCount: number, skippedCount: number}>}
 */
export function runTourSync() {
  return http.post('/admin/tour-sync/run', null, { timeout: TOUR_SYNC_TIMEOUT })
}

/**
 * 공개 모집 글 목록. 관리자 API는 아니지만, 모집 글 API 모듈이 아직 main에 없어(별도 브랜치에서 작업 중)
 * 관리자 화면이 쓰는 조회만 여기 둔다. 그 모듈이 합쳐지면 이 함수를 지우고 바꿔 쓴다.
 * @param {{page?: number, size?: number}} [params]
 * @returns {Promise<Page<RecruitItem>>}
 */
export function getRecruitsForAdmin(params = {}) {
  return http.get('/guide-recruits', { params: compactParams(params) })
}
