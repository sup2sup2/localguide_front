import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/admin', () => ({ toggleContentHidden: vi.fn(), deleteContent: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { deleteContent, toggleContentHidden } = await import('@/api/admin')
const { changeHidden, forgetRecord, removeContent } = await import('./contentActions')
const { canSaveRecords, hiddenRecordsKey, readHiddenRecords, removeHiddenRecord, saveHiddenRecord } =
  await import('./hiddenRecords')

const post = { type: 'post', id: '10', title: '북촌 노트' }
const comment = { type: 'comment', id: '20', title: '댓글', postId: '10' }
const reply = { type: 'comment', id: '21', title: '대댓글', postId: '10', parentId: '20' }
const ids = (adminId = '1') => readHiddenRecords(adminId).map((r) => r.id)

beforeEach(() => {
  localStorage.clear()
  vi.mocked(toggleContentHidden).mockReset()
  vi.mocked(deleteContent).mockReset().mockResolvedValue(null)
})
afterEach(() => vi.restoreAllMocks())

describe('changeHidden', () => {
  it('숨기면 관리자별로 기록하고, 복구하면 뺀다', async () => {
    vi.mocked(toggleContentHidden).mockResolvedValueOnce({ hidden: true })
    expect((await changeHidden('1', post, true)).tone).toBe('ok')
    expect(readHiddenRecords('1')[0]).toMatchObject({ ...post, uncertain: false })
    expect(ids('2')).toEqual([])

    vi.mocked(toggleContentHidden).mockResolvedValueOnce({ hidden: false })
    expect((await changeHidden('1', post, false)).tone).toBe('ok')
    expect(ids()).toEqual([])
  })

  it('복구를 눌렀는데 다시 숨겨졌으면 사실대로 알리고 기록을 남긴다', async () => {
    saveHiddenRecord('1', post)
    vi.mocked(toggleContentHidden).mockResolvedValue({ hidden: true })
    const notice = await changeHidden('1', post, false)
    expect(notice.tone).toBe('warn')
    expect(notice.text).toContain('다시 숨겨졌어요')
    expect(ids()).toEqual(['10'])
    expect(toggleContentHidden).toHaveBeenCalledTimes(1)
  })

  it('숨김을 눌렀는데 공개됐으면 기록하지 않는다', async () => {
    vi.mocked(toggleContentHidden).mockResolvedValue({ hidden: false })
    expect((await changeHidden('1', post, true)).text).toContain('다시 공개됐어요')
    expect(ids()).toEqual([])
  })

  it.each([new ApiError(0, 'TIMEOUT', 'x'), new ApiError(502, 'UNKNOWN', 'x')])(
    '응답을 못 받으면($code) 다시 보내지 않고 확인이 필요한 항목으로 남긴다',
    async (error) => {
      vi.mocked(toggleContentHidden).mockRejectedValue(error)
      const notice = await changeHidden('1', post, true)
      expect(notice.text).toContain('알 수 없어요')
      expect(readHiddenRecords('1')[0].uncertain).toBe(true)
      expect(toggleContentHidden).toHaveBeenCalledTimes(1)
    },
  )

  it('404면 기록에서 빼고, 서버가 거절한 오류는 기록을 건드리지 않고 던진다', async () => {
    saveHiddenRecord('1', post)
    const error = new ApiError(500, 'INTERNAL_ERROR', 'x')
    vi.mocked(toggleContentHidden).mockRejectedValueOnce(error)
    await expect(changeHidden('1', post, false)).rejects.toBe(error)
    expect(ids()).toEqual(['10'])

    vi.mocked(toggleContentHidden).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'x'))
    expect((await changeHidden('1', post, false)).text).toContain('이미 지워진')
    expect(ids()).toEqual([])
  })
})

describe('요청 전 기록', () => {
  const stored = () => JSON.parse(localStorage.getItem(hiddenRecordsKey('1')))

  it.each([true, false])('응답 전에 이탈해도 "확인 필요"로 저장돼 있다(숨김 요청: %s)', async (want) => {
    if (!want) saveHiddenRecord('1', post)
    let respond
    vi.mocked(toggleContentHidden).mockImplementation(() => {
      expect(stored()).toEqual([expect.objectContaining({ ...post, uncertain: true })]) // 보내기 전에 저장했다
      return new Promise((r) => (respond = r))
    })
    const done = changeHidden('1', post, want)
    expect(toggleContentHidden).toHaveBeenCalledTimes(1)
    respond({ hidden: want })
    await done
    expect(stored()).toEqual(want ? [expect.objectContaining({ ...post, uncertain: false })] : [])
  })

  it('처리되지 않은 실패면 요청 전 상태로 되돌린다', async () => {
    vi.mocked(toggleContentHidden).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await expect(changeHidden('1', post, true)).rejects.toBeDefined()
    expect(stored()).toEqual([])

    const before = [{ ...post, hiddenAt: '2026-12-01T00:00:00.000Z', uncertain: false }]
    localStorage.setItem(hiddenRecordsKey('1'), JSON.stringify(before))
    await expect(changeHidden('1', post, false)).rejects.toBeDefined()
    expect(stored()).toEqual(before)
  })

  it('401 뒤 토큰 재발급이 끊긴 경우는 처리되지 않은 것이라 기록을 남기지 않는다', async () => {
    const error = new ApiError(0, 'NETWORK_ERROR', 'x', { config: { url: '/auth/refresh' } })
    vi.mocked(toggleContentHidden).mockRejectedValue(error)
    await expect(changeHidden('1', post, true)).rejects.toBe(error)
    expect(stored()).toEqual([])
  })

  it('기록만 지우면 서버에 보내지 않는다', () => {
    saveHiddenRecord('1', post, { uncertain: true })
    expect(forgetRecord('1', post).tone).toBe('ok')
    expect(stored()).toEqual([])
    expect(toggleContentHidden).not.toHaveBeenCalled()
  })
})

