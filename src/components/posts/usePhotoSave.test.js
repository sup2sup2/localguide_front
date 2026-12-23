import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/files', () => ({ uploadFile: vi.fn() }))
vi.mock('@/utils/shrinkPhoto', () => ({ shrinkPhoto: vi.fn(async (file) => file) }))

const { ApiError } = await import('@/api/http')
const { uploadFile } = await import('@/api/files')
const { useAuthStore } = await import('@/stores/auth')
const { usePhotoSave } = await import('./usePhotoSave')

const LOST = () => new ApiError(0, 'NETWORK_ERROR', 'x')
let wrapper = null
let saver = null
let auth = null
/** 가짜 서버의 글(오래된 것부터) */
let rows = []
let text = ''
let photos = []
const post = vi.fn()
const put = vi.fn()
const list = vi.fn()
const detail = vi.fn()
const done = vi.fn()

const add = (id, body) => rows.push({ id, createdAt: '2026-12-23T10:00:00', ...body })
const kind = {
  list,
  detail,
  idOf: (r) => r.id,
  similar: (r, b) => r.title === b.title,
  matches: (r, b) => r.title === b.title && r.text === b.text && String(r.fileIds) === String(b.fileIds),
}
const save = async () => {
  saver.save({ photos, create: { body: (fileIds) => ({ title: '제목', text, fileIds }), post, put, kind }, done })
  await flushPromises()
}
const answer = async (choice) => {
  saver.question.value.answer(choice)
  await flushPromises()
}
/** 서버는 저장했는데 응답만 끊긴다 */
const saveThenLose = (id) => post.mockImplementationOnce(async (body) => {
  add(id, body)
  throw LOST()
})

