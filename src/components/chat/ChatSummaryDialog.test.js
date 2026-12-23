import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/chat', () => ({ summarizeRoom: vi.fn(), getSummaryUsage: vi.fn() }))

const { getSummaryUsage, summarizeRoom } = await import('@/api/chat')
const { ApiError } = await import('@/api/http')
const { ERROR_MESSAGES } = await import('@/api/errors')
const { default: ChatSummaryDialog } = await import('./ChatSummaryDialog.vue')

const RESULT = { summary: '토요일에 만나요', decisions: [], openQuestions: [], messageCount: 3, hasOlder: false, createdAt: '2026-12-23T10:00:00' }
const usage = (remaining, status = remaining ? 'AVAILABLE' : 'USER_LIMIT') => ({ dailyLimit: 10, remaining, status })
let now = 0
let w = null

beforeAll(() => {
  const proto = window.HTMLDialogElement.prototype
  proto.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  proto.close = function close() {
    this.removeAttribute('open')
  }
})
beforeEach(async () => {
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (f) => f())
  vi.mocked(summarizeRoom).mockReset()
  vi.mocked(getSummaryUsage).mockReset().mockResolvedValue(usage(7))
  w = mount(ChatSummaryDialog, { props: { open: true, roomId: '8' }, attachTo: document.body })
  await flushPromises()
})
afterEach(() => {
  w.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const button = (text) => w.findAll('button').find((b) => b.text() === text)
/** ms 뒤에 포인터로 누른다 */
async function press(text, ms) {
  now += ms
  const e = new MouseEvent('click', { detail: 1, bubbles: true, cancelable: true })
  Object.defineProperty(e, 'timeStamp', { value: now })
  button(text).element.dispatchEvent(e)
  await flushPromises()
}

describe('두 번 누르기', () => {
  it('"요약"을 두 번 눌러도 안내를 읽기 전에 보내지 않고, 잠시 뒤에는 보낸다', async () => {
    vi.mocked(summarizeRoom).mockReturnValue(new Promise(() => {}))
    await press('요약하기', 150)
    expect(summarizeRoom).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(button('닫기').element)
    await press('요약하기', 600)
    expect(summarizeRoom).toHaveBeenCalledTimes(1)
  })

  it('"요약하기"를 누른 직후의 "닫기"는 무시한다', async () => {
    vi.mocked(summarizeRoom).mockReturnValue(new Promise(() => {}))
    await press('요약하기', 600)
    await press('닫기', 150)
    expect(w.emitted('update:open')).toBeUndefined()
    await press('닫기', 600)
    expect(w.emitted('update:open')).toEqual([[false]])
  })

  it('결과가 온 직후의 "다시 요약하기"는 무시한다', async () => {
    let answer
    vi.mocked(summarizeRoom).mockReturnValue(new Promise((r) => (answer = r)))
    await press('요약하기', 600)
    now += 5000
    answer(RESULT)
    await flushPromises()
    await press('다시 요약하기', 100)
    expect(summarizeRoom).toHaveBeenCalledTimes(1)
    await press('다시 요약하기', 600)
    expect(summarizeRoom).toHaveBeenCalledTimes(2)
  })

  it('키보드로는 바로 보낼 수 있다', async () => {
    vi.mocked(summarizeRoom).mockReturnValue(new Promise(() => {}))
    await button('요약하기').trigger('click')
    expect(summarizeRoom).toHaveBeenCalledTimes(1)
  })
})

describe('남은 횟수', () => {
  const left = () => w.find('.summary-dialog__usage').text()
  const alert = () => w.find('[role="alert"]')
  const limited = () => new ApiError(429, 'CHAT_SUMMARY_LIMITED', 'x')
  const run = async (text = '요약하기') => {
    await button(text).trigger('click')
    await flushPromises()
  }
  /** 닫았다가 usage로 다시 연다 */
  async function reopen(next) {
    await w.setProps({ open: false })
    if (next instanceof Error) vi.mocked(getSummaryUsage).mockRejectedValue(next)
    else vi.mocked(getSummaryUsage).mockResolvedValue(next)
    await w.setProps({ open: true })
    await flushPromises()
  }

  /** 응답 설정을 그대로 두고 닫았다가 다시 연다 */
  async function reopenPending() {
    await w.setProps({ open: false })
    await w.setProps({ open: true })
    await flushPromises()
  }

  it('열 때 한 번만 묻고, 만든 뒤에는 응답에 든 값으로 바꾼다', async () => {
    expect(getSummaryUsage).toHaveBeenCalledTimes(1)
    expect(getSummaryUsage).toHaveBeenCalledWith('8', { signal: expect.any(AbortSignal) })
    expect(summarizeRoom).not.toHaveBeenCalled()
    expect(w.find('.summary-dialog__usage').attributes('role')).toBe('status')
    expect(left()).toBe('오늘 7번 더 요약할 수 있어요.')

    let answer
    vi.mocked(summarizeRoom).mockReturnValue(new Promise((r) => (answer = r)))
    await run()
    expect(left()).toBe('')
    answer({ ...RESULT, reused: false, usage: usage(6) })
    await flushPromises()
    expect(left()).toBe('오늘 6번 더 요약할 수 있어요.')
    expect(getSummaryUsage).toHaveBeenCalledTimes(1)
  })

  it('앞서 만든 요약이면 줄지 않았다고 알린다', async () => {
    vi.mocked(summarizeRoom).mockResolvedValue({ ...RESULT, reused: true, usage: usage(7) })
    await run()
    expect(left()).toBe('대화가 그대로라 앞서 만든 요약을 보여 드려요. 횟수는 줄지 않았어요. 오늘 7번 더 요약할 수 있어요.')
  })

  it('다 써도 막지 않아 앞서 만든 요약을 볼 수 있다', async () => {
    await reopen(usage(0))
    expect(left()).toBe('오늘 요약을 모두 썼어요. 내일 다시 쓸 수 있어요. 대화가 그대로면 앞서 만든 요약은 볼 수 있어요.')
    expect(button('요약하기').attributes('disabled')).toBeUndefined()
    vi.mocked(summarizeRoom).mockResolvedValue({ ...RESULT, reused: true, usage: usage(0) })
    await run()
    expect(w.text()).toContain('토요일에 만나요')
    expect(left()).toContain('횟수는 줄지 않았어요. 오늘 요약을 모두 썼어요.')
  })

  it('서버 전체가 찼으면 열 때부터 알린다', async () => {
    await reopen(usage(7, 'SERVER_LIMIT'))
    expect(left()).toContain('쓴 사람이 많아')
    expect(left()).not.toContain('7번')
  })

  it('만드는 중(BUSY)은 곧 풀리므로 열 때는 숫자만 보인다', async () => {
    await reopen(usage(7, 'BUSY'))
    expect(left()).toBe('오늘 7번 더 요약할 수 있어요.')
  })

  it.each([
    [usage(0), '오늘 요약을 모두 썼어요. 내일 다시 쓸 수 있어요.', false, ''],
    [usage(7, 'SERVER_LIMIT'), '오늘은 요약을 쓴 사람이 많아 더 만들 수 없어요. 내일 다시 쓸 수 있어요.', false, ''],
    [usage(7, 'BUSY'), '지금 다른 요약을 만들고 있어요.', true, '오늘 7번 더 요약할 수 있어요.'],
    [usage(0, 'BUSY'), '지금 다른 요약을 만들고 있어요.', true, '오늘 요약을 모두 썼어요. 내일 다시 쓸 수 있어요.'],
    [usage(7), '지금 다른 요약을 만들고 있어요.', true, '오늘 7번 더 요약할 수 있어요.'], // 묻는 사이에 끝났다
  ])('거절되면 이유를 나눠 알린다 %o', async (next, text, retry, line) => {
    vi.mocked(summarizeRoom).mockRejectedValue(limited())
    vi.mocked(getSummaryUsage).mockResolvedValue(next)
    await run()
    expect(alert().text()).toContain(text)
    expect(!!button('다시 시도')).toBe(retry)
    expect(left()).toBe(line)
    expect(getSummaryUsage).toHaveBeenCalledTimes(2)
  })

  it('거절되고 이유도 받지 못하면 여러 이유를 함께 적은 문구를 보인다', async () => {
    vi.mocked(summarizeRoom).mockRejectedValue(limited())
    vi.mocked(getSummaryUsage).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x'))
    await run()
    expect(alert().text()).toContain(ERROR_MESSAGES.CHAT_SUMMARY_LIMITED)
    expect(button('다시 시도')).toBeTruthy()
    expect(left()).toBe('')
  })

  it('요약하지 못하면 줄었을 수 있어 횟수를 다시 받는다', async () => {
    let answer
    vi.mocked(summarizeRoom).mockRejectedValue(new ApiError(503, 'CHAT_SUMMARY_UNAVAILABLE', 'x'))
    vi.mocked(getSummaryUsage).mockReturnValue(new Promise((r) => (answer = r)))
    await run()
    expect(alert().text()).toContain(ERROR_MESSAGES.CHAT_SUMMARY_UNAVAILABLE)
    expect(left()).toBe('')
    answer(usage(6))
    await flushPromises()
    expect(left()).toBe('오늘 6번 더 요약할 수 있어요.')
  })

  // 404는 이 API가 없는 예전 백엔드에서도 온다
  it.each([new ApiError(404, 'NOT_FOUND', 'x'), new ApiError(0, 'TIMEOUT', 'x')])(
    '횟수를 받지 못해도 숫자 없이 요약할 수 있다 %s',
    async (e) => {
      await reopen(e)
      expect(left()).toBe('')
      expect(alert().exists()).toBe(false)
      expect(w.emitted('missing')).toBeUndefined()
      vi.mocked(summarizeRoom).mockResolvedValue(RESULT) // 예전 응답에는 usage가 없다
      await run()
      expect(w.text()).toContain('토요일에 만나요')
      expect(left()).toBe('')
    },
  )

  it('닫으면 횟수 요청도 취소한다', async () => {
    vi.mocked(getSummaryUsage).mockReturnValue(new Promise(() => {}))
    await reopenPending()
    const { signal } = vi.mocked(getSummaryUsage).mock.calls.at(-1)[1]
    expect(signal.aborted).toBe(false)
    await w.setProps({ open: false })
    expect(signal.aborted).toBe(true)
  })

  it('거절된 이유를 받는 사이 닫으면, 다시 연 창에 그 오류를 보이지 않는다', async () => {
    let reason
    vi.mocked(summarizeRoom).mockRejectedValue(limited())
    vi.mocked(getSummaryUsage).mockReturnValue(new Promise((r) => (reason = r)))
    await run()
    await reopen(usage(7))
    reason(usage(0))
    await flushPromises()
    expect(alert().exists()).toBe(false)
    expect(button('요약하기')).toBeTruthy()
    expect(left()).toBe('오늘 7번 더 요약할 수 있어요.')
  })

  it('요약을 시작한 뒤에 온 앞선 횟수는 버린다', async () => {
    let old
    await w.setProps({ open: false })
    vi.mocked(getSummaryUsage).mockReturnValue(new Promise((r) => (old = r)))
    await w.setProps({ open: true })
    vi.mocked(summarizeRoom).mockResolvedValue({ ...RESULT, usage: usage(6) })
    await run()
    expect(vi.mocked(getSummaryUsage).mock.calls.at(-1)[1].signal.aborted).toBe(true)
    old(usage(7))
    await flushPromises()
    expect(left()).toBe('오늘 6번 더 요약할 수 있어요.')
  })
})
