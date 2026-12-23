import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/admin', () => ({ setContentHidden: vi.fn(), deleteContent: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { deleteContent, setContentHidden } = await import('@/api/admin')
const { changeHidden, removeContent } = await import('./contentActions')

const post = { type: 'post', id: '10', title: '북촌 노트' }
const comment = { type: 'comment', id: '20', title: '댓글' }

beforeEach(() => {
  vi.mocked(setContentHidden).mockReset()
  vi.mocked(deleteContent).mockReset().mockResolvedValue(null)
})

describe('changeHidden', () => {
  it('숨기고 복구한 결과를 알린다', async () => {
    vi.mocked(setContentHidden).mockResolvedValueOnce({ hidden: true })
    expect(await changeHidden(post, true)).toEqual({ tone: 'ok', text: '숨겼어요.' })
    expect(setContentHidden).toHaveBeenLastCalledWith('post', '10', true)

    vi.mocked(setContentHidden).mockResolvedValueOnce({ hidden: false })
    expect(await changeHidden(post, false)).toEqual({ tone: 'ok', text: '복구해서 다시 공개됐어요.' })
    expect(setContentHidden).toHaveBeenLastCalledWith('post', '10', false)
  })

  it.each([new ApiError(0, 'TIMEOUT', 'x'), new ApiError(502, 'UNKNOWN', 'x')])(
    '응답을 못 받으면($code) 저절로 다시 보내지 않고, 확인한 뒤 다시 눌러도 된다고 알린다',
    async (error) => {
      vi.mocked(setContentHidden).mockRejectedValue(error)
      const notice = await changeHidden(post, true)
      expect(notice.tone).toBe('warn')
      expect(notice.text).toContain('알 수 없어요')
      expect(notice.text).toContain('"숨긴 추천 글"을 확인하고')
      expect(setContentHidden).toHaveBeenCalledTimes(1)
    },
  )

  // 처리를 마치는 순간 서버와 DB의 연결이 끊기면, 처리됐어도 500 INTERNAL_ERROR가 온다
  it('서버 오류면 처리됐는지 알 수 없다고 알린다', async () => {
    vi.mocked(setContentHidden).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const notice = await changeHidden(post, false)
    expect(notice.tone).toBe('warn')
    expect(notice.text).toContain('서버에 문제가 생겨 복구됐는지 알 수 없어요')
    expect(setContentHidden).toHaveBeenCalledTimes(1)
  })

  it('404면 이미 지워졌다고 알리고, 서버가 거절한 오류는 던진다', async () => {
    vi.mocked(setContentHidden).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'x'))
    expect((await changeHidden(post, false)).text).toContain('이미 지워진')

    const error = new ApiError(403, 'FORBIDDEN', 'x')
    vi.mocked(setContentHidden).mockRejectedValueOnce(error)
    await expect(changeHidden(post, false)).rejects.toBe(error)
  })

  it('401 뒤 토큰 재발급이 끊긴 경우는 처리되지 않은 것이라 던진다', async () => {
    const error = new ApiError(0, 'NETWORK_ERROR', 'x', { config: { url: '/auth/refresh' } })
    vi.mocked(setContentHidden).mockRejectedValue(error)
    await expect(changeHidden(post, true)).rejects.toBe(error)
  })

  it('댓글을 복구하면 글이나 원래 댓글이 숨겨졌을 때 보이지 않는다고 알린다', async () => {
    vi.mocked(setContentHidden).mockResolvedValue({ hidden: false })
    expect((await changeHidden(comment, false)).text).toContain('그것도 복구해야 보여요')
  })
})

describe('removeContent', () => {
  it('지운 결과를 알리고, 404면 이미 지워졌다고 알린다', async () => {
    expect(await removeContent(comment)).toEqual({ tone: 'ok', text: '댓글을 지웠어요.' })
    expect(deleteContent).toHaveBeenCalledWith('comment', '20')

    vi.mocked(deleteContent).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'))
    expect((await removeContent(post)).text).toContain('이미 지워진')
  })

  it('그 밖의 실패는 던진다', async () => {
    vi.mocked(deleteContent).mockRejectedValue(new ApiError(0, 'TIMEOUT', 'x'))
    await expect(removeContent(post)).rejects.toMatchObject({ code: 'TIMEOUT' })
  })
})
