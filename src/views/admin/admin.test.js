// 관리자 화면 전체 흐름. 실제 라우트를 쓰고 API만 목으로 바꾼다.
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'

vi.mock('@/api/admin', () => ({
  getAdminUsers: vi.fn(),
  withdrawUser: vi.fn(),
  revokeUserVerification: vi.fn(),
  getHiddenContents: vi.fn(),
  setContentHidden: vi.fn(),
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

const hiddenItem = (extra = {}) => ({
  contentType: 'post', id: '10', postId: null, title: '북촌 노트', content: null, authorId: '2', authorNickname: '서촌토박이',
  createdAt: '2026-12-10T09:00:00', ...extra,
})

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
const hiddenBox = () => wrapper.find('.hidden-items')
const dialog = () => wrapper.findAll('dialog').find((d) => d.element.open)

async function confirm() {
  await dialog().findAll('button').at(-1).trigger('click')
  await flushPromises()
}

beforeEach(() => {
  Object.values(api).forEach((fn) => vi.isMockFunction(fn) && fn.mockReset().mockResolvedValue(null))
  api.getAdminUsers.mockResolvedValue(pageOf(USERS))
  api.getTourSyncLogs.mockResolvedValue(pageOf([LOG]))
  api.getRecruitsForAdmin.mockResolvedValue(pageOf([]))
  api.getHiddenContents.mockResolvedValue(pageOf([]))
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

  it('전체 회원 수는 판별 응답을 그대로 쓰고, 작업이 끝나면 새로 읽는다', async () => {
    const totals = () => api.getAdminUsers.mock.calls.filter(([q]) => q.size === 1 && !q.verificationStatus)
    const w = await open('/admin/users')
    expect(totals()).toHaveLength(1)
    expect(w.findAll('.card')[0].text()).toContain('2명')
    api.getAdminUsers.mockResolvedValue(pageOf(USERS, { totalElements: 1 }))
    await button('서촌토박이님 강제 탈퇴').trigger('click')
    await confirm()
    expect(totals()).toHaveLength(2)
    expect(w.findAll('.card')[0].text()).toContain('1명')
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

  it('인증 상태를 바꾸면 쓰던 닉네임도 함께 적용한다', async () => {
    const w = await open('/admin/users')
    await w.find('input[type="search"]').setValue(' 서촌 ')
    await w.find('select').setValue('EXPIRED')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ nickname: '서촌', verificationStatus: 'EXPIRED' })
    expect(w.find('input[type="search"]').element.value).toBe('서촌')
  })

  it('뒤로 가면 닉네임이 같아도 칸을 되돌리고, 스스로 주소를 바로잡을 때는 쓰던 글자를 둔다', async () => {
    const w = await open('/admin/users?nickname=서촌')
    const input = w.find('input[type="search"]')
    await w.find('select').setValue('EXPIRED')
    await flushPromises()
    await input.setValue('안누름')
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ nickname: '서촌' })
    expect(input.element.value).toBe('서촌')

    let respond
    api.getAdminUsers.mockReturnValueOnce(new Promise((r) => (respond = r)))
    await router.push('/admin/users?nickname=서촌&page=9')
    await input.setValue('쓰는중')
    api.getAdminUsers.mockResolvedValue(pageOf(USERS, { totalPages: 2 }))
    respond(pageOf(USERS, { totalPages: 2 }))
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ nickname: '서촌', page: '2' })
    expect(input.element.value).toBe('쓰는중')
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
    expect(w.text()).toContain('응답을 받지 못해 처리됐는지 알 수 없어요')
    api.revokeUserVerification.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await button('서촌토박이님 인증 해제').trigger('click')
    await confirm()
    expect(w.text()).toContain('서버에 문제가 생겨 처리됐는지 알 수 없어요')
  })
})

