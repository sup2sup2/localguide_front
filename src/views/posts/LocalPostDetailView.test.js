import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/http', async (importOriginal) => ({ ...(await importOriginal()), refreshAccessToken: vi.fn() }))
vi.mock('@/api/users', () => ({ getMe: vi.fn() }))
vi.mock('@/api/auth', () => ({ logout: vi.fn(async () => null), oauthLoginUrl: (p) => p }))
vi.mock('@/api/files', async (importOriginal) => ({ ...(await importOriginal()), downloadBlob: vi.fn() }))
vi.mock('@/api/localPosts', () => ({
  getLocalPost: vi.fn(),
  deleteLocalPost: vi.fn(),
  togglePostLike: vi.fn(),
  getComments: vi.fn(),
  createComment: vi.fn(),
  deleteComment: vi.fn(),
}))

const { ApiError, refreshAccessToken } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { downloadBlob } = await import('@/api/files')
const api = await import('@/api/localPosts')
const { setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { default: LocalPostDetailView } = await import('./LocalPostDetailView.vue')

const Blank = { template: '<div />' }
const MapStub = {
  name: 'MapView',
  props: ['markers', 'polyline', 'height', 'label'],
  template: '<div role="region" :aria-label="label"></div>',
}
let wrapper = null

const PLACE_POST = {
  postId: '7',
  postType: 'PLACE',
  nickname: '부암동주민',
  editable: false,
  hidden: false,
  regionCode: '11110',
  regionName: '서울특별시 종로구',
  contentTypeId: 39,
  title: '골목 끝 국숫집',
  content: '첫 줄\n둘째 줄',
  place: { sourceType: 'TMAP', externalPlaceId: '1', placeName: '손국수', address: '서울 종로구 부암동', lat: 37.59, lng: 126.96 },
  course: null,
  images: [
    { fileId: '31', url: '/api/v1/files/31/download' },
    { fileId: '32', url: '/api/v1/files/32/download' },
  ],
  likeCount: 3,
  liked: false,
  createdAt: '2026-12-20T09:00:00',
  updatedAt: '2026-12-20T09:00:00',
}

const COURSE_POST = {
  ...PLACE_POST,
  postType: 'COURSE',
  contentTypeId: 25,
  place: null,
  images: [],
  course: {
    courseId: '5',
    title: '부암동 아침 산책',
    editable: false,
    departure: { name: '주민센터', lat: 37.592, lng: 126.963 },
    arrival: { name: '빵집', lat: 37.596, lng: 126.958 },
    departureTime: null,
    travelMode: 'WALK',
    totalDistanceM: 1600,
    totalDurationSec: 2100,
    routePolyline: [
      [126.963, 37.592],
      [126.958, 37.596],
    ],
    stops: [{ stopOrder: 1, sourceType: 'TMAP', externalPlaceId: 'a', placeName: '백석동천 터', address: null, lat: 37.594, lng: 126.961, legDistanceM: 700, legDurationSec: 600 }],
  },
}

const comment = (over) => ({
  commentId: '1',
  parentCommentId: null,
  nickname: '산책가',
  content: '여기 좋아요',
  deletable: false,
  hidden: false,
  createdAt: '2026-12-20T10:00:00',
  replies: [],
  ...over,
})

beforeAll(() => {
  const proto = window.HTMLDialogElement.prototype
  proto.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  proto.close = function close() {
    this.removeAttribute('open')
    setTimeout(() => this.dispatchEvent(new Event('close')))
  }
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
})

async function mountView({ loggedIn = true } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (loggedIn) {
    setAccessToken('tok')
    vi.mocked(refreshAccessToken).mockResolvedValue({ userId: '9', accessToken: 'tok' })
    vi.mocked(getMe).mockResolvedValue({ userId: '9', nickname: '나', provider: 'KAKAO' })
  } else {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['/login', '/me', '/', '/posts/:postId/edit', '/courses', '/courses/:courseId']
      .map((path) => ({ path, component: Blank }))
      .concat({ path: '/posts/:postId', component: LocalPostDetailView, props: true }),
  })
  await router.push('/posts/7')
  wrapper = mount({ template: '<RouterView />' }, {
    global: { plugins: [pinia, router], stubs: { MapView: MapStub } },
    attachTo: document.body,
  })
  await flushPromises()
  return { w: wrapper, router }
}

const button = (w, text) => w.findAll('button').find((b) => b.text() === text)

beforeEach(() => {
  for (const fn of Object.values(api)) vi.mocked(fn).mockReset()
  vi.mocked(api.getLocalPost).mockImplementation(async () => structuredClone(PLACE_POST))
  vi.mocked(api.getComments).mockResolvedValue([])
  vi.mocked(downloadBlob).mockReset().mockResolvedValue(new Blob(['x']))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  setAccessToken(null)
})

