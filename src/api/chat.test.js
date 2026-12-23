import { afterAll, expect, it } from 'vitest'
import { getRooms, getSummaryUsage, summarizeRoom } from './chat'
import { http } from './http'

const originalAdapter = http.defaults.adapter
afterAll(() => {
  http.defaults.adapter = originalAdapter
})

it('대화 요약은 본문 없이 POST로 보내고, 이 요청만 60초까지 기다린다', async () => {
  const sent = []
  http.defaults.adapter = async (config) => {
    sent.push(config)
    const data = { success: true, code: 'OK', message: 'OK', data: { summary: null } }
    return { data, status: 200, statusText: '', headers: {}, config, request: {} }
  }
  const ctrl = new AbortController()
  await expect(summarizeRoom('9007199254740993', { signal: ctrl.signal })).resolves.toEqual({ summary: null })
  await getRooms()
  await getSummaryUsage('12', { signal: ctrl.signal })
  expect(sent[0]).toMatchObject({ method: 'post', url: '/chat/rooms/9007199254740993/summary', timeout: 60000 })
  expect(sent[0].data ?? null).toBeNull()
  expect(sent[0].signal).toBe(ctrl.signal)
  expect(sent[1].timeout).toBe(15000)
  expect(sent[2]).toMatchObject({ method: 'get', url: '/chat/rooms/12/summary/usage', timeout: 5000 })
  expect(sent[2].signal).toBe(ctrl.signal)
})