describe('콘텐츠 관리', () => {
  it('추천 글을 숨기면 숨긴 목록에 보이고, 거기서 복구한다', async () => {
    await open('/admin/contents')
    expect(api.getHiddenContents).toHaveBeenCalledWith('post', { page: 1 })
    expect(hiddenBox().text()).toContain('숨긴 추천 글이 없어요')
    expect(getContents).toHaveBeenCalledWith({ source: 'LOCAL', keyword: '', page: 1 })
    api.setContentHidden.mockResolvedValueOnce({ hidden: true })
    await button('북촌 노트 숨김').trigger('click')
    expect(dialog().text()).toContain('아래 "숨긴 추천 글"에서 복구할 수 있어요')
    vi.mocked(getContents).mockResolvedValue(pageOf([]))
    api.getHiddenContents.mockResolvedValue(pageOf([hiddenItem()]))
    await confirm()
    expect(api.setContentHidden).toHaveBeenLastCalledWith('post', '10', true)
    for (const text of ['북촌 노트', '서촌토박이', '2026.12.10 작성']) expect(hiddenBox().text()).toContain(text)
    expect(button('북촌 노트 숨김')).toBeUndefined()

    api.setContentHidden.mockResolvedValueOnce({ hidden: false })
    await button('숨긴 추천 글 북촌 노트 복구').trigger('click')
    expect(dialog().text()).not.toContain('다시 숨겨질')
    vi.mocked(getContents).mockResolvedValue(pageOf(POSTS))
    api.getHiddenContents.mockResolvedValue(pageOf([]))
    await confirm()
    expect(api.setContentHidden).toHaveBeenCalledTimes(2)
    expect(api.setContentHidden).toHaveBeenLastCalledWith('post', '10', false)
    expect(hiddenBox().text()).toContain('숨긴 추천 글이 없어요')
    expect(button('북촌 노트 숨김')).toBeDefined()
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

  it('모집 글 제목은 상세로 가는 링크다. 숨긴 모집 글은 상세가 없으므로 링크를 달지 않는다', async () => {
    const recruit = { title: '골목 투어', nickname: '마실', regionName: '서울', meetingAt: '2026-12-30T10:00:00', status: 'OPEN', hidden: false }
    api.getRecruitsForAdmin.mockResolvedValue(
      pageOf([{ ...recruit, recruitId: '7' }, { ...recruit, recruitId: '8', title: '숨긴 투어', hidden: true }]),
    )
    api.getHiddenContents.mockResolvedValue(pageOf([hiddenItem({ contentType: 'recruit', id: '8', title: '숨긴 투어' })]))
    const w = await open('/admin/contents?tab=recruit')
    const links = w.find('#admin-contents-panel').findAll('.row__head a')
    expect(links.map((a) => [a.text(), a.attributes('href')])).toEqual([['골목 투어', '/guides/7']])
    expect(w.find('#admin-contents-panel').text()).toContain('숨긴 투어')
    expect(hiddenBox().find('a').exists()).toBe(false)
  })

  it('찾기를 누르지 않은 검색어는 뒤로 가면 지금 조건으로 되돌린다', async () => {
    getContents.mockResolvedValue(pageOf(POSTS, { totalPages: 3 }))
    const w = await open('/admin/contents?keyword=북촌')
    await router.push('/admin/contents?keyword=북촌&page=2')
    await flushPromises()
    await w.find('input[type="search"]').setValue('안누름')
    router.back()
    await flushPromises()
    expect(w.find('input[type="search"]').element.value).toBe('북촌')
  })

  it('찾기를 누르지 않은 검색어는 탭을 바꾸면 비운다', async () => {
    const w = await open('/admin/contents')
    await w.find('input[type="search"]').setValue('안누름')
    await w.findAll('[role="tab"]').find((t) => t.text() === '댓글').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'comment' })
    expect(w.find('input[type="search"]').element.value).toBe('')
  })

  it('번호가 음수인 샘플 글의 댓글도 연다', async () => {
    vi.mocked(getComments).mockResolvedValue([])
    await open('/admin/contents?tab=comment&postId=-1')
    expect(getComments).toHaveBeenCalledWith('-1')
    expect(router.currentRoute.value.query).toEqual({ tab: 'comment', postId: '-1' })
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

    api.setContentHidden.mockResolvedValue({ hidden: true })
    await button('마실님 대댓글 숨김').trigger('click')
    await confirm()
    expect(api.setContentHidden).toHaveBeenCalledWith('comment', '21', true)
    expect(getComments).toHaveBeenCalledTimes(2)
    expect(api.getHiddenContents.mock.calls).toEqual([['comment', { page: 1 }], ['comment', { page: 1 }]])

    button('다른 글 고르기').element.focus()
    await button('다른 글 고르기').trigger('click')
    await flushPromises()
    expect(document.activeElement.id).toBe('admin-contents-title')
  })
})