describe('추천 글 상세', () => {
  it('장소 추천: 글, 장소, 지도를 보이고 남의 글에는 수정·삭제가 없다', async () => {
    const { w } = await mountView({ loggedIn: false })
    expect(w.find('h1').text()).toBe('골목 끝 국숫집')
    expect(w.text()).toContain('음식점, 서울특별시 종로구')
    expect(w.text()).toContain('부암동주민님이 2026.12.20에 씀')
    expect(w.find('aside h2').text()).toBe('손국수')
    expect(w.findComponent(MapStub).props('markers')).toEqual([{ lat: 37.59, lng: 126.96, title: '손국수' }])
    expect(button(w, '삭제')).toBeUndefined()
    expect(document.title).toBe('골목 끝 국숫집 | Masil')
    // 로그인 확인이 끝난 뒤 한 번만 읽는다
    expect(api.getLocalPost).toHaveBeenCalledTimes(1)
  })

  it('코스 추천: 코스 요약과 경로를 보이고 코스 상세로 갈 수 있다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValue(structuredClone(COURSE_POST))
    const { w } = await mountView()
    expect(w.find('aside h2').text()).toBe('부암동 아침 산책')
    expect(w.find('aside').text()).toContain('1.6km, 도보 약 35분')
    expect(w.find('aside').text()).toContain('백석동천 터')
    expect(w.findComponent(MapStub).props('polyline')).toEqual([[37.592, 126.963], [37.596, 126.958]])
    expect(w.find('a[href="/courses/5"]').exists()).toBe(true)
    expect(w.find('.gallery').exists()).toBe(false)
  })

  it('사진은 넘길 때 받고, 다시 돌아와도 새로 받지 않는다', async () => {
    const { w } = await mountView()
    expect(vi.mocked(downloadBlob).mock.calls.map((c) => c[0])).toEqual(['31'])
    expect(w.find('.gallery img').attributes('alt')).toBe('골목 끝 국숫집 사진 1')
    await button(w, '다음 사진').trigger('click')
    await flushPromises()
    expect(w.find('.gallery__count').text()).toContain('2장 중 2번째 사진')
    await button(w, '다음 사진').trigger('click')
    await flushPromises()
    expect(w.find('.gallery__count').text()).toContain('2장 중 1번째 사진')
    expect(vi.mocked(downloadBlob).mock.calls.map((c) => c[0])).toEqual(['31', '32'])
  })

  it('볼 권한이 없는 사진은 다시 받기 버튼 없이 안내만 보인다', async () => {
    vi.mocked(downloadBlob).mockRejectedValue(new ApiError(404, 'FILE_NOT_FOUND', 'x'))
    const { w } = await mountView({ loggedIn: false })
    expect(w.find('.gallery').text()).toContain('볼 수 없는 사진이에요.')
    expect(button(w, '다시 불러오기')).toBeUndefined()
  })

  it.each([
    [404, 'NOT_FOUND'],
    [400, 'INVALID_REQUEST'],
  ])('%i %s이면 찾는 노트가 없다고 안내한다', async (status, code) => {
    vi.mocked(api.getLocalPost).mockRejectedValue(new ApiError(status, code, 'x'))
    const { w } = await mountView()
    expect(w.find('h1').text()).toBe('찾는 노트가 없어요')
    expect(w.find('a[href="/courses"]').exists()).toBe(true)
  })

  it('쓴 사람은 숨김 안내를 보고, 확인한 뒤 지울 수 있다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValue({ ...structuredClone(PLACE_POST), editable: true, hidden: true })
    vi.mocked(api.deleteLocalPost).mockResolvedValue(null)
    const { w, router } = await mountView()
    expect(w.text()).toContain('숨김 처리된 글이에요')
    expect(w.find('a[href="/posts/7/edit"]').exists()).toBe(true)
    await button(w, '삭제').trigger('click')
    expect(api.deleteLocalPost).not.toHaveBeenCalled()
    await w.findAll('dialog').at(-1).findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(api.deleteLocalPost).toHaveBeenCalledWith('7')
    expect(router.currentRoute.value.path).toBe('/me')
  })

  it('로그아웃하면 다시 읽어 수정 버튼을 없앤다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValueOnce({ ...structuredClone(PLACE_POST), editable: true })
    const { w } = await mountView()
    expect(button(w, '삭제')).toBeDefined()
    await useAuthStore().logout()
    await flushPromises()
    expect(api.getLocalPost).toHaveBeenCalledTimes(2)
    expect(button(w, '삭제')).toBeUndefined()
  })
})

it('처음부터 읽지 못하면 다시 시도와 함께 목록으로 가는 버튼을 보인다', async () => {
  vi.mocked(api.getLocalPost).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
  const { w, router } = await mountView()
  expect(button(w, '다시 시도')).toBeDefined()
  await button(w, '목록으로').trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.fullPath).toBe('/courses')
})

describe('좋아요', () => {
  it('응답 값으로 상태와 수를 바꾸고, 응답 전에는 다시 보내지 않는다', async () => {
    let answer
    vi.mocked(api.togglePostLike).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { w } = await mountView()
    const like = w.find('.like__button')
    expect(like.attributes('aria-pressed')).toBe('false')
    await like.trigger('click')
    await like.trigger('click')
    expect(api.togglePostLike).toHaveBeenCalledTimes(1)
    answer({ liked: true, likeCount: 4 })
    await flushPromises()
    expect(like.attributes('aria-pressed')).toBe('true')
    expect(like.text()).toBe('좋아요 4')
  })

  it('실패하면 상태를 그대로 두고 알린다', async () => {
    vi.mocked(api.togglePostLike).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w } = await mountView()
    await w.find('.like__button').trigger('click')
    await flushPromises()
    expect(w.find('.like__button').attributes('aria-pressed')).toBe('false')
    expect(w.find('.like [role="alert"]').text()).toContain('서버에 문제가 생겼어요')
  })

  it('로그인하지 않았으면 이 글로 돌아오는 로그인 링크다', async () => {
    const { w } = await mountView({ loggedIn: false })
    expect(w.find('.like__button').element.tagName).toBe('A')
    expect(w.find('.like__button').attributes('href')).toBe('/login?redirect=/posts/7')
  })
})

