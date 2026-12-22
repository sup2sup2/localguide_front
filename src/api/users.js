import { http } from './http'

/**
 * @typedef {{userId: string, nickname: string, provider: 'KAKAO'|'GOOGLE'}} Me
 */

/** @returns {Promise<Me>} 내 정보 */
export function getMe() {
  return http.get('/users/me')
}

/**
 * 닉네임 사용 가능 여부. 내 현재 닉네임이면 available: true.
 * @param {string} nickname
 * @returns {Promise<{nickname: string, available: boolean}>}
 */
export function checkNickname(nickname) {
  return http.get('/users/check-nickname', { params: { nickname } })
}

/**
 * @param {string} nickname 한글·영문·숫자 2~12자
 * @returns {Promise<Me>}
 */
export function updateNickname(nickname) {
  return http.patch('/users/me/nickname', { nickname })
}

/** @returns {Promise<Array<{postId: string, title: string, hidden: boolean, createdAt: string}>>} */
export function getMyPosts() {
  return http.get('/users/me/posts')
}

/**
 * 내 코스 목록(최신순).
 * @returns {Promise<Array<{courseId: string, title: string, departureName: string, arrivalName: string, stopCount: number, totalDurationSec: number|null, createdAt: string}>>}
 */
export function getMyCourses() {
  return http.get('/users/me/courses')
}

/** 내가 연 투어(최신순). @returns {Promise<import('./guideRecruits').RecruitItem[]>} */
export function getMyRecruits() {
  return http.get('/users/me/recruits')
}

/**
 * 내 참여 신청(최신순). status는 신청 상태, recruitStatus는 투어 상태다.
 * @returns {Promise<Array<{applicationId: string, recruitId: string, title: string, regionName: string, meetingAt: string, feeAmount: number, recruitStatus: import('./guideRecruits').RecruitStatus, status: 'PENDING'|'APPROVED'|'REJECTED'|'CANCELED', paymentStatus: import('./payments').PaymentStatus|null, createdAt: string}>>}
 */
export function getMyApplications() {
  return http.get('/users/me/applications')
}

/** @returns {Promise<{userId: string, localPosts: number, refreshTokens: number}>} 탈퇴 시 지워질 항목 수 */
export function getWithdrawalPreview() {
  return http.get('/users/me/withdrawal-preview')
}

/** 회원 탈퇴. refresh 쿠키도 만료된다. @returns {Promise<null>} */
export function withdraw() {
  return http.delete('/users/me')
}
