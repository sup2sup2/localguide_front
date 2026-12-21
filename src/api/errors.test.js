import { describe, expect, it } from 'vitest'
import { ApiError } from './http'
import { ERROR_MESSAGES, messageOf } from './errors'

describe('messageOf', () => {
  it('에러 코드에 맞는 문구를 돌려준다', () => {
    expect(messageOf(new ApiError(409, 'DUPLICATE_NICKNAME', 'dup'))).toBe(ERROR_MESSAGES.DUPLICATE_NICKNAME)
    expect(messageOf('KEYWORD_TOO_LONG')).toBe(ERROR_MESSAGES.KEYWORD_TOO_LONG)
  })

  it('모르는 코드의 5xx는 서버 오류 문구', () => {
    expect(messageOf(new ApiError(502, 'SOMETHING', 'x'))).toBe(ERROR_MESSAGES.INTERNAL_ERROR)
  })

  it('모르는 코드는 fallback', () => {
    expect(messageOf(new Error('x'), '기본')).toBe('기본')
    expect(messageOf(null)).toBe(ERROR_MESSAGES.UNKNOWN)
  })

  it('사과 표현을 쓰지 않는다', () => {
    for (const text of Object.values(ERROR_MESSAGES)) {
      expect(text).not.toMatch(/죄송|미안|사과/)
    }
  })
})