describe('댓글', () => {
  const LIST = [
    comment({ commentId: '1', deletable: true, replies: [comment({ commentId: '2', parentCommentId: '1', nickname: '이웃', content: '동감이에요' })] }),
    comment({ commentId: '3', nickname: '나그네', content: '언제 여나요?' }),
  ]

  it('답글까지 세고, 답글에는 답글 버튼이 없다', async () => {
    vi.mocked(api.getComments).mockResolvedValue(LIST)
    const { w } = await mountView()
    expect(w.find('#comments-title').text()).toBe('댓글 3')
    expect(w.findAll('.comments__replies .comment')).toHaveLength(1)
    expect(w.find('.comments__replies').findAll('button')).toHaveLength(0)
    expect(w.findAll('button').filter((b) => b.text() === '답글')).toHaveLength(2)
  })

  it('로그인하지 않았으면 읽기만 하고 로그인 링크를 보인다', async () => {
    vi.mocked(api.getComments).mockResolvedValue(LIST.map((c) => ({ ...c, deletable: false })))
    const { w } = await mountView({ loggedIn: false })
    expect(w.find('.comments textarea').exists()).toBe(false)
    expect(w.find('.comments').findAll('button').map((b) => b.text())).not.toContain('답글')
    expect(w.find('.comments__login a').attributes('href')).toBe('/login?redirect=/posts/7')
  })

  it('댓글을 남기면 목록을 다시 읽고 입력을 비운다', async () => {
    vi.mocked(api.createComment).mockResolvedValue({ commentId: '1' })
    const { w } = await mountView()
    vi.mocked(api.getComments).mockResolvedValue([comment()])
    const field = w.find('.comments__form textarea')
    await field.setValue('  여기 좋아요  ')
    await w.find('.comments__form').trigger('submit')
    await flushPromises()
    expect(api.createComment).toHaveBeenCalledWith('7', { content: '여기 좋아요' })
    expect(w.find('#comments-title').text()).toBe('댓글 1')
    expect(field.element.value).toBe('')
  })

  it('한글을 조합하는 중에도 보이는 글자 수를 센다', async () => {
    const { w } = await mountView()
    const input = w.find('.comments__form textarea')
    await input.trigger('compositionstart')
    input.element.value = '산책'
    await input.trigger('input')
    expect(w.find('.comments__form').text()).toContain('2/1,000자')
  })

  it('빈 댓글과 1,000자를 넘는 댓글은 보내지 않는다', async () => {
    const { w } = await mountView()
    const form = w.find('.comments__form')
    await form.trigger('submit')
    expect(form.find('[role="alert"]').text()).toBe('내용을 입력해 주세요.')
    await form.find('textarea').setValue('가'.repeat(1001))
    await form.trigger('submit')
    expect(form.find('[role="alert"]').text()).toBe('1,000자까지 쓸 수 있어요.')
    expect(api.createComment).not.toHaveBeenCalled()
    await form.find('textarea').setValue('가'.repeat(1000)) // 고치면 다시 누르지 않아도 사라진다
    expect(form.find('[role="alert"]').exists()).toBe(false)
    expect(form.find('textarea').attributes('aria-invalid')).toBeUndefined()
  })

  it('보내지 못하면 쓴 글을 남겨 둔다', async () => {
    vi.mocked(api.createComment).mockRejectedValue(new ApiError(400, 'INVALID_REQUEST', 'x'))
    const { w } = await mountView()
    await w.find('.comments__form textarea').setValue('여기 좋아요')
    await w.find('.comments__form').trigger('submit')
    await flushPromises()
    expect(w.find('.comments__form [role="alert"]').text()).toContain('입력값을 확인해 주세요')
    expect(w.find('.comments__form textarea').element.value).toBe('여기 좋아요')
  })

  it('답글은 부모 댓글 ID와 함께 보내고, 끝나면 답글 버튼으로 포커스가 돌아온다', async () => {
    vi.mocked(api.getComments).mockResolvedValue(LIST)
    vi.mocked(api.createComment).mockResolvedValue({ commentId: '4' })
    const { w } = await mountView()
    await w.findAll('button').filter((b) => b.text() === '답글')[1].trigger('click')
    const form = w.find('.comments__reply-form')
    expect(document.activeElement).toBe(form.find('textarea').element)
    await form.find('textarea').setValue('열 시에 열어요')
    await form.trigger('submit')
    await flushPromises()
    expect(api.createComment).toHaveBeenCalledWith('7', { content: '열 시에 열어요', parentCommentId: '3' })
    expect(w.find('.comments__reply-form').exists()).toBe(false)
    expect(document.activeElement.getAttribute('aria-label')).toBe('나그네님 댓글에 답글 쓰기')
  })

  it('답글이 달린 댓글을 지울 때는 함께 지워진다고 알린다', async () => {
    vi.mocked(api.getComments).mockResolvedValue(LIST)
    vi.mocked(api.deleteComment).mockResolvedValue(null)
    const { w } = await mountView()
    await w.find('button[aria-label="산책가님 댓글 지우기"]').trigger('click')
    const dialog = w.find('.comments dialog')
    expect(dialog.text()).toContain('답글 1개도 함께 지워지고')
    vi.mocked(api.getComments).mockResolvedValue([LIST[1]])
    await dialog.findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(api.deleteComment).toHaveBeenCalledWith('1')
    expect(w.find('#comments-title').text()).toBe('댓글 1')
    expect(document.activeElement.id).toBe('comments-title')
  })

  it('댓글을 못 불러와도 글은 보이고 다시 시도할 수 있다', async () => {
    vi.mocked(api.getComments).mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w } = await mountView()
    expect(w.find('h1').text()).toBe('골목 끝 국숫집')
    vi.mocked(api.getComments).mockResolvedValue([comment()])
    await button(w, '다시 시도').trigger('click')
    await flushPromises()
    expect(w.find('#comments-title').text()).toBe('댓글 1')
  })
})

