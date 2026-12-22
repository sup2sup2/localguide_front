// 관리자 화면 전체 흐름. 실제 라우트를 쓰고 API만 목으로 바꾼다.
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'

vi.mock('@/api/admin', () => ({
  getAdminUsers: vi.fn(),
  withdrawUser: vi.fn(),
  revokeUserVerification: vi.fn(),
  toggleContentHidden: vi.fn(),
  deleteContent: vi.fn(),
  getTourSyncLogs: vi.fn(),
  runTourSync: vi.fn(),
  getRecruitsForAdmin: vi.fn(),
}))
vi.mock('@/api/contents', () => ({ getContents: vi.fn() }))
vi.mock('@/api/localPosts', () => ({ getLocalPost: vi.fn(), getComments: vi.fn() }))

const { ApiError } = await import('@/api/http')
const api = await import('@/api/admin')
const { getContents } = await import('@/api/contents')
const { getComments, getLocalPost } = await import('@/api/localPosts')
const { useAuthStore } = await import('@/stores/auth')
const { createAppRouter } = await import('@/router')
const { readHiddenRecords, saveHiddenRecord } = await import('@/components/admin/hiddenRecords')

const pageOf = (content, extra = {}) => ({
  content, page: 1, size: 12, totalElements: content.length, totalPages: content.length ? 1 : 0, ...extra,
})
const USERS = [
  { userId: '1', nickname: '운영자', provider: 'KAKAO', role: 'ADMIN', createdAt: '2026-12-01T09:00:00', verificationStatus: 'NONE', verification: null },
  {
    userId: '2', nickname: '서촌토박이', provider: 'GOOGLE', role: 'USER', createdAt: '2026-12-02T09:00:00', verificationStatus: 'EXPIRED',
    verification: { regionCode: '11110', regionName: '서울 종로구', verifiedAt: '2026-08-01T09:00:00', expiresAt: '2026-10-30T09:00:00', status: 'EXPIRED' },
  },
]
const POSTS = [{ source: 'LOCAL', id: '10', title: '북촌 노트', regionName: '서울 종로구', sortAt: '2026-12-10T09:00:00', commentCount: 2 }]
const LOG = {
  syncId: '3', syncType: 'MANUAL', targetDate: '20261222', status: 'FAILED', insertedCount: 1, updatedCount: 2, hiddenCount: 0,
  errorMessage: '중단: 연결 실패', startedAt: '2026-12-22T03:00:02', finishedAt: '2026-12-22T03:00:49',
}

let wrapper, router, auth

