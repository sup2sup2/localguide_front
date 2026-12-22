import { http } from './http'
import { compactParams } from './params'

/** 대화 요약은 서버가 AI를 기다려 최대 50초쯤 걸리므로 이 요청만 60초까지 기다린다. */
export const CHAT_SUMMARY_TIMEOUT = 60000

/**
 * @typedef {Object} Room
 * @property {string} roomId
 * @property {'DIRECT'|'GROUP'} roomType
 * @property {string} title
 * @property {string|null} recruitId
 * @property {boolean} readOnly
 * @property {{userId: string|null, nickname: string}|null} otherUser DIRECT만. 탈퇴 시 userId null
 * @property {{messageId: string, messageType: string, preview: string, senderId: string|null, senderNickname: string|null, createdAt: string}|null} lastMessage
 * @property {string|null} lastMessageAt
 * @property {string|null} lastReadMessageId
 * @property {number} unreadCount
 *
 * @typedef {Object} Message
 * @property {string} messageId
 * @property {string} roomId
 * @property {string|null} senderId
 * @property {string|null} senderNickname
 * @property {'TEXT'|'IMAGE'|'FILE'|'SYSTEM'} messageType
 * @property {string|null} content
 * @property {{fileId: string, originalName: string, contentType: string, fileSize: number}|null} file
 * @property {string} createdAt
 */

/** 내 채팅방 목록(최근 활동순). @returns {Promise<Room[]>} */
export function getRooms() {
  return http.get('/chat/rooms')
}

/**
 * 1:1 방 열기(있으면 재사용). 모집 글의 가이드에게만 열 수 있다.
 * @param {{targetUserId: string|number, recruitId: string|number}} body
 * @returns {Promise<Room>}
 */
export function openDirectRoom(body) {
  return http.post('/chat/rooms/direct', body)
}

/**
 * 메시지 이력(최신순, 커서 방식). 다음 페이지는 cursor=nextCursor.
 * @param {string} roomId
 * @param {{cursor?: string|null, size?: number}} [params] size 1~100(기본 30)
 * @returns {Promise<{messages: Message[], nextCursor: string|null, hasNext: boolean}>}
 */
export function getMessages(roomId, params = {}) {
  return http.get(`/chat/rooms/${encodeURIComponent(roomId)}/messages`, {
    params: compactParams(params),
  })
}

/**
 * 읽음 위치 갱신(앞으로만 이동).
 * @param {string} roomId
 * @param {string} lastReadMessageId
 * @returns {Promise<Room>}
 */
export function markRead(roomId, lastReadMessageId) {
  return http.patch(`/chat/rooms/${encodeURIComponent(roomId)}/read`, { lastReadMessageId })
}

/**
 * 최근 메시지(최대 300개)를 AI로 요약한다(회원, 하루 10번).
 * @param {string} roomId
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<{summary: string|null, decisions: string[], openQuestions: string[], messageCount: number, hasOlder: boolean, createdAt: string}>}
 *   요약할 글이 없으면 summary=null, messageCount=0. hasOlder면 더 오래된 메시지는 빠졌다
 */
export function summarizeRoom(roomId, { signal } = {}) {
  return http.post(`/chat/rooms/${encodeURIComponent(roomId)}/summary`, null, { signal, timeout: CHAT_SUMMARY_TIMEOUT })
}

/**
 * @param {string} roomId
 * @returns {Promise<null>}
 */
export function leaveRoom(roomId) {
  return http.delete(`/chat/rooms/${encodeURIComponent(roomId)}/leave`)
}