describe('응답이 끊긴 댓글', () => {
  const lost = () => new ApiError(0, 'NETWORK_ERROR', 'x')
  const mine = (commentId, content, over) => comment({ commentId, content, deletable: true, ...over })
  async function send(w, content, form = '.comments__form') {
    await w.find(`${form} textarea`).setValue(content)
    await w.find(form).trigger('submit')
    await flushPromises()
  }
  const alertText = (w) => w.find('.comments__form [role="alert"]').text()
  const dialog = (w) => w.findAll('.comments dialog').find((d) => d.text().includes('다시 보낼까요?'))

  it.each([
    ['응답 끊김', lost],
    ['서버 오류(500)', () => new ApiError(500, 'INTERNAL_ERROR', 'x')],
  ])('%s: 저장됐으면 다시 보내지 않고 입력을 비운다', async (_name, failure) => {
    vi.mocked(api.getComments).mockResolvedValue([mine('1', '좋아요')]) // 전에 남긴 똑같은 댓글
    vi.mocked(api.createComment).mockRejectedValueOnce(failure())
    const { w } = await mountView()
    await send(w, '좋아요')
    expect(alertText(w)).toContain('저장됐는지 알 수 없어요')
    vi.mocked(api.getComments).mockResolvedValue([mine('1', '좋아요'), mine('5', '좋아요')])
    await send(w, '좋아요')
    expect(api.createComment).toHaveBeenCalledTimes(1)
    expect(w.find('.comments__form textarea').element.value).toBe('')
    expect(w.find('#comments-title').text()).toBe('댓글 2')
  })

  it('없으면 묻고, 전부터 있던 같은 댓글이나 남의 댓글은 저장된 것으로 보지 않는다', async () => {
    const before = [mine('1', '좋아요')]
    vi.mocked(api.getComments).mockResolvedValue(before)
    vi.mocked(api.createComment).mockRejectedValueOnce(lost()).mockResolvedValue({ commentId: '9' })
    const { w } = await mountView()
    await send(w, '좋아요')
    vi.mocked(api.getComments).mockResolvedValue([...before, comment({ commentId: '6', content: '좋아요' })])
    await send(w, '좋아요')
    expect(dialog(w).attributes('open')).toBeDefined()
    await dialog(w).findAll('button')[0].trigger('click')
    await flushPromises()
    expect(alertText(w)).toContain('저장됐는지 알 수 없어요')
    expect(api.createComment).toHaveBeenCalledTimes(1)
    await send(w, '좋아요')
    await dialog(w).findAll('button')[1].trigger('click')
    await flushPromises()
    expect(api.createComment).toHaveBeenCalledTimes(2)
    expect(w.find('.comments__form textarea').element.value).toBe('')
  })

  it('저장된 뒤 글을 고쳤으면 알리고, 다시 눌러야 새 댓글로 보낸다', async () => {
    vi.mocked(api.createComment).mockRejectedValueOnce(lost()).mockResolvedValue({ commentId: '9' })
    const { w } = await mountView()
    await send(w, '좋아요')
    vi.mocked(api.getComments).mockResolvedValue([mine('5', '좋아요')])
    await send(w, '아주 좋아요')
    expect(alertText(w)).toContain('앞에서 보낸 글은 저장됐어요')
    expect(api.createComment).toHaveBeenCalledTimes(1)
    await send(w, '아주 좋아요')
    expect(api.createComment).toHaveBeenLastCalledWith('7', { content: '아주 좋아요' })
  })

  it('확인하지 못하면 보내지 않는다', async () => {
    vi.mocked(api.createComment).mockRejectedValueOnce(lost())
    const { w } = await mountView()
    await send(w, '좋아요')
    vi.mocked(api.getComments).mockRejectedValueOnce(lost())
    await send(w, '좋아요')
    expect(alertText(w)).toContain('확인하지 못했어요')
    expect(api.createComment).toHaveBeenCalledTimes(1)
  })

  it('인터넷이 끊긴 채 보냈으면 닿지 않은 것이라 확인 없이 다시 보낸다', async () => {
    vi.mocked(api.createComment).mockRejectedValueOnce(lost()).mockResolvedValue({ commentId: '9' })
    const { w } = await mountView()
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await send(w, '좋아요')
    online.mockRestore()
    expect(alertText(w)).toContain('서버에 연결할 수 없어요')
    const reads = vi.mocked(api.getComments).mock.calls.length
    await send(w, '좋아요')
    expect(vi.mocked(api.createComment).mock.invocationCallOrder[1]).toBeLessThan(
      vi.mocked(api.getComments).mock.invocationCallOrder[reads],
    )
    expect(dialog(w).attributes('open')).toBeUndefined()
  })

  it('확인하는 중에 회원이 바뀌면 묻거나 보내지 않고 글을 남긴다', async () => {
    vi.mocked(api.createComment).mockRejectedValueOnce(lost())
    const { w } = await mountView()
    await send(w, '좋아요')
    let respond
    vi.mocked(api.getComments).mockReturnValueOnce(new Promise((r) => (respond = r)))
    await send(w, '좋아요')
    useAuthStore().user = { userId: '10', nickname: '다른 회원', provider: 'KAKAO' }
    await flushPromises()
    respond([])
    await flushPromises()
    expect(dialog(w).attributes('open')).toBeUndefined()
    expect(api.createComment).toHaveBeenCalledTimes(1)
    expect(w.find('.comments__form textarea').element.value).toBe('좋아요')
  })

  it('묻는 중에 로그아웃되면 창을 닫고 보내지 않는다', async () => {
    vi.mocked(api.createComment).mockRejectedValueOnce(lost())
    const { w } = await mountView()
    await send(w, '좋아요')
    await send(w, '좋아요')
    expect(dialog(w).attributes('open')).toBeDefined()
    useAuthStore().user = null
    await flushPromises()
    expect(dialog(w).attributes('open')).toBeUndefined()
    expect(api.createComment).toHaveBeenCalledTimes(1)
    expect(w.find('.comments__form textarea').element.value).toBe('좋아요')
  })

  it('답글은 같은 댓글에 달린 답글에서만 찾는다', async () => {
    vi.mocked(api.getComments).mockResolvedValue([mine('1', '원댓글')])
    vi.mocked(api.createComment).mockRejectedValueOnce(lost())
    const { w } = await mountView()
    await button(w, '답글').trigger('click')
    await send(w, '동감', '.comments__reply-form')
    vi.mocked(api.getComments).mockResolvedValue([mine('1', '원댓글', { replies: [mine('2', '동감', { parentCommentId: '1' })] })])
    await send(w, '동감', '.comments__reply-form')
    expect(api.createComment).toHaveBeenCalledTimes(1)
    expect(w.find('.comments__reply-form').exists()).toBe(false)
  })
})