async function open(path, { loggedIn = true } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  auth = useAuthStore()
  auth.init = vi.fn(async () => {})
  if (loggedIn) auth.user = { userId: '1', nickname: '운영자', provider: 'KAKAO' }
  router = createAppRouter(createMemoryHistory())
  await router.push(path)
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

const button = (name) =>
  wrapper.findAll('button').find((b) => (b.attributes('aria-label') || b.text()) === name)
const dialog = () => wrapper.findAll('dialog').find((d) => d.element.open)

async function confirm() {
  await dialog().findAll('button').at(-1).trigger('click')
  await flushPromises()
}

beforeEach(() => {
  localStorage.clear()
  Object.values(api).forEach((fn) => vi.isMockFunction(fn) && fn.mockReset().mockResolvedValue(null))
  api.getAdminUsers.mockResolvedValue(pageOf(USERS))
  api.getTourSyncLogs.mockResolvedValue(pageOf([LOG]))
  api.getRecruitsForAdmin.mockResolvedValue(pageOf([]))
  vi.mocked(getContents).mockReset().mockResolvedValue(pageOf(POSTS))
  vi.mocked(getLocalPost).mockReset().mockResolvedValue({ postId: '10', title: '북촌 노트' })
  vi.mocked(getComments).mockReset().mockResolvedValue([])
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('들어가기', () => {
  it('비로그인은 로그인 화면으로 보낸다', async () => {
    await open('/admin', { loggedIn: false })
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/admin/users')
  })

  it('관리자가 아니면 안내만 보이고 관리자 데이터를 요청하지 않는다', async () => {
    api.getAdminUsers.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'x'))
    const w = await open('/admin/tour-sync')
    expect(w.text()).toContain('관리자만 볼 수 있는 화면이에요')
    expect(api.getAdminUsers).toHaveBeenCalledTimes(1) // 판별 요청뿐
    expect(api.getTourSyncLogs).not.toHaveBeenCalled()
    expect(getContents).not.toHaveBeenCalled()
  })

  it('확인에 실패하면 다시 시도할 수 있다', async () => {
    api.getAdminUsers.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
    const w = await open('/admin')
    expect(w.text()).not.toContain('관리자만 볼 수 있는')
    await button('다시 시도').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/admin/users')
    expect(w.text()).toContain('서촌토박이')
  })

  it('요약 카드 하나가 실패해도 나머지는 보인다', async () => {
    vi.mocked(getContents).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const w = await open('/admin/users')
    const cards = w.findAll('.card').map((c) => c.text())
    expect(cards[0]).toContain('2명')
    expect(cards[2]).toContain('다시 시도')
    expect(cards[3]).toContain('실패')
    expect(cards[3]).toContain('2026.12.22 03:00')
  })
})

describe('회원 관리', () => {
  it('인증 기록이 있을 때만 해제, 관리자가 아닐 때만 강제 탈퇴 버튼이 있다', async () => {
    await open('/admin/users')
    expect(button('운영자님 인증 해제')).toBeUndefined()
    expect(button('운영자님 강제 탈퇴')).toBeUndefined()
    expect(button('서촌토박이님 인증 해제')).toBeDefined()
    expect(button('서촌토박이님 강제 탈퇴')).toBeDefined()
  })

  it('조건을 쿼리에 두고, 잘못된 값은 바로잡는다', async () => {
    const w = await open('/admin/users?nickname=서촌&verificationStatus=WRONG&page=0')
    expect(router.currentRoute.value.query).toEqual({ nickname: '서촌' })
    expect(api.getAdminUsers).toHaveBeenLastCalledWith({ nickname: '서촌', verificationStatus: '', page: 1 })
    await w.find('select').setValue('EXPIRED')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ nickname: '서촌', verificationStatus: 'EXPIRED' })
  })

  it('늦게 온 이전 조건의 응답은 새 결과를 덮지 않는다', async () => {
    const w = await open('/admin/users')
    let resolveOld
    api.getAdminUsers.mockReturnValueOnce(new Promise((r) => (resolveOld = r)))
    await router.push('/admin/users?nickname=옛')
    api.getAdminUsers.mockResolvedValue(pageOf([{ ...USERS[1], nickname: '새결과' }]))
    await router.push('/admin/users?nickname=새')
    await flushPromises()
    resolveOld(pageOf([{ ...USERS[1], nickname: '옛결과' }]))
    await flushPromises()
    expect(w.text()).toContain('새결과')
    expect(w.text()).not.toContain('옛결과')
  })

  it('강제 탈퇴는 확인 뒤에만 보내고, 빈 마지막 쪽이면 앞 쪽으로 옮긴다', async () => {
    let withdrawn = false
    api.withdrawUser.mockImplementation(async () => {
      withdrawn = true
      return null
    })
    api.getAdminUsers.mockImplementation(async ({ page, size }) => {
      if (size === 1) return pageOf(USERS)
      if (page === 2) return withdrawn ? pageOf([], { totalPages: 1 }) : pageOf([USERS[1]], { totalPages: 2 })
      return pageOf([USERS[0]])
    })
    const w = await open('/admin/users?page=2')
    await button('서촌토박이님 강제 탈퇴').trigger('click')
    await flushPromises()
    expect(api.withdrawUser).not.toHaveBeenCalled()
    for (const text of ['서촌토박이', '되돌릴 수 없어요', '일반 탈퇴', '채팅방', '환불']) {
      expect(dialog().text()).toContain(text)
    }
    const summaryCalls = getContents.mock.calls.length
    await confirm()
    expect(api.withdrawUser).toHaveBeenCalledWith('2')
    expect(router.currentRoute.value.query).toEqual({})
    expect(w.text()).toContain('탈퇴시켰어요')
    expect(getContents.mock.calls.length).toBe(summaryCalls + 1)
    expect(dialog()).toBeUndefined()
  })

  it('인증 해제 실패를 구분해 알린다', async () => {
    const w = await open('/admin/users')
    api.revokeUserVerification.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'x'))
    await button('서촌토박이님 인증 해제').trigger('click')
    await confirm()
    expect(w.text()).toContain('이미 인증 기록이 없는 회원')
    api.revokeUserVerification.mockRejectedValueOnce(new ApiError(0, 'TIMEOUT', 'x'))
    await button('서촌토박이님 인증 해제').trigger('click')
    await confirm()
    expect(w.text()).toContain('처리됐는지 알 수 없어요')
  })
})

