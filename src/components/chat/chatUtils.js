// 채팅 화면에서 함께 쓰는 순수 함수
import { CHAT_FILE_EXTENSIONS, MAX_FILE_BYTES } from '@/api/files'
import { messageOf } from '@/api/errors'
import { formatDate, formatTime, parseLocalDateTime, seoulNow } from '@/utils/format'

export const MAX_MESSAGE_LENGTH = 1000
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp']
export const WITHDRAWN_NAME = '탈퇴한 회원'

/**
 * 숫자 문자열 ID 비교(값이 커서 Number로 바꾸지 않는다). 없는 값은 가장 작다.
 * @param {string|number|null|undefined} a
 * @param {string|number|null|undefined} b
 * @returns {number} 음수: a < b, 0: 같음, 양수: a > b
 */
export function compareIds(a, b) {
  const x = a === null || a === undefined ? '' : String(a)
  const y = b === null || b === undefined ? '' : String(b)
  if (x === y) return 0
  if (!x) return -1
  if (!y) return 1
  if (x.length !== y.length) return x.length - y.length
  return x < y ? -1 : 1
}

/** 둘 중 큰 ID */
export function maxId(a, b) {
  return compareIds(a, b) >= 0 ? (a ?? null) : (b ?? null)
}

/**
 * 메시지를 합쳐 messageId로 중복을 없애고 오래된 것부터 정렬한다.
 * @template {{messageId: string}} T
 * @param {T[]} current
 * @param {T[]} incoming
 * @returns {T[]}
 */
export function mergeMessages(current, incoming) {
  const map = new Map()
  for (const m of current || []) if (m && m.messageId != null) map.set(String(m.messageId), m)
  for (const m of incoming || []) if (m && m.messageId != null) map.set(String(m.messageId), m)
  return [...map.values()].sort((a, b) => compareIds(a.messageId, b.messageId))
}

/** DIRECT 방의 상대가 탈퇴했는지 */
export function isWithdrawnPartner(room) {
  return room?.roomType === 'DIRECT' && !!room.otherUser && room.otherUser.userId == null
}

/**
 * 방 이름: DIRECT는 상대 닉네임, GROUP은 방 제목.
 * @param {*} room
 */
export function roomName(room) {
  if (!room) return ''
  if (room.roomType === 'DIRECT') {
    if (isWithdrawnPartner(room)) return WITHDRAWN_NAME
    return room.otherUser?.nickname || room.title || '대화 상대'
  }
  return room.title || '그룹 대화'
}

/** 1:1 방이 어느 모집의 대화인지. 같은 가이드에게 여러 모집을 문의하면 이름만으로 구분할 수 없다. 없으면 '' */
export function roomRecruitTitle(room) {
  return (room?.roomType === 'DIRECT' && room.recruitTitle) || ''
}

/** 이름 첫 글자(아바타) */
export function initialOf(name) {
  return (name || '').trim().slice(0, 1) || '?'
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/**
 * 목록 시간: 오늘이면 "15:05", 올해면 "12월 20일", 그 전이면 "2025.12.20".
 * @param {string|null|undefined} value
 * @param {Date} [now]
 */
export function formatRoomTime(value, now = seoulNow()) {
  const d = parseLocalDateTime(value)
  if (!d) return ''
  if (sameDay(d, now)) return formatTime(d)
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}월 ${d.getDate()}일`
  return formatDate(d)
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

/** 날짜 구분선 키 "2026-12-20" */
export function dayKey(value) {
  const d = parseLocalDateTime(value)
  if (!d) return ''
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** 날짜 구분선 문구 "2026년 12월 20일 일요일" */
export function formatDayLabel(value) {
  const d = parseLocalDateTime(value)
  if (!d) return ''
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`
}

/**
 * 파일 크기 "512B", "12KB", "3.4MB"
 * @param {number|null|undefined} bytes
 */
export function formatFileSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes}B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`
  const mb = Math.round((bytes / (1024 * 1024)) * 10) / 10
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)}MB`
}

/**
 * 파일 이름의 마지막 점 뒤(소문자). 없으면 ''.
 * 백엔드(FileNames.extension)와 같이 점으로 시작하는 이름(".png")과 점으로 끝나는 이름("a.")은 확장자가 없는 것으로 본다.
 */
export function fileExtension(name) {
  const n = String(name || '').trim()
  const i = n.lastIndexOf('.')
  if (i <= 0 || i === n.length - 1) return ''
  return n.slice(i + 1).toLowerCase()
}

/** 이미지로 보낼 파일인지(IMAGE, 아니면 FILE) */
export function isImageFile(file) {
  return IMAGE_EXTENSIONS.includes(fileExtension(file?.name))
}

/**
 * 채팅 첨부 검사. 문제가 있으면 안내 문구, 없으면 ''.
 * @param {File} file
 * @returns {string}
 */
export function validateChatFile(file) {
  if (!file) return ''
  // 백엔드와 같은 순서: 빈 파일 → 크기 → 확장자
  if (!file.size) return messageOf('EMPTY_FILE')
  if (file.size > MAX_FILE_BYTES) return messageOf('PAYLOAD_TOO_LARGE')
  if (!CHAT_FILE_EXTENSIONS.includes(fileExtension(file.name))) return messageOf('UNSUPPORTED_FILE_TYPE')
  return ''
}

/** text가 original이거나 그것을 고친 글인지. 앞뒤로 그대로인 부분이 원래 글의 절반 이상이면 고친 글로 본다. */
export function isEditOf(text, original) {
  const max = Math.min(text.length, original.length)
  let head = 0
  while (head < max && text[head] === original[head]) head += 1
  let tail = 0
  while (tail < max - head && text.at(-1 - tail) === original.at(-1 - tail)) tail += 1
  return head + tail > 0 && (head + tail) * 2 >= original.length
}

/** 파일 선택 창의 accept 값 */
export const CHAT_FILE_ACCEPT = CHAT_FILE_EXTENSIONS.map((e) => `.${e}`).join(',')