describe('이미 지워진 글과 댓글', () => {
  it('글 삭제의 403은 지우지 못한 것으로 알린다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValue({ ...PLACE_POST, editable: true })
    vi.mocked(api.deleteLocalPost).mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'x'))
    const { w, router } = await mountView()
    await button(w, '삭제').trigger('click')
    await w.findAll('dialog').at(-1).findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/posts/7')
    expect(w.find('.post__delete-error').text()).toContain('권한이 없어요')
  })

  it('댓글 삭제의 403은 지우지 못한 것으로 알린다', async () => {
    vi.mocked(api.getComments).mockResolvedValue([comment({ deletable: true })])
    vi.mocked(api.deleteComment).mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'x'))
    const { w } = await mountView()
    await w.find('button[aria-label="산책가님 댓글 지우기"]').trigger('click')
    await w.find('.comments dialog').findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(w.find('.comments [role="alert"]').text()).toContain('권한이 없어요')
    expect(w.find('.comments').text()).not.toContain('지웠어요.')
  })

  it('글 삭제가 404면 지운 것으로 보고 마이페이지로 간다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValue({ ...PLACE_POST, editable: true })
    vi.mocked(api.deleteLocalPost).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'))
    const { w, router } = await mountView()
    await button(w, '삭제').trigger('click')
    await w.findAll('dialog').at(-1).findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/me')
  })

  it('지우기가 404면 지운 것으로 처리한다', async () => {
    vi.mocked(api.getComments).mockResolvedValue([comment({ deletable: true })])
    vi.mocked(api.deleteComment).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'))
    const { w } = await mountView()
    await w.find('button[aria-label="산책가님 댓글 지우기"]').trigger('click')
    vi.mocked(api.getComments).mockResolvedValue([])
    await w.find('.comments dialog').findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(w.find('.comments dialog').attributes('open')).toBeUndefined()
    expect(w.find('.comments [role="alert"]').exists()).toBe(false)
    expect(w.find('.comments').text()).toContain('지웠어요.')
  })

  it.each([['쓰던 답글', true], ['', false]])('답글을 달던 댓글이 없어지면 쓰던 글("%s")을 따로 보인다', async (text, shown) => {
    vi.mocked(api.getComments).mockResolvedValue([comment({ deletable: true })])
    vi.mocked(api.deleteComment).mockResolvedValue(null)
    const { w } = await mountView()
    await button(w, '답글').trigger('click')
    await w.find('.comments__reply-form textarea').setValue(text)
    await w.find('button[aria-label="산책가님 댓글 지우기"]').trigger('click')
    vi.mocked(api.getComments).mockResolvedValue([])
    await w.find('.comments dialog').findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(w.find('.comments__orphan').exists()).toBe(shown)
    if (!shown) return
    expect(w.find('.comments__orphan textarea').element.value).toBe('쓰던 답글')
    await button(w, '닫기').trigger('click')
    await flushPromises()
    expect(w.find('.comments__orphan').exists()).toBe(false)
  })
})