beforeEach(() => {
  rows = []
  text = '처음 글'
  photos = []
  setActivePinia(createPinia())
  auth = useAuthStore()
  auth.user = { userId: '9' }
  for (const fn of [post, put, list, detail, done, uploadFile]) vi.mocked(fn).mockReset()
  let next = 100
  post.mockImplementation(async (body) => {
    add(String(++next), body)
    return { id: String(next) }
  })
  put.mockImplementation(async (id, body) => Object.assign(rows.find((r) => r.id === id), body))
  list.mockImplementation(async () => rows.map(({ id, title }) => ({ id, title })).reverse())
  detail.mockImplementation(async (id) => structuredClone(rows.find((r) => r.id === id)))
  let file = 0
  vi.mocked(uploadFile).mockImplementation(async () => ({ fileId: `f${++file}` }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  wrapper = mount({ setup: () => ((saver = usePhotoSave('LOCAL_POST')), () => null) })
})

afterEach(() => {
  wrapper.unmount()
  vi.restoreAllMocks()
})

describe('결과를 모르는 등록', () => {
  it('바로 저장되면 확인 요청을 하나도 보내지 않는다', async () => {
    await save()
    expect(done).toHaveBeenCalledWith({ id: '101' }, false)
    expect(list).not.toHaveBeenCalled()
    expect(detail).not.toHaveBeenCalled()
  })

  it('사진 있는 글: 저장된 글을 찾으면 묻지 않고 그 글로 가며 다시 보내지 않는다', async () => {
    photos = [{ fileId: null, file: new File(['x'], 'a.jpg') }]
    saveThenLose('50')
    await save()
    expect(saver.error.value.code).toBe('OUTCOME_UNKNOWN')
    await save()
    expect(saver.question.value).toBeNull()
    expect(rows).toHaveLength(1)
    expect(put).not.toHaveBeenCalled()
    expect(done.mock.calls[0][0].id).toBe('50')
    expect(uploadFile).toHaveBeenCalledTimes(1)
  })

  it('사진 있는 글: 그사이 고친 내용은 저장된 글에 넣고, 그 수정의 응답도 끊기면 같은 글을 다시 고친다', async () => {
    photos = [{ fileId: null, file: new File(['x'], 'a.jpg') }]
    saveThenLose('50')
    await save()
    text = '고친 글'
    put.mockImplementationOnce(async (id, body) => {
      Object.assign(rows[0], body)
      throw LOST()
    })
    await save()
    expect(saver.error.value.code).toBe('NETWORK_ERROR')
    text = '처음 글' // 되돌려도 서버에는 고친 글이 있으므로 다시 보내야 한다
    await save()
    expect(put).toHaveBeenCalledTimes(2)
    expect(rows).toEqual([expect.objectContaining({ id: '50', text: '처음 글' })])
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('사진 없는 글: 전부터 있던 같은 글일 수 있으므로 스스로 고치지 않고 묻는다', async () => {
    add('7', { title: '제목', text: '처음 글', fileIds: [] }) // 화면을 열기 전부터 있던 글
    post.mockRejectedValueOnce(LOST()) // 서버에 닿지 않았다
    await save()
    text = '고친 글'
    await save()
    expect(saver.question.value.found.map((f) => f.id)).toEqual(['7'])
    expect(put).not.toHaveBeenCalled()

    await answer(null)
    expect(saver.error.value.code).toBe('OUTCOME_UNKNOWN')
    expect(post).toHaveBeenCalledTimes(1)

    await save()
    await answer('new')
    expect(rows.map((r) => [r.id, r.text])).toEqual([['7', '처음 글'], ['101', '고친 글']])
  })

  it('사진 없는 글: 맞다고 하면 그 글을 지금 내용으로 고친다', async () => {
    saveThenLose('50')
    await save()
    text = '고친 글'
    await save()
    await answer('use')
    expect(rows).toEqual([expect.objectContaining({ id: '50', text: '고친 글' })])
  })

  it('같은 글이 여러 개면 하나를 고르지 않고 묻는다', async () => {
    add('6', { title: '제목', text: '처음 글', fileIds: [] })
    saveThenLose('50')
    await save()
    await save()
    expect(saver.question.value.found.map((f) => f.id)).toEqual(['50', '6'])
  })

  it.each(['처음 글', '고친 글'])('다시 보내기로 한 뒤에 생긴 같은 글도 다른 탭에서 올린 것일 수 있으므로 묻는다(지금 글: %s)', async (now) => {
    post.mockRejectedValueOnce(LOST()).mockRejectedValueOnce(LOST())
    await save()
    await save()
    await answer('new')
    add('50', { title: '제목', text: '처음 글', fileIds: [] }) // 다른 탭에서 올렸다
    text = now
    await save()
    expect(saver.question.value.found.map((f) => f.id)).toEqual(['50'])
    expect(put).not.toHaveBeenCalled()
    expect(done).not.toHaveBeenCalled()
  })

  it('이번 것이 아니라고 한 글은 다시 묻지 않는다', async () => {
    add('7', { title: '제목', text: '처음 글', fileIds: [] })
    post.mockRejectedValueOnce(LOST()).mockRejectedValueOnce(LOST())
    await save()
    await save()
    await answer('new')
    await save()
    expect(saver.question.value.found).toEqual([])
  })

  describe('확인할 때는 없던 사진 있는 글이 늦게 저장됐을 때', () => {
    /** 첫 요청이 확인한 뒤에야 저장되고, 다시 보낸 요청은 사진이 이미 쓰여 400이 된다 */
    async function resendAfterLateSave() {
      photos = [{ fileId: null, file: new File(['x'], 'a.jpg') }]
      post.mockRejectedValueOnce(LOST())
      await save()
      const late = post.mock.calls[0][0]
      text = '고친 글'
      await save()
      post.mockImplementationOnce(async () => {
        add('50', late)
        throw new ApiError(400, 'INVALID_REQUEST', 'x')
      })
    }

    it('다시 확인해 그 글을 지금 내용으로 고친다', async () => {
      await resendAfterLateSave()
      await answer('new')
      expect(saver.error.value).toBeNull()
      expect(rows).toEqual([expect.objectContaining({ id: '50', text: '고친 글' })])
      expect(done.mock.calls[0][0].id).toBe('50')
    })

    it('다시 확인하지 못하면 저장됐는지 모른다고 알리고, 다음에 이어 간다', async () => {
      await resendAfterLateSave()
      list.mockRejectedValueOnce(LOST())
      await answer('new')
      expect(saver.error.value.code).toBe('OUTCOME_UNKNOWN')
      await save()
      expect(rows).toEqual([expect.objectContaining({ id: '50', text: '고친 글' })])
    })

    it('나가는 중이면 고치는 요청을 새로 보내지 않는다', async () => {
      await resendAfterLateSave()
      let reject
      post.mockReset().mockImplementationOnce(() => new Promise((_, r) => (reject = r)))
      await answer('new')
      add('50', { title: '제목', text: '처음 글', fileIds: ['f1'] })
      saver.confirmLeave(true)
      reject(new ApiError(400, 'INVALID_REQUEST', 'x'))
      await flushPromises()
      expect(put).not.toHaveBeenCalled()
    })
  })

  it('다시 보낸 것이 400인데 저장된 글도 없으면 그 이유를 그대로 보인다', async () => {
    photos = [{ fileId: null, file: new File(['x'], 'a.jpg') }]
    post.mockRejectedValueOnce(LOST()).mockRejectedValueOnce(new ApiError(400, 'INVALID_REQUEST', 'x'))
    await save()
    await save()
    await answer('new')
    expect(saver.error.value.code).toBe('INVALID_REQUEST')
  })

  it('다른 글로 옮기면 앞 등록의 기억을 지운다', async () => {
    post.mockRejectedValueOnce(LOST())
    await save()
    saver.stop()
    await save()
    expect(list).not.toHaveBeenCalled()
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('묻는 중에 로그아웃되면 창을 닫고 보내지 않는다', async () => {
    post.mockRejectedValueOnce(LOST())
    await save()
    await save()
    auth.user = null
    await flushPromises()
    expect(saver.question.value).toBeNull()
    expect(saver.saving.value).toBe(false)
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('찾지 못하면 다시 보낼지 묻는다', async () => {
    post.mockRejectedValueOnce(new ApiError(0, 'TIMEOUT', 'x'))
    await save()
    await save()
    expect(saver.question.value.found).toEqual([])
    expect(post).toHaveBeenCalledTimes(1)
    await answer('new')
    expect(rows).toHaveLength(1)
  })

  it('확인하지 못하면 보내지 않고, 다음에 다시 확인한다', async () => {
    saveThenLose('50')
    await save()
    list.mockRejectedValueOnce(LOST())
    await save()
    expect(saver.message.value).toContain('저장됐는지 확인하지 못했어요')
    expect(post).toHaveBeenCalledTimes(1)
    await save()
    expect(saver.question.value.found).toHaveLength(1)
  })

  it('찾은 뒤 지워진 글이면 알리고, 다시 누르면 새로 만든다', async () => {
    saveThenLose('50')
    await save()
    text = '고친 글'
    await save()
    put.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'x'))
    await answer('use')
    expect(saver.error.value.code).toBe('SAVED_POST_GONE')
    await save()
    expect(post).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['서버가 거절', () => new ApiError(400, 'INVALID_REQUEST', 'x')],
    ['쓸 수 없는 상태', () => new ApiError(503, 'TMAP_UNAVAILABLE', 'x')],
    ['토큰 재발급의 서버 오류', () => new ApiError(500, 'INTERNAL_ERROR', 'x', { config: { url: '/auth/refresh' } })],
    ['로그인 풀림', () => new ApiError(401, 'UNAUTHORIZED', 'x')],
  ])('%s: 확인 없이 바로 다시 보낸다', async (_name, error) => {
    post.mockRejectedValueOnce(error())
    await save()
    await save()
    expect(list).not.toHaveBeenCalled()
    expect(rows).toHaveLength(1)
  })

  it('서버 오류(500)여도 저장됐을 수 있으므로 먼저 확인한다', async () => {
    photos = [{ fileId: null, file: new File(['x'], 'a.jpg') }]
    post.mockImplementationOnce(async (body) => {
      add('50', body)
      throw new ApiError(500, 'INTERNAL_ERROR', 'x')
    })
    await save()
    expect(saver.error.value.code).toBe('OUTCOME_UNKNOWN')
    await save()
    expect(rows).toHaveLength(1)
    expect(done.mock.calls[0][0].id).toBe('50')
  })

  it('인터넷이 끊긴 채 보냈으면 닿지 않은 것이라 확인하지 않는다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValueOnce(false)
    post.mockRejectedValueOnce(LOST())
    await save()
    expect(saver.error.value.code).toBe('NETWORK_ERROR')
    await save()
    expect(list).not.toHaveBeenCalled()
  })

  it('제목이 같은 글이 많아도 상세는 최근 5개만 읽는다', async () => {
    for (let i = 0; i < 30; i++) add(String(i), { title: '제목', text: `글 ${i}`, fileIds: [] })
    saveThenLose('50')
    await save()
    await save()
    expect(list).toHaveBeenCalledTimes(1)
    expect(detail).toHaveBeenCalledTimes(5)
    expect(saver.question.value.found.map((f) => f.id)).toEqual(['50'])
  })

  it('확인하거나 묻는 중에 나가면 보내지 않고, 나가지 못하고 남으면 기억하고 있다', async () => {
    post.mockRejectedValueOnce(LOST())
    await save()
    await save()
    expect(saver.confirmLeave(true)).toBe(true)
    await flushPromises()
    expect(window.confirm).toHaveBeenLastCalledWith(expect.stringContaining('저장 요청을 이미 보냈어요'))
    expect(saver.question.value).toBeNull()
    expect(post).toHaveBeenCalledTimes(1)
    await save()
    expect(saver.question.value).not.toBeNull()
  })

  it('다른 글로 바뀌면 앞 글의 늦은 실패를 기억하지 않는다', async () => {
    let reject
    post.mockImplementationOnce(() => new Promise((_, r) => (reject = r)))
    await save()
    saver.stop()
    reject(LOST())
    await flushPromises()
    await save()
    expect(list).not.toHaveBeenCalled()
    expect(rows).toHaveLength(1)
  })
})

describe('오류 안내', () => {
  const files = () => [{ fileId: 'old', file: null }, { fileId: null, file: new File(['x'], 'b.jpg') }]

  it('올리지 못한 사진의 순서와 이름을 알리고, 다시 저장하면 사라진다', async () => {
    photos = files()
    vi.mocked(uploadFile).mockRejectedValueOnce(new ApiError(400, 'UNSUPPORTED_FILE_TYPE', 'x'))
    await save()
    expect(saver.message.value).toBe('2번째 사진(b.jpg)을 올릴 수 없어요. 빼거나 다른 사진으로 바꿔 주세요.')
    vi.mocked(uploadFile).mockRejectedValueOnce(LOST())
    await save()
    expect(saver.message.value).toMatch(/^2번째 사진\(b\.jpg\)을 올리지 못했어요\. 서버에 연결할 수 없어요/)
    post.mockRejectedValueOnce(new ApiError(400, 'INVALID_REQUEST', 'x'))
    await save()
    expect(saver.message.value).toBe('')
  })

  it('로그인이 풀려 실패하면 사진 안내를 쓰지 않는다', async () => {
    photos = files()
    vi.mocked(uploadFile).mockRejectedValueOnce(new ApiError(401, 'UNAUTHORIZED', 'x'))
    await save()
    expect(saver.message.value).toBe('')
  })

  it('다시 로그인하면 앞의 오류는 사라지고, 결과를 모르는 등록은 기억한다', async () => {
    post.mockRejectedValueOnce(LOST())
    await save()
    auth.user = null
    expect(saver.error.value).toBeNull()
    auth.user = { userId: '9' }
    await save()
    expect(saver.question.value).not.toBeNull()
  })
})
