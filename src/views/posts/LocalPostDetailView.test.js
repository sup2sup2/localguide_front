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
    routes: ['/login', '/me', '/explore', '/posts/:postId/edit', '/courses/:courseId']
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
    expect(w.find('a[href="/explore?source=LOCAL"]').exists()).toBe(true)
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
    vi.mocked(api.createComment).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x'))
    const { w } = await mountView()
    await w.find('.comments__form textarea').setValue('여기 좋아요')
    await w.find('.comments__form').trigger('submit')
    await flushPromises()
    expect(w.find('.comments__form [role="alert"]').text()).toContain('서버에 연결할 수 없어요')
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
