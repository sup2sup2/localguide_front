import { AxiosError } from 'axios'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import * as admin from './admin'
import { isOutcomeUnknown, messageOf } from './errors'
import { http } from './http'
import { setAccessToken } from './token'

const originalAdapter = http.defaults.adapter
let sent = []

beforeEach(() => {
  sent = []
  http.defaults.adapter = async (config) => {
    sent.push(config)
    const data = { success: true, code: 'OK', message: 'OK', data: null }
    return { data, status: 200, statusText: '', headers: {}, config, request: {} }
  }
})
afterAll(() => {
  http.defaults.adapter = originalAdapter
})

describe('관리자 API', () => {
  it.each([
    [() => admin.getAdminUsers({ page: 2 }), 'get', '/admin/users'],
    [() => admin.withdrawUser('9007199254740993'), 'delete', '/admin/users/9007199254740993'],
    [() => admin.revokeUserVerification('3'), 'delete', '/admin/users/3/local-verification'],
    [() => admin.setContentHidden('comment', '5', true), 'patch', '/admin/contents/comment/5/hide'],
    [() => admin.deleteContent('recruit', '6'), 'delete', '/admin/contents/recruit/6'],
    [() => admin.getTourSyncLogs({ page: 1, size: 1 }), 'get', '/admin/tour-sync/logs'],
    [() => admin.runTourSync(), 'post', '/admin/tour-sync/run'],
    [() => admin.getRecruitsForAdmin({ page: 1 }), 'get', '/guide-recruits'],
  ])('경로와 메서드 %#', async (call, method, url) => {
    await call()
    expect(sent).toHaveLength(1)
    expect([sent[0].method, sent[0].url]).toEqual([method, url])
  })

  it('빈 조건은 보내지 않는다', async () => {
    await admin.getAdminUsers({ nickname: '', verificationStatus: 'EXPIRED', page: 1 })
    expect(sent[0].params).toEqual({ verificationStatus: 'EXPIRED', page: 1 })
  })

  it('수동 동기화만 타임아웃을 늘린다', async () => {
    await admin.runTourSync()
    await admin.getTourSyncLogs()
    expect(sent.map((c) => c.timeout)).toEqual([admin.TOUR_SYNC_TIMEOUT, 15000])
  })

  it.each([true, false])('숨김 요청은 바랄 상태(%s)를 본문으로 보낸다', async (hidden) => {
    await admin.setContentHidden('post', '5', hidden)
    expect(JSON.parse(sent[0].data)).toEqual({ hidden })
  })

  it('숨김 요청이 타임아웃돼도 저절로 다시 보내지 않는다', async () => {
    http.defaults.adapter = async (config) => {
      sent.push(config)
      throw new AxiosError('timeout', 'ECONNABORTED', config)
    }
    await expect(admin.setContentHidden('post', '1', true)).rejects.toMatchObject({ code: 'TIMEOUT', status: 0 })
    expect(sent).toHaveLength(1)
  })

  it('401로 거절된 뒤 토큰 재발급이 끊긴 실패는 처리되지 않은 것으로 구분한다', async () => {
    setAccessToken('expired')
    http.defaults.adapter = async (config) => {
      sent.push(config)
      if (config.url === '/auth/refresh') throw new AxiosError('Network Error', 'ERR_NETWORK', config)
      const response = { data: { success: false, code: 'UNAUTHORIZED' }, status: 401, headers: {}, config }
      throw new AxiosError('401', AxiosError.ERR_BAD_REQUEST, config, {}, response)
    }
    const rejected = await admin.setContentHidden('post', '1', true).catch((e) => e)
    expect(sent.map((c) => c.url)).toEqual(['/admin/contents/post/1/hide', '/auth/refresh'])
    expect(rejected.status).toBe(0)
    expect(isOutcomeUnknown(rejected)).toBe(false)

    http.defaults.adapter = async (config) => {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config)
    }
    expect(isOutcomeUnknown(await admin.setContentHidden('post', '1', true).catch((e) => e))).toBe(true)
    setAccessToken(null)
  })

  it('관리자 에러 코드의 문구가 있다', () => {
    expect(messageOf('ADMIN_ACCOUNT_PROTECTED')).toContain('관리자 계정')
    expect(messageOf('TOUR_SYNC_UNAVAILABLE')).toContain('동기화')
  })
})