describe('콘텐츠 관리', () => {
  it('추천 글을 숨기면 기록에 보이고, 거기서 복구한다', async () => {
    const w = await open('/admin/contents')
    expect(getContents).toHaveBeenCalledWith({ source: 'LOCAL', keyword: '', page: 1 })
    api.toggleContentHidden.mockResolvedValueOnce({ hidden: true })
    await button('북촌 노트 숨김').trigger('click')
    await confirm()
    expect(api.toggleContentHidden).toHaveBeenCalledWith('post', '10')
    expect(w.find('.hidden-items').text()).toContain('북촌 노트')

    api.toggleContentHidden.mockResolvedValueOnce({ hidden: false })
    await button('추천 글 북촌 노트 복구').trigger('click')
    await confirm()
    expect(w.find('.hidden-items').text()).toContain('숨긴 항목이 없어요')
  })

  it('모집 글 삭제 확인 창에 환불과 채팅 안내를 적는다', async () => {
    api.getRecruitsForAdmin.mockResolvedValue(
      pageOf([{ recruitId: '7', title: '골목 투어', nickname: '마실', regionName: '서울', meetingAt: '2026-12-30T10:00:00', status: 'OPEN' }]),
    )
    await open('/admin/contents?tab=recruit')
    await button('골목 투어 삭제').trigger('click')
    expect(dialog().text()).toContain('전액 환불')
    expect(dialog().text()).toContain('채팅방에 취소 안내')
    await confirm()
    expect(api.deleteContent).toHaveBeenCalledWith('recruit', '7')
  })

  it('추천 글을 골라 댓글과 대댓글을 관리한다', async () => {
    const base = { nickname: '마실', hidden: false, createdAt: '2026-12-11T09:00:00', replies: [] }
    vi.mocked(getComments).mockResolvedValue([
      { ...base, commentId: '20', parentCommentId: null, content: '가'.repeat(50), replies: [{ ...base, commentId: '21', parentCommentId: '20', content: '답' }] },
    ])
    await open('/admin/contents?tab=comment')
    await button('북촌 노트 댓글 보기').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'comment', postId: '10' })
    expect(document.activeElement.tagName).toBe('H3')
    expect(document.activeElement.textContent).toContain('북촌 노트')

    await button('마실님 댓글 숨김').trigger('click')
    expect(dialog().text()).toContain('달린 대댓글도 다른 사람에게 보이지 않아요')
    await button('취소').trigger('click')
    await button('마실님 대댓글 삭제').trigger('click')
    expect(dialog().text()).not.toContain('대댓글도')
    await button('취소').trigger('click')

    await button('마실님 댓글 삭제').trigger('click')
    expect(dialog().text()).toContain('대댓글도 함께')
    await button('취소').trigger('click')

    api.toggleContentHidden.mockResolvedValue({ hidden: true })
    await button('마실님 대댓글 숨김').trigger('click')
    await confirm()
    expect(readHiddenRecords('1')[0]).toMatchObject({ type: 'comment', id: '21', title: '답', postId: '10', parentId: '20' })
    expect(getComments).toHaveBeenCalledTimes(2)

    button('다른 글 고르기').element.focus()
    await button('다른 글 고르기').trigger('click')
    await flushPromises()
    expect(document.activeElement.id).toBe('admin-contents-title')
  })
})

describe('요청 중에 화면을 떠난 경우', () => {
  it('돌아온 화면에서 중복 요청을 막고, 끝나면 그 화면의 기록과 목록을 갱신한다', async () => {
    let respond
    api.toggleContentHidden.mockReturnValue(new Promise((r) => (respond = r)))
    const w = await open('/admin/contents')
    await button('북촌 노트 숨김').trigger('click')
    await confirm()
    await router.push('/admin/users')
    await router.push('/admin/contents')
    await flushPromises()
    expect(w.find('.hidden-items').text()).toContain('숨김 여부 확인 필요')
    expect(w.text()).toContain('처리하고 있어요')
    for (const name of ['북촌 노트 숨김', '추천 글 북촌 노트 복구']) {
      expect(button(name).attributes('disabled')).toBeDefined()
    }

    vi.mocked(getContents).mockResolvedValue(pageOf([]))
    respond({ hidden: true })
    await flushPromises()
    expect(w.find('.hidden-items').text()).toContain('북촌 노트')
    expect(w.find('.hidden-items').text()).not.toContain('확인 필요')
    expect(w.text()).toContain('추천 글 "북촌 노트": 숨겼어요.')
    expect(w.text()).toContain('조건에 맞는 추천 글이 없어요')
    expect(button('추천 글 북촌 노트 복구').attributes('disabled')).toBeUndefined()
    expect(api.toggleContentHidden).toHaveBeenCalledTimes(1)
  })

  it('떠난 사이 끝난 회원 작업의 결과를 돌아왔을 때 알린다', async () => {
    let respond
    api.withdrawUser.mockReturnValue(new Promise((r) => (respond = r)))
    const w = await open('/admin/users')
    await button('서촌토박이님 강제 탈퇴').trigger('click')
    await confirm()
    await router.push('/admin/tour-sync')
    respond(null)
    await flushPromises()
    await router.push('/admin/users')
    await flushPromises()
    expect(w.text()).toContain('서촌토박이님을 탈퇴시켰어요')
    // 한 번 본 안내는 다시 들어오면 사라진다
    await router.push('/admin/tour-sync')
    await router.push('/admin/users')
    await flushPromises()
    expect(w.text()).not.toContain('탈퇴시켰어요')
  })
})

