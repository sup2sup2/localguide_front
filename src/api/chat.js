import { http } from './http'
import { compactParams } from './params'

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
 * @param {string} roomId
 * @returns {Promise<null>}
 */
export function leaveRoom(roomId) {
  return http.delete(`/chat/rooms/${encodeURIComponent(roomId)}/leave`)
}