describe('removeContent', () => {
  it('글이나 댓글을 지우면 딸린 댓글의 기록도 뺀다', async () => {
    const other = { type: 'recruit', id: '10', title: '모집' }
    ;[post, comment, reply, other].forEach((r) => saveHiddenRecord('1', r))
    await removeContent('1', comment)
    expect(ids().sort()).toEqual(['10', '10'])
    await removeContent('1', post)
    expect(readHiddenRecords('1').map((r) => r.type)).toEqual(['recruit'])
  })

  it('실패하면 기록을 남긴다', async () => {
    saveHiddenRecord('1', post)
    vi.mocked(deleteContent).mockRejectedValue(new ApiError(0, 'TIMEOUT', 'x'))
    await expect(removeContent('1', post)).rejects.toMatchObject({ code: 'TIMEOUT' })
    expect(ids()).toEqual(['10'])
  })
})

describe('hiddenRecords', () => {
  it.each(['2999-01-01T00:00:00.000Z', 'zzz'])('저장된 시각이 %s여도 복구하거나 지우면 기록이 빠진다', async (hiddenAt) => {
    const seed = () => localStorage.setItem(hiddenRecordsKey('1'), JSON.stringify([{ ...post, hiddenAt }]))
    seed()
    forgetRecord('1', post)
    expect(ids()).toEqual([])

    seed()
    let during
    vi.mocked(toggleContentHidden).mockImplementation(async () => {
      during = readHiddenRecords('1')[0].uncertain
      return { hidden: false }
    })
    await changeHidden('1', post, false)
    expect(during).toBe(true)
    expect(ids()).toEqual([])
  })

  it('댓글을 복구하면 글이나 원래 댓글이 숨겨졌을 때 보이지 않는다고 알린다', async () => {
    vi.mocked(toggleContentHidden).mockResolvedValue({ hidden: false })
    expect((await changeHidden('1', reply, false)).text).toContain('그것도 복구해야 보여요')
  })

  it.each(['{깨짐', 'null', '{"a":1}', '[null, 3, {"type":"x","id":"1"}, {"type":"post","id":5}]'])(
    '깨진 값(%s)은 빈 목록으로 읽는다',
    (value) => {
      localStorage.setItem(hiddenRecordsKey('1'), value)
      expect(ids()).toEqual([])
      expect(saveHiddenRecord('1', post)).toBe(true)
      expect(ids()).toEqual(['10'])
    },
  )

  it('저장소가 막혀도 이 탭에서는 이어지고, 저장하지 못했다고 알린다', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.mocked(toggleContentHidden).mockResolvedValue({ hidden: true })
    const notice = await changeHidden('77', post, true)
    expect(notice).toMatchObject({ tone: 'warn', text: expect.stringContaining('저장하지 못했어요') })
    expect(ids('77')).toEqual(['10'])
    expect(canSaveRecords()).toBe(false)
    setItem.mockRestore()
  })

  it('저장에 실패했던 탭은 다음 저장 때 다른 탭의 변경과 합친다', () => {
    const key = hiddenRecordsKey('1')
    const [a, b, c, d] = ['31', '32', '33', '34'].map((id) => ({ type: 'post', id, title: id }))
    saveHiddenRecord('1', a)
    saveHiddenRecord('1', b)
    const failing = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(removeHiddenRecord('1', a)).toBe(false)
    expect(saveHiddenRecord('1', c)).toBe(false)
    expect(ids().sort()).toEqual(['32', '33'])
    failing.mockRestore()

    // 그사이 다른 탭이 b를 복구하고 d를 숨겼다(a는 저장소에 남아 있다)
    const other = JSON.parse(localStorage.getItem(key)).filter((r) => r.id !== '32')
    localStorage.setItem(key, JSON.stringify([...other, { ...d, hiddenAt: '2026-12-22T00:00:00.000Z' }]))

    expect(saveHiddenRecord('1', post)).toBe(true)
    expect(JSON.parse(localStorage.getItem(key)).map((r) => r.id).sort()).toEqual(['10', '33', '34'])
  })
})