describe('숨긴 기록과 안내', () => {
  it('저장소를 못 쓰면 숨기기 전에 경고하고, 복구할 수 있다고 하지 않는다', async () => {
    await open('/admin/contents')
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    await button('북촌 노트 숨김').trigger('click')
    expect(dialog().text()).toContain('저장할 수 없어요')
    expect(dialog().text()).not.toContain('복구할 수 있어요')
    setItem.mockRestore()
  })

  it('기록만 지우기는 경고를 거치고 토글을 보내지 않는다', async () => {
    saveHiddenRecord('1', { type: 'post', id: '8', title: '확인할 글' }, { uncertain: true })
    await open('/admin/contents')
    await button('추천 글 확인할 글 기록만 지우기').trigger('click')
    expect(dialog().text()).toContain('복구할 길을 잃어요')
    await confirm()
    expect(readHiddenRecords('1')).toEqual([])
    expect(api.toggleContentHidden).not.toHaveBeenCalled()
  })
})

describe('TourAPI 동기화', () => {
  it('시작하면 항상 있는 상태 영역으로, 끝나면 제목으로 포커스를 옮긴다', async () => {
    let finish
    api.runTourSync.mockReturnValue(new Promise((r) => (finish = r)))
    const w = await open('/admin/tour-sync')
    const box = w.find('p[role="status"]').element
    expect(box.textContent.trim()).toBe('')
    button('지금 동기화').element.focus()
    await button('지금 동기화').trigger('click')
    await confirm()
    expect(document.activeElement).toBe(box)
    expect(box.textContent).toContain('동기화하고 있어요')
    finish({})
    await flushPromises()
    expect(w.find('p[role="status"]').element).toBe(box)
    expect(document.activeElement.id).toBe('admin-sync-title')
  })

  it('이력을 한국어로 보인다', async () => {
    const w = await open('/admin/tour-sync')
    const row = w.find('tbody tr').text()
    for (const text of ['수동', '2026.12.22', '1 / 2 /', '실패', '2026.12.22 03:00:02 ~ 03:00:49', '중단: 연결 실패']) {
      expect(row).toContain(text)
    }
  })

  it('실행 중에는 버튼을 막고, 다른 화면에 다녀와도 이어지며, 끝나면 건수를 알린다', async () => {
    let finish
    api.runTourSync.mockReturnValue(new Promise((r) => (finish = r)))
    const w = await open('/admin/tour-sync')
    await button('지금 동기화').trigger('click')
    await confirm()
    expect(button('동기화하는 중').attributes('disabled')).toBeDefined()
    await router.push('/admin/users')
    await router.push('/admin/tour-sync')
    await flushPromises()
    expect(button('동기화하는 중').attributes('disabled')).toBeDefined()

    const before = api.getTourSyncLogs.mock.calls.length
    finish({ insertedCount: 18, updatedCount: 64, hiddenCount: 5, skippedCount: 2 })
    await flushPromises()
    expect(w.text()).toContain('신규 18건, 수정 64건, 비노출 5건')
    expect(w.text()).toContain('2건은 저장하지 않았어요')
    expect(api.getTourSyncLogs.mock.calls.length).toBe(before + 2) // 이력과 요약
    expect(api.runTourSync).toHaveBeenCalledTimes(1)
  })

  it('타임아웃은 실패로 단정하지 않는다', async () => {
    api.runTourSync.mockRejectedValue(new ApiError(0, 'TIMEOUT', 'x'))
    const w = await open('/admin/tour-sync')
    await button('지금 동기화').trigger('click')
    await confirm()
    expect(w.text()).toContain('계속 실행 중일 수 있으니')
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })

  it('실행할 수 없으면 이유를 알린다', async () => {
    api.runTourSync.mockRejectedValue(new ApiError(409, 'TOUR_SYNC_UNAVAILABLE', 'x'))
    const w = await open('/admin/tour-sync')
    await button('지금 동기화').trigger('click')
    await confirm()
    expect(w.find('[role="alert"]').text()).toContain('지금은 동기화를 실행할 수 없어요')
  })
})