describe('요청 중에 화면을 떠난 경우', () => {
  it('돌아온 화면에서 중복 요청을 막고, 끝나면 그 화면의 목록을 모두 갱신한다', async () => {
    let respond
    api.setContentHidden.mockReturnValue(new Promise((r) => (respond = r)))
    api.getHiddenContents.mockResolvedValue(pageOf([hiddenItem({ id: '8', title: '먼저 숨긴 글' })]))
    const w = await open('/admin/contents')
    await button('북촌 노트 숨김').trigger('click')
    await confirm()
    await router.push('/admin/users')
    await router.push('/admin/contents')
    await flushPromises()
    expect(w.text()).toContain('처리하고 있어요')
    for (const name of ['북촌 노트 숨김', '숨긴 추천 글 먼저 숨긴 글 복구']) {
      expect(button(name).attributes('disabled')).toBeDefined()
    }

    vi.mocked(getContents).mockResolvedValue(pageOf([]))
    api.getHiddenContents.mockResolvedValue(pageOf([hiddenItem()]))
    respond({ hidden: true })
    await flushPromises()
    expect(hiddenBox().text()).toContain('북촌 노트')
    expect(w.text()).toContain('추천 글 "북촌 노트": 숨겼어요.')
    expect(w.text()).toContain('조건에 맞는 추천 글이 없어요')
    expect(button('숨긴 추천 글 북촌 노트 복구').attributes('disabled')).toBeUndefined()
    expect(api.setContentHidden).toHaveBeenCalledTimes(1)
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

describe('숨긴 목록', () => {
  const pageButton = (n) => hiddenBox().findAll('.pager__btn').find((b) => b.text().startsWith(`${n}쪽`))

  it('숨긴 댓글은 앞 40자와 작성자를 보이고, 지우면 다시 불러온다', async () => {
    const comment = hiddenItem({ contentType: 'comment', id: '20', postId: '10', title: null, content: '가'.repeat(50) })
    api.getHiddenContents.mockResolvedValue(pageOf([comment]))
    await open('/admin/contents?tab=comment')
    const title = `${'가'.repeat(40)}…`
    expect(api.getHiddenContents).toHaveBeenCalledWith('comment', { page: 1 })
    expect(hiddenBox().find('.row__head').text()).toBe(title)
    expect(hiddenBox().text()).toContain('서촌토박이')

    await button(`숨긴 댓글 ${title} 삭제`).trigger('click')
    expect(dialog().text()).toContain('달린 대댓글이 있으면 함께 지워지고')
    api.getHiddenContents.mockResolvedValue(pageOf([]))
    await confirm()
    expect(api.deleteContent).toHaveBeenCalledWith('comment', '20')
    expect(hiddenBox().text()).toContain('숨긴 댓글이 없어요')
  })

  it('쪽 이동은 공개 목록의 쿼리와 섞이지 않고, 마지막 쪽이 비면 앞 쪽으로 옮긴다', async () => {
    let restored = false
    api.getHiddenContents.mockImplementation(async (type, { page }) => {
      const totalPages = restored ? 1 : 2
      if (page === 2) return pageOf(restored ? [] : [hiddenItem({ id: '1', title: '둘째 쪽 글' })], { page, totalPages })
      return pageOf([hiddenItem({ id: '9', title: '첫 쪽 글' })], { totalPages })
    })
    await open('/admin/contents?keyword=북촌')
    const publicCalls = getContents.mock.calls.length
    await pageButton(2).trigger('click')
    await flushPromises()
    expect(hiddenBox().text()).toContain('둘째 쪽 글')
    expect(router.currentRoute.value.query).toEqual({ keyword: '북촌' })
    expect(getContents.mock.calls.length).toBe(publicCalls)
    expect(document.activeElement.id).toBe('admin-hidden-title')

    api.setContentHidden.mockImplementation(async () => {
      restored = true
      return { hidden: false }
    })
    await button('숨긴 추천 글 둘째 쪽 글 복구').trigger('click')
    await confirm()
    expect(api.getHiddenContents).toHaveBeenLastCalledWith('post', { page: 1 })
    expect(hiddenBox().text()).toContain('첫 쪽 글')
  })

  it('탭을 바꾸면 그 종류의 1쪽을 부르고, 늦게 온 이전 탭의 응답은 버린다', async () => {
    api.getHiddenContents.mockResolvedValue(pageOf([hiddenItem()], { totalPages: 3 }))
    await open('/admin/contents')
    let respondOld
    api.getHiddenContents.mockReturnValueOnce(new Promise((r) => (respondOld = r)))
    await pageButton(2).trigger('click')
    api.getHiddenContents.mockResolvedValue(pageOf([hiddenItem({ contentType: 'recruit', id: '7', title: '골목 투어' })]))
    await router.push('/admin/contents?tab=recruit')
    await flushPromises()
    expect(api.getHiddenContents).toHaveBeenLastCalledWith('recruit', { page: 1 })
    respondOld(pageOf([hiddenItem({ title: '늦은 글' })], { page: 2, totalPages: 3 }))
    await flushPromises()
    expect(hiddenBox().find('h3').text()).toBe('숨긴 모집 글')
    expect(hiddenBox().text()).toContain('골목 투어')
    expect(hiddenBox().text()).not.toContain('늦은 글')
  })

  it('다른 관리 화면으로 떠날 때는 다시 부르지 않는다', async () => {
    await open('/admin/contents?tab=recruit')
    await router.push('/admin/users')
    await flushPromises()
    expect(api.getHiddenContents).toHaveBeenCalledTimes(1)
  })

  it('불러오지 못해도 공개 목록은 보이고, 다시 시도할 수 있다', async () => {
    api.getHiddenContents.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const w = await open('/admin/contents')
    expect(hiddenBox().find('[role="alert"]').exists()).toBe(true)
    expect(w.find('#admin-contents-panel').text()).toContain('북촌 노트')
    api.getHiddenContents.mockResolvedValue(pageOf([hiddenItem({ title: '숨긴 글' })]))
    await button('다시 시도').trigger('click')
    await flushPromises()
    expect(hiddenBox().find('[role="alert"]').exists()).toBe(false)
    expect(hiddenBox().text()).toContain('숨긴 글')
  })

  it('권한이 없어졌으면(403) 관리자 화면을 가린다', async () => {
    api.getHiddenContents.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'x'))
    const w = await open('/admin/contents')
    expect(w.text()).toContain('관리자만 볼 수 있는 화면이에요')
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

  it('이력 새로고침은 진행 중을 보이고, 성공했을 때만 시각을 바꾼다', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T15:10:05+09:00') })
    try {
      const w = await open('/admin/tour-sync')
      const refreshed = () => w.find('.section__refreshed').text()
      expect(refreshed()).toBe('마지막 새로고침 15:10:05')

      let respond
      api.getTourSyncLogs.mockReturnValueOnce(new Promise((r) => (respond = r)))
      await button('이력 새로고침').trigger('click')
      expect(button('이력 새로고침').attributes('disabled')).toBeDefined()
      vi.setSystemTime(new Date('2026-12-22T15:12:40+09:00'))
      respond(pageOf([]))
      await flushPromises()
      expect(button('이력 새로고침').attributes('disabled')).toBeUndefined()
      expect(refreshed()).toBe('마지막 새로고침 15:12:40')

      vi.setSystemTime(new Date('2026-12-22T15:20:00+09:00'))
      api.getTourSyncLogs.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'))
      await button('이력 새로고침').trigger('click')
      await flushPromises()
      expect(w.find('[role="alert"]').exists()).toBe(true)
      expect(button('이력 새로고침').attributes('disabled')).toBeUndefined()
      expect(refreshed()).toBe('마지막 새로고침 15:12:40')
    } finally {
      vi.useRealTimers()
    }
  })

  it('마지막 새로고침은 기기 시간대와 상관없이 표처럼 한국 시각으로 보인다', async () => {
    const zone = process.env.TZ
    process.env.TZ = 'America/New_York'
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T15:10:05+09:00') })
    try {
      const w = await open('/admin/tour-sync')
      expect(w.find('.section__refreshed').text()).toBe('마지막 새로고침 15:10:05')
    } finally {
      vi.useRealTimers()
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    }
  })

  it('다른 쪽을 불러오다 돌아오면 보관된 이력의 시각을 그대로 보인다', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T00:05:07+09:00') })
    try {
      const w = await open('/admin/tour-sync')
      api.getTourSyncLogs.mockReturnValue(new Promise(() => {})) // 이후 요청은 응답이 없다
      await router.push('/admin/tour-sync?page=2')
      await flushPromises()
      vi.setSystemTime(new Date('2026-12-22T00:30:00+09:00'))
      await router.push('/admin/tour-sync')
      await flushPromises()
      expect(w.find('tbody tr').exists()).toBe(true)
      expect(w.find('.section__refreshed').text()).toBe('마지막 새로고침 00:05:07')
    } finally {
      vi.useRealTimers()
    }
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

  it('동기화하는 동안 다른 작업을 마치면 요약의 숫자를 다시 읽고, 동기화 상태는 끝난 뒤에 읽는다', async () => {
    let finish
    api.runTourSync.mockReturnValue(new Promise((r) => (finish = r)))
    const w = await open('/admin/tour-sync')
    await button('지금 동기화').trigger('click')
    await confirm()
    await router.push('/admin/users')
    await flushPromises()
    api.getAdminUsers.mockResolvedValue(pageOf(USERS, { totalElements: 1 }))
    const syncCalls = api.getTourSyncLogs.mock.calls.length
    await button('서촌토박이님 강제 탈퇴').trigger('click')
    await confirm()
    expect(w.findAll('.card')[0].text()).toContain('1명')
    expect(api.getTourSyncLogs).toHaveBeenCalledTimes(syncCalls)
    finish({})
    await flushPromises()
    expect(api.getTourSyncLogs).toHaveBeenCalledTimes(syncCalls + 1)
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