describe('쓰던 댓글이 있을 때 로그아웃', () => {
  const LIST = [comment({ commentId: '1', deletable: true }), comment({ commentId: '3', nickname: '나그네', content: '언제 여나요?' })]
  let confirm
  beforeEach(() => {
    vi.mocked(api.getComments).mockResolvedValue(LIST)
    confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  })
  afterEach(() => confirm.mockRestore())

  async function signOut() {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
    await useAuthStore().logout()
    await flushPromises()
  }
  const relogin = () => vi.mocked(refreshAccessToken).mockImplementation(async () => {
      setAccessToken('tok2')
      return { userId: '9', accessToken: 'tok2' }
    })

  it('댓글과 답글이 남고 보낼 수 없으며, 같은 계정으로 다시 로그인하면 이어서 보낸다', async () => {
    const { w } = await mountView()
    await w.findAll('button').filter((b) => b.text() === '답글')[1].trigger('click')
    await w.find('.comments__reply-form textarea').setValue('쓰던 답글')
    await w.find('.comments__form textarea').setValue('쓰던 댓글')
    await signOut()
    expect(api.getComments).toHaveBeenCalledTimes(2)
    expect(w.find('.comments__reply-form textarea').element.value).toBe('쓰던 답글')
    expect(w.find('.comments__form textarea').element.value).toBe('쓰던 댓글')
    expect(w.find('[aria-label$="댓글 지우기"]').exists()).toBe(false) // 앞 회원의 버튼
    for (const form of w.findAll('.comment-form')) {
      expect(form.find('[role="alert"]').text()).toContain('로그아웃')
      expect(form.find('a[href="/login?redirect=/posts/7"]').exists()).toBe(true)
      expect(form.find('button[type="submit"]').attributes('disabled')).toBeDefined()
      await form.trigger('submit')
    }
    expect(api.createComment).not.toHaveBeenCalled()

    await w.find('.comments__form .signed-out button').trigger('click')
    await flushPromises()
    expect(w.find('.comments__form [role="alert"]').text()).toContain('아직 로그인')
    relogin()
    await w.find('.comments__form .signed-out button').trigger('click')
    await flushPromises()
    vi.mocked(api.createComment).mockResolvedValue({ commentId: '5' })
    expect(w.find('.comments__form [role="alert"]').exists()).toBe(false)
    await w.find('.comments__form').trigger('submit')
    await flushPromises()
    expect(api.createComment).toHaveBeenCalledWith('7', { content: '쓰던 댓글' })
    expect(w.find('.comments__reply-form textarea').element.value).toBe('쓰던 답글')
  })

  it('보내다가 계정이 바뀐 것을 알면 글과 그 이유가 남는다', async () => {
    const { w } = await mountView()
    vi.mocked(api.createComment).mockImplementation(async () => {
      setAccessToken(null)
      throw new ApiError(401, 'ACCOUNT_CHANGED', 'x')
    })
    await w.find('.comments__form textarea').setValue('쓰던 댓글')
    await w.find('.comments__form').trigger('submit')
    await flushPromises()
    expect(w.find('.comments__form textarea').element.value).toBe('쓰던 댓글')
    expect(w.find('.comments__form [role="alert"]').text()).toContain('다른 계정')
  })

  it.each([
    ['댓글', '.comments__form', null],
    ['답글', '.comments__reply-form', '답글'],
  ])('%s을 보내다 로그인이 풀렸어도 다시 로그인하면 그 오류가 사라지고 이어서 보낸다', async (_name, form, open) => {
    const { w } = await mountView()
    if (open) await w.findAll('button').filter((b) => b.text() === open)[1].trigger('click')
    await w.find(`${form} textarea`).setValue('쓰던 글')
    vi.mocked(api.createComment).mockImplementationOnce(async () => {
      setAccessToken(null)
      throw new ApiError(401, 'UNAUTHORIZED', 'x')
    })
    await w.find(form).trigger('submit')
    await flushPromises()
    relogin()
    await w.find(`${form} .signed-out button`).trigger('click')
    await flushPromises()
    expect(w.find(`${form} [role="alert"]`).exists()).toBe(false)
    expect(w.find(`${form} textarea`).element.value).toBe('쓰던 글')
    vi.mocked(api.createComment).mockResolvedValue({ commentId: '5' })
    await w.find(form).trigger('submit')
    await flushPromises()
    expect(api.createComment).toHaveBeenCalledTimes(2)
    expect(vi.mocked(api.createComment).mock.calls[1][1].content).toBe('쓰던 글')
  })

  it('쓰던 글이 없으면 로그인 링크로 바뀌고, 남은 글이 있으면 떠나기 전에 묻는다', async () => {
    const { w, router } = await mountView()
    await w.findAll('button').filter((b) => b.text() === '답글')[1].trigger('click')
    await w.find('.comments__reply-form textarea').setValue('쓰던 답글')
    await signOut()
    expect(w.find('.comments__form').exists()).toBe(false)
    expect(w.find('.comments__login').exists()).toBe(true)
    await router.push('/login')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/posts/7')
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    await w.find('.comments__reply-form').findAll('button').find((b) => b.text() === '취소').trigger('click')
    await flushPromises()
    expect(w.find('.comments__reply-form').exists()).toBe(false)
    await router.push('/login')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('다시 읽지 못해도 쓰던 글은 남고, 앞 회원의 수정·삭제는 사라진다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValueOnce({ ...structuredClone(PLACE_POST), editable: true })
    const { w } = await mountView()
    await w.find('.comments__form textarea').setValue('쓰던 댓글')
    vi.mocked(api.getLocalPost).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x'))
    await signOut()
    expect(w.find('.comments__form textarea').element.value).toBe('쓰던 댓글')
    expect(w.text()).toContain('서버에 연결할 수 없어요')
    expect(button(w, '삭제')).toBeUndefined()
  })
})

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('앞 회원의 알림과 확인 창', () => {
  const own = () => ({ ...structuredClone(PLACE_POST), editable: true })
  const postDialog = (w) => w.find('.post > dialog')
  const signOut = async () => {
    await useAuthStore().logout()
    await flushPromises()
  }

  it.each([
    ['글 삭제', 'deleteLocalPost', (w) => button(w, '삭제'), () => '.post > dialog'],
    ['댓글 삭제', 'deleteComment', (w) => w.find('[aria-label="산책가님 댓글 지우기"]'), () => '.comments dialog'],
    ['좋아요', 'togglePostLike', (w) => w.find('.like__button'), null],
  ])('%s를 기다리다 로그아웃한 뒤 온 오류는 보이지 않는다', async (_name, request, open, dialog) => {
    const answer = deferred()
    vi.mocked(api.getLocalPost).mockResolvedValue(own())
    vi.mocked(api.getComments).mockResolvedValue([comment({ deletable: true })])
    vi.mocked(api[request]).mockReturnValue(answer.promise)
    const { w } = await mountView()
    await open(w).trigger('click')
    if (dialog) await w.find(dialog()).findAll('button').at(-1).trigger('click')
    expect(api[request]).toHaveBeenCalled()
    await signOut()
    answer.reject(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await flushPromises()
    expect(w.text()).not.toContain('서버에 문제가 생겼어요')
  })

  it('글 삭제 오류와 열린 확인 창은 로그아웃하면 사라진다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValue(own())
    vi.mocked(api.deleteLocalPost).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w } = await mountView()
    await button(w, '삭제').trigger('click')
    await postDialog(w).findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(w.find('.post__delete-error').exists()).toBe(true)
    await signOut()
    expect(w.find('.post__delete-error').exists()).toBe(false)
  })

  it('확인 창을 연 채 로그아웃하면 닫는다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValue(own())
    const { w } = await mountView()
    await button(w, '삭제').trigger('click')
    expect(postDialog(w).element.open).toBe(true)
    await signOut()
    expect(postDialog(w).element.open).toBe(false)
  })

  it('지우다가 계정이 바뀐 것을 알면 그 이유는 남는다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValue(own())
    vi.mocked(api.deleteLocalPost).mockImplementation(async () => {
      setAccessToken(null)
      throw new ApiError(401, 'ACCOUNT_CHANGED', 'x')
    })
    const { w } = await mountView()
    await button(w, '삭제').trigger('click')
    await postDialog(w).findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(w.find('.post__delete-error').text()).toContain('다른 계정')
  })

  it('댓글 알림, 삭제 오류, 확인 창은 사라지고 쓰던 댓글과 답글은 남는다', async () => {
    vi.mocked(api.getComments).mockResolvedValue([comment({ deletable: true }), comment({ commentId: '3', nickname: '나그네' })])
    vi.mocked(api.createComment).mockResolvedValue({ commentId: '5' })
    vi.mocked(api.deleteComment).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w } = await mountView()
    const status = () => w.find('.comments > [role="status"]').text()
    await w.find('.comments__form textarea').setValue('좋아요')
    await w.find('.comments__form').trigger('submit')
    await flushPromises()
    expect(status()).toBe('댓글을 남겼어요.')
    await w.find('[aria-label="산책가님 댓글 지우기"]').trigger('click')
    await w.find('.comments dialog').findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(w.find('.comments > [role="alert"]').exists()).toBe(true)
    await w.findAll('button').filter((b) => b.text() === '답글')[1].trigger('click')
    await w.find('.comments__reply-form textarea').setValue('쓰던 답글')
    await w.find('.comments__form textarea').setValue('쓰던 댓글')
    await w.find('[aria-label="산책가님 댓글 지우기"]').trigger('click')
    await signOut()
    expect(status()).toBe('')
    expect(w.find('.comments > [role="alert"]').exists()).toBe(false)
    expect(w.find('.comments dialog').element.open).toBe(false)
    expect(w.find('.comments__reply-form textarea').element.value).toBe('쓰던 답글')
    expect(w.find('.comments__form textarea').element.value).toBe('쓰던 댓글')
  })

  it('댓글을 보내거나 지우는 중에 로그아웃하면 앞 회원의 결과를 알리지 않는다', async () => {
    vi.mocked(api.getComments).mockResolvedValue([comment({ deletable: true })])
    const sending = deferred()
    vi.mocked(api.createComment).mockReturnValue(sending.promise)
    const { w } = await mountView()
    await w.find('.comments__form textarea').setValue('좋아요')
    await w.find('.comments__form').trigger('submit')
    await signOut()
    sending.resolve({ commentId: '5' })
    await flushPromises()
    expect(w.find('.comments > [role="status"]').text()).toBe('')

    wrapper.unmount()
    const removing = deferred()
    vi.mocked(api.deleteComment).mockReturnValue(removing.promise)
    const { w: again } = await mountView()
    await again.find('[aria-label="산책가님 댓글 지우기"]').trigger('click')
    await again.find('.comments dialog').findAll('button').at(-1).trigger('click')
    await signOut()
    removing.resolve(null)
    await flushPromises()
    expect(again.find('.comments > [role="status"]').text()).toBe('')
  })

  it('댓글을 지우다가 계정이 바뀐 것을 알면 그 이유는 남는다', async () => {
    vi.mocked(api.getComments).mockResolvedValue([comment({ deletable: true })])
    vi.mocked(api.deleteComment).mockImplementation(async () => {
      setAccessToken(null)
      throw new ApiError(401, 'ACCOUNT_CHANGED', 'x')
    })
    const { w } = await mountView()
    await w.find('[aria-label="산책가님 댓글 지우기"]').trigger('click')
    await w.find('.comments dialog').findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(w.find('.comments > [role="alert"]').text()).toContain('다른 계정')
  })

  it('좋아요 오류는 로그아웃하면 사라지고, 계정이 바뀐 이유는 남는다', async () => {
    vi.mocked(api.togglePostLike).mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w } = await mountView()
    await w.find('.like__button').trigger('click')
    await flushPromises()
    expect(w.find('.like [role="alert"]').exists()).toBe(true)
    await signOut()
    expect(w.find('.like [role="alert"]').exists()).toBe(false)

    wrapper.unmount()
    vi.mocked(api.togglePostLike).mockImplementation(async () => {
      setAccessToken(null)
      throw new ApiError(401, 'ACCOUNT_CHANGED', 'x')
    })
    const { w: again } = await mountView()
    await again.find('.like__button').trigger('click')
    await flushPromises()
    expect(again.find('.like [role="alert"]').text()).toContain('다른 계정')
  })
})

