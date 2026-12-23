import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/admin', () => ({ getAdminUsers: vi.fn(), runTourSync: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getAdminUsers, runTourSync } = await import('@/api/admin')
const { useAuthStore } = await import('./auth')
const { useAdminStore } = await import('./admin')

const forbidden = () => new ApiError(403, 'FORBIDDEN', 'x')
const member = (userId) => ({ userId, nickname: `회원${userId}`, provider: 'KAKAO' })

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

let auth, admin
beforeEach(() => {
  vi.mocked(getAdminUsers).mockReset().mockResolvedValue({ content: [] })
  vi.mocked(runTourSync).mockReset()
  setActivePinia(createPinia())
  auth = useAuthStore()
  admin = useAdminStore()
  auth.user = member('1')
})

describe('관리자 판별', () => {
  it('조회가 성공하면 관리자이고, 답을 받은 뒤에는 다시 묻지 않는다', async () => {
    await Promise.all([admin.check(), admin.check()])
    await admin.check()
    expect(admin.isAdmin).toBe(true)
    expect(getAdminUsers).toHaveBeenCalledTimes(1)
    expect(getAdminUsers).toHaveBeenCalledWith({ page: 1, size: 1 })
  })

  it('403이면 관리자가 아니다', async () => {
    vi.mocked(getAdminUsers).mockRejectedValue(forbidden())
    await admin.check()
    expect(admin.status).toBe('denied')
  })

  it.each([
    new ApiError(0, 'NETWORK_ERROR', 'x'),
    new ApiError(500, 'INTERNAL_ERROR', 'x'),
    new ApiError(403, 'INVALID_ORIGIN', 'x'),
  ])('$code 는 확인 실패이고 다시 시도할 수 있다', async (error) => {
    vi.mocked(getAdminUsers).mockRejectedValueOnce(error)
    await admin.check()
    expect(admin.status).toBe('error')
    await admin.check()
    expect(admin.isAdmin).toBe(true)
    expect(admin.error).toBe(null)
  })

  it('비로그인이면 묻지 않는다', async () => {
    auth.user = null
    await admin.check()
    expect(getAdminUsers).not.toHaveBeenCalled()
  })

  it('로그아웃하면 결과를 바로 버린다', async () => {
    await admin.check()
    auth.user = null
    expect(admin.status).toBe('idle')
    auth.user = member('1')
    expect(admin.isAdmin).toBe(false)
  })

  it('계정을 바꾼 뒤 늦게 온 이전 응답은 새 결과를 덮지 않는다', async () => {
    const old = deferred()
    vi.mocked(getAdminUsers).mockReturnValueOnce(old.promise).mockRejectedValueOnce(forbidden())
    const first = admin.check()
    auth.user = member('2')
    await admin.check()
    expect(admin.status).toBe('denied')
    old.resolve({ content: [] })
    await first
    expect(admin.status).toBe('denied')
  })

  it('판별하며 받은 회원 목록은 5초 안에 한 번만 돌려준다', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1000 })
    try {
      const page = { content: [], totalElements: 3 }
      vi.mocked(getAdminUsers).mockResolvedValue(page)
      expect(admin.takeCheckedUsers()).toBe(null)
      await admin.check()
      vi.setSystemTime(5999)
      expect(admin.takeCheckedUsers()).toEqual(page)
      expect(admin.takeCheckedUsers()).toBe(null)

      auth.user = member('2')
      await admin.check()
      vi.setSystemTime(10999)
      expect(admin.takeCheckedUsers()).toBe(null)
    } finally {
      vi.useRealTimers()
    }
  })

  it('판별하며 받은 회원 목록은 회원이 바뀌면 버린다', async () => {
    await admin.check()
    auth.user = member('2')
    expect(admin.takeCheckedUsers()).toBe(null)
  })

  it('작업 중 403을 받으면 권한 없음으로 바꾸되, 이전 계정의 403은 무시한다', async () => {
    await admin.check()
    const old = deferred()
    const pending = admin.guard(() => old.promise).catch(() => {})
    auth.user = member('2')
    await admin.check()
    old.reject(forbidden())
    await pending
    expect(admin.isAdmin).toBe(true)
    await expect(admin.guard(() => Promise.reject(forbidden()))).rejects.toMatchObject({ status: 403 })
    expect(admin.status).toBe('denied')
  })
})

describe('수동 동기화', () => {
  it('실행 중에는 다시 보내지 않고, 결과를 남긴다', async () => {
    const run = deferred()
    vi.mocked(runTourSync).mockReturnValue(run.promise)
    const first = admin.runSync()
    await admin.runSync()
    expect(runTourSync).toHaveBeenCalledTimes(1)
    expect(admin.syncRunning).toBe(true)
    run.resolve({ insertedCount: 1 })
    await first
    expect(admin.syncRunning).toBe(false)
    expect(admin.syncOutcome).toEqual({ result: { insertedCount: 1 } })
  })

  it('계정이 바뀌면 이전 계정의 결과를 남기지 않는다', async () => {
    const run = deferred()
    vi.mocked(runTourSync).mockReturnValue(run.promise)
    const first = admin.runSync()
    auth.user = member('2')
    run.resolve({})
    await first
    expect(admin.syncOutcome).toBe(null)
  })
})

describe('변경 작업', () => {
  const job = (run) => ({ subject: '글', origin: null, run, failure: () => ({ tone: 'error', text: '실패' }) })

  it('하나가 끝날 때까지 다음 작업을 보내지 않는다', async () => {
    const first = deferred()
    const second = vi.fn()
    const pending = admin.runTask(job(() => first.promise))
    await admin.runTask(job(second))
    expect(second).not.toHaveBeenCalled()
    first.resolve({ tone: 'ok', text: '끝' })
    await pending
    expect(admin.task).toBe(null)
    expect(admin.taskNotice).toMatchObject({ text: '끝', subject: '글' })
  })

  it('계정이 바뀌면 진행 상태와 결과를 비우고, 늦은 결과도 버린다', async () => {
    const first = deferred()
    const pending = admin.runTask(job(() => first.promise))
    auth.user = member('2')
    expect(admin.task).toBe(null)
    first.resolve({ tone: 'ok', text: '끝' })
    await pending
    expect(admin.taskNotice).toBe(null)
    expect(admin.taskDone).toBe(0)
  })
})
