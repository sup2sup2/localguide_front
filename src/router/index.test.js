import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'

vi.mock('./scrollRestore', () => ({
  beginLeave: vi.fn(),
  enterEntry: vi.fn((_path, saved) => saved),
  restoreScroll: vi.fn(),
  saveOnPageHide: vi.fn(),
}))

const { beginLeave, enterEntry, restoreScroll, saveOnPageHide } = await import('./scrollRestore')
const { createAppRouter } = await import('./index')

let router
beforeEach(async () => {
  vi.clearAllMocks()
  router = createAppRouter(createMemoryHistory())
  await router.push('/places/1')
})
afterEach(() => {
  document.title = ''
})

describe('탭 제목', () => {
  it('화면을 옮기면 그 화면의 제목을 쓴다', async () => {
    expect(document.title).toBe('관광지 정보 | Masil')
    await router.push('/explore')
    expect(document.title).toBe('둘러보기 | Masil')
  })

  it('첫 화면이 홈이어도 제목을 넣는다', async () => {
    document.title = ''
    await createAppRouter(createMemoryHistory()).push('/')
    expect(document.title).toBe('Masil - 천천히 걸어야 보이는 동네')
  })

  it('이동을 취소하면 지금 제목을 그대로 둔다', async () => {
    document.title = '경복궁 | Masil'
    router.beforeEach(() => false)
    await router.push('/explore')
    expect(router.currentRoute.value.path).toBe('/places/1')
    expect(document.title).toBe('경복궁 | Masil')
  })

  it('본문 바로가기(#main)로 가도 상세 화면이 넣은 제목을 그대로 둔다', async () => {
    document.title = '경복궁 | Masil'
    await router.push('/places/1#main')
    expect(document.title).toBe('경복궁 | Masil')
    await router.push('/places/2')
    expect(document.title).toBe('관광지 정보 | Masil')
  })
})

describe('스크롤', () => {
  const behave = (...args) => router.options.scrollBehavior(...args)
  const at = (path) => router.resolve(path)

  it('저장된 위치는 내용이 그려진 뒤 옮기도록 맡긴다', async () => {
    expect(behave(at('/explore'), at('/places/1'), { left: 0, top: 900 })).toBe(false)
    expect(enterEntry).toHaveBeenLastCalledWith('/explore', { left: 0, top: 900 })
    expect(restoreScroll).toHaveBeenCalledWith({ left: 0, top: 900 })
  })

  it('되돌리는 중에 떠난 화면이면 따로 남긴 위치를 쓴다', () => {
    vi.mocked(enterEntry).mockReturnValueOnce({ left: 0, top: 1200 })
    expect(behave(at('/guides'), at('/chat'), { left: 0, top: 0 })).toBe(false)
    expect(restoreScroll).toHaveBeenCalledWith({ left: 0, top: 1200 })
  })

  it('이동을 시작할 때와 새로고침할 때 떠날 준비를 하고, 같은 주소로 다시 가면 화면이 바뀐 것으로 보지 않는다', async () => {
    vi.mocked(beginLeave).mockClear()
    await router.push('/explore')
    expect(beginLeave).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('pagehide'))
    expect(saveOnPageHide).toHaveBeenCalled()

    vi.mocked(enterEntry).mockClear()
    await router.push('/explore')
    await Promise.resolve()
    expect(enterEntry).not.toHaveBeenCalled()
  })

  it('새 화면은 맨 위, 쿼리만 바뀌면 그대로, 해시는 그 자리로 간다', () => {
    expect(behave(at('/explore'), at('/'), null)).toEqual({ top: 0 })
    expect(behave(at('/explore?page=2'), at('/explore'), null)).toBe(false)
    expect(behave(at('/explore#main'), at('/explore'), null)).toMatchObject({ el: '#main' })
    expect(restoreScroll).not.toHaveBeenCalled()
  })
})