describe('지우는 중에 나가기', () => {
  async function deletingPost() {
    const request = deferred()
    vi.mocked(api.getLocalPost).mockResolvedValue({ ...structuredClone(PLACE_POST), editable: true })
    vi.mocked(api.deleteLocalPost).mockReturnValue(request.promise)
    const mounted = await mountView()
    await button(mounted.w, '삭제').trigger('click')
    await mounted.w.find('.post > dialog').findAll('button').at(-1).trigger('click')
    return { ...mounted, request }
  }

  it('늦은 응답이 마이페이지로 데려가지 않는다', async () => {
    const { router, request } = await deletingPost()
    await router.push('/')
    request.resolve(null)
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('다음 화면을 받는 동안 지워졌는데 받지 못해 남으면, 지운 글을 계속 보이지 않는다', async () => {
    const { w, router, request } = await deletingPost()
    let finish
    router.beforeResolve((to) => (to.path === '/' ? new Promise((r) => (finish = r)) : true))
    const leaving = router.push('/')
    await flushPromises()
    request.resolve(null)
    await flushPromises()
    finish(false)
    await leaving
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/posts/7')
    expect(w.find('h1').text()).toBe('찾는 노트가 없어요')
    expect(api.getLocalPost).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['다시 읽은 뒤', false],
    ['다시 읽는 중', true],
  ])('로그아웃되고 %s 지워지면 옮기지 않고, 지운 글을 보이지 않는다', async (_name, reading) => {
    const { w, router, request } = await deletingPost()
    const reload = deferred()
    if (reading) vi.mocked(api.getLocalPost).mockReturnValueOnce(reload.promise)
    setAccessToken(null)
    await flushPromises()
    request.resolve(null)
    await flushPromises()
    reload.resolve(structuredClone(PLACE_POST)) // 지우기 전에 읽은 글이 늦게 온다
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/posts/7')
    expect(w.find('h1').text()).toBe('찾는 노트가 없어요')
    expect(w.text()).not.toContain(PLACE_POST.title)
    expect(document.title).toBe('찾는 노트가 없어요 | Masil')
  })

  it('다른 글로 옮기면 그 글에 머물고 앞 글의 오류도 보이지 않는다', async () => {
    const { w, router, request } = await deletingPost()
    vi.mocked(api.getLocalPost).mockResolvedValue({ ...structuredClone(PLACE_POST), postId: '8', title: '다른 글' })
    await router.push('/posts/8')
    await flushPromises()
    request.reject(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await flushPromises()
    expect(w.find('h1').text()).toBe('다른 글')
    expect(w.find('.post__delete-error').exists()).toBe(false)
  })

  it('남의 코스에만 "내 코스로 복사"를 보이고, 비회원은 로그인한 뒤 이 노트로 돌아온다', async () => {
    vi.mocked(api.getLocalPost).mockResolvedValue(COURSE_POST)
    const { w } = await mountView({ loggedIn: false })
    const link = w.findAll('.post__side a').find((a) => a.text().startsWith('내 코스로 복사'))
    expect(link.attributes('href')).toBe('/login?redirect=/posts/7')
    wrapper.unmount()

    vi.mocked(api.getLocalPost).mockResolvedValue({ ...COURSE_POST, course: { ...COURSE_POST.course, editable: true } })
    const { w: mine } = await mountView()
    expect(mine.find('.post__side').text()).toContain('코스 자세히 보기')
    expect(mine.find('.post__side').text()).not.toContain('내 코스로 복사')
  })
})
