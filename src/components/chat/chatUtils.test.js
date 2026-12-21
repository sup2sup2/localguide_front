import { describe, expect, it } from 'vitest'
import {
  compareIds,
  fileExtension,
  formatDayLabel,
  formatFileSize,
  formatRoomTime,
  isImageFile,
  maxId,
  mergeMessages,
  roomName,
  validateChatFile,
} from './chatUtils'
import { ERROR_MESSAGES } from '@/api/errors'

const fileOf = (name, size) => {
  const f = new File(['x'], name)
  Object.defineProperty(f, 'size', { value: size })
  return f
}

describe('chatUtils', () => {
  it('compareIds는 큰 숫자 문자열도 자릿수부터 비교한다', () => {
    expect(compareIds('9', '10')).toBeLessThan(0)
    expect(compareIds('12345678901234567890', '12345678901234567889')).toBeGreaterThan(0)
    expect(compareIds('5', '5')).toBe(0)
    expect(compareIds(null, '1')).toBeLessThan(0)
    expect(maxId('9', '10')).toBe('10')
    expect(maxId(null, '3')).toBe('3')
  })

  it('mergeMessages는 messageId로 중복을 없애고 오래된 것부터 정렬한다', () => {
    const list = mergeMessages([{ messageId: '10' }, { messageId: '9' }], [{ messageId: '11' }, { messageId: '9' }])
    expect(list.map((m) => m.messageId)).toEqual(['9', '10', '11'])
  })

  it('roomName: DIRECT는 상대 닉네임, 탈퇴면 탈퇴한 회원, GROUP은 제목', () => {
    expect(roomName({ roomType: 'DIRECT', otherUser: { userId: '3', nickname: '마실' } })).toBe('마실')
    expect(roomName({ roomType: 'DIRECT', otherUser: { userId: null, nickname: '탈퇴한 회원' } })).toBe('탈퇴한 회원')
    expect(roomName({ roomType: 'GROUP', title: '북촌 산책 모임' })).toBe('북촌 산책 모임')
  })

  it('formatRoomTime: 오늘은 시:분, 올해는 월일, 그 전은 날짜', () => {
    const now = new Date(2026, 11, 20, 18, 0)
    expect(formatRoomTime('2026-12-20T09:05:00', now)).toBe('09:05')
    expect(formatRoomTime('2026-12-19T23:00:00', now)).toBe('12월 19일')
    expect(formatRoomTime('2025-12-19T23:00:00', now)).toBe('2025.12.19')
    expect(formatRoomTime(null, now)).toBe('')
  })

  it('formatDayLabel, formatFileSize', () => {
    expect(formatDayLabel('2026-12-20T09:00:00')).toBe('2026년 12월 20일 일요일')
    expect(formatFileSize(512)).toBe('512B')
    expect(formatFileSize(2048)).toBe('2KB')
    expect(formatFileSize(3.4 * 1024 * 1024)).toBe('3.4MB')
  })

  it('파일 검사: 확장자(마지막 점 뒤, 대소문자 무시), 빈 파일, 10MB', () => {
    expect(fileExtension('a.b.PNG')).toBe('png')
    expect(fileExtension('noext')).toBe('')
    // 백엔드처럼 점으로 시작하거나 끝나는 이름은 확장자가 없다
    expect(fileExtension('.png')).toBe('')
    expect(fileExtension('a.')).toBe('')
    expect(validateChatFile(fileOf('.png', 10))).toBe(ERROR_MESSAGES.UNSUPPORTED_FILE_TYPE)
    // 백엔드와 같은 순서: 빈 파일 → 크기 → 확장자
    expect(validateChatFile(fileOf('a.exe', 0))).toBe(ERROR_MESSAGES.EMPTY_FILE)
    expect(validateChatFile(fileOf('a.exe', 11 * 1024 * 1024))).toBe(ERROR_MESSAGES.PAYLOAD_TOO_LARGE)
    expect(isImageFile(fileOf('사진.JPG', 10))).toBe(true)
    expect(isImageFile(fileOf('문서.pdf', 10))).toBe(false)
    expect(validateChatFile(fileOf('a.png', 10))).toBe('')
    expect(validateChatFile(fileOf('a.exe', 10))).toBe(ERROR_MESSAGES.UNSUPPORTED_FILE_TYPE)
    expect(validateChatFile(fileOf('a.zip', 0))).toBe(ERROR_MESSAGES.EMPTY_FILE)
    expect(validateChatFile(fileOf('a.zip', 10 * 1024 * 1024))).toBe('')
    expect(validateChatFile(fileOf('a.zip', 10 * 1024 * 1024 + 1))).toBe(ERROR_MESSAGES.PAYLOAD_TOO_LARGE)
  })
})
