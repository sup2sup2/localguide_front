import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { seoulNow, toLocalIsoString } from '@/utils/format'

vi.mock('@/api/stomp', async () => {
  const { ref } = await import('vue')
  return {
    chatSocket: {
      state: ref('connected'),
      start: vi.fn(),
      stop: vi.fn(),
      retry: vi.fn(),
      publish: vi.fn(),
      subscribe: vi.fn(() => () => {}),
    },
    userUpdatesDestination: (id) => `/sub/users/${id}/chat-updates`,
    roomDestination: (id) => `/sub/chat/rooms/${id}`,
    ERRORS_DESTINATION: '/user/queue/errors',
    SEND_DESTINATION: '/pub/chat/messages',
  }
})
vi.mock('@/api/chat', () => ({ getRooms: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getRooms } = await import('@/api/chat')
const { chatSocket } = await import('@/api/stomp')
const { default: ChatListView } = await import('./ChatListView.vue')
const { useAuthStore } = await import('@/stores/auth')
const { useChatStore } = await import('@/stores/chat')
const { ERROR_MESSAGES } = await import('@/api/errors')

const Blank = { template: '<div />' }
let wrapper = null

async function mountList({ signedOut = false } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (!signedOut) useAuthStore().user = { userId: '7', nickname: '나', provider: 'KAKAO' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/chat', component: ChatListView },
      { path: '/chat/:roomId', component: Blank },
      { path: '/guides', component: Blank },
      { path: '/login', component: Blank },
    ],
  })
  await router.push('/chat')
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

const today = toLocalIsoString(new Date(seoulNow().setHours(9, 5, 0, 0)))

beforeEach(() => {
  chatSocket.state.value = 'connected'
  vi.mocked(chatSocket.retry).mockClear()
  vi.mocked(getRooms).mockReset()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('ChatListView', () => {
  it('대화가 없으면 투어 화면으로 가는 길을 보인다', async () => {
    vi.mocked(getRooms).mockResolvedValue([])
    const w = await mountList()
    expect(w.text()).toContain('아직 나눈 대화가 없어요')
    expect(w.find('a[href="/guides"]').text()).toBe('동네 투어 보기')
  })

  it('방마다 상대 이름, 미리보기, 시간, 안 읽음, 대화 종료를 보이고 방으로 이동하는 링크다', async () => {
    vi.mocked(getRooms).mockResolvedValue([
      {
        roomId: '12',
        roomType: 'DIRECT',
        title: '',
        readOnly: false,
        otherUser: { userId: '8', nickname: '마실' },
        lastMessage: { messageId: '30', messageType: 'TEXT', preview: '내일 북촌 어때요?' },
        lastMessageAt: today,
        unreadCount: 3,
      },
      {
        roomId: '7',
        roomType: 'DIRECT',
        title: '',
        readOnly: true,
        otherUser: { userId: null, nickname: '탈퇴한 회원' },
        lastMessage: { messageId: '20', messageType: 'IMAGE', preview: '사진' },
        lastMessageAt: '2025-03-02T10:00:00',
        unreadCount: 0,
      },
      {
        roomId: '5',
        roomType: 'GROUP',
        title: '서촌 산책 모임',
        readOnly: false,
        otherUser: null,
        lastMessage: null,
        lastMessageAt: null,
        unreadCount: 120,
      },
    ])
    const w = await mountList()
    expect(w.find('h1').text()).toBe('채팅')

    const rooms = w.findAll('a.room')
    expect(rooms.map((a) => a.attributes('href'))).toEqual(['/chat/12', '/chat/7', '/chat/5'])

    expect(rooms[0].find('.room__name').text()).toBe('마실')
    expect(rooms[0].find('.room__preview').text()).toBe('내일 북촌 어때요?')
    expect(rooms[0].find('.room__time').text()).toBe('09:05')
    expect(rooms[0].find('.room__unread').text()).toContain('3')
    expect(rooms[0].find('.room__unread .sr-only').text()).toBe(', 안 읽은 메시지 3개')
    expect(rooms[0].find('.room__tag').exists()).toBe(false)

    expect(rooms[1].find('.room__name').text()).toBe('탈퇴한 회원')
    expect(rooms[1].find('.room__name').classes()).toContain('is-withdrawn')
    expect(rooms[1].find('.room__tag').text()).toBe('대화 종료')
    expect(rooms[1].find('.room__time').text()).toBe('2025.03.02')
    expect(rooms[1].find('.room__unread').exists()).toBe(false)

    expect(rooms[2].find('.room__name').text()).toBe('서촌 산책 모임')
    expect(rooms[2].find('.room__preview').text()).toBe('아직 주고받은 메시지가 없어요')
    expect(rooms[2].find('.room__unread').text()).toContain('99+')

    // 새 대화 시작 버튼은 없다
    expect(w.findAll('button').some((b) => b.text().includes('새 대화'))).toBe(false)
  })

  it('1:1 방은 상대 이름과 함께 모집 제목을 보이고, 제목이 없거나 그룹 방이면 보이지 않는다', async () => {
    const direct = {
      roomType: 'DIRECT', title: null, readOnly: false, otherUser: { userId: '8', nickname: '가이드' },
      lastMessage: null, lastMessageAt: null, unreadCount: 0,
    }
    vi.mocked(getRooms).mockResolvedValue([
      { ...direct, roomId: '9', recruitTitle: '성곽길 산책' },
      { ...direct, roomId: '8', recruitTitle: null },
      { ...direct, roomId: '7', roomType: 'GROUP', title: '서촌 모임', otherUser: null, recruitTitle: '서촌 모임' },
    ])
    const w = await mountList()
    const rooms = w.findAll('a.room')
    expect(rooms[0].find('.room__name').text()).toBe('가이드')
    expect(rooms[0].find('.room__recruit').text()).toBe('성곽길 산책')
    expect(rooms[1].find('.room__recruit').exists()).toBe(false)
    expect(rooms[2].find('.room__recruit').exists()).toBe(false)
  })

  it('로그아웃되면 빈 목록과 "다시 연결" 대신 로그인 안내를 보인다', async () => {
    vi.mocked(getRooms).mockResolvedValue([])
    const w = await mountList({ signedOut: true })
    chatSocket.state.value = 'offline'
    await flushPromises()
    expect(w.find('.signed-out a').attributes('href')).toBe('/login?redirect=/chat')
    expect(w.find('.signed-out').text()).toContain('대화 목록을 볼 수 없어요')
    expect(w.find('.signed-out').text()).not.toContain('보낼 수')
    expect(w.text()).not.toContain('다시 연결')
    expect(w.text()).not.toContain('아직 나눈 대화가 없어요')
  })

  it('로그인하며 목록을 읽는 중이면 들어올 때 또 읽지 않는다', async () => {
    vi.mocked(getRooms).mockResolvedValue([])
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore().user = { userId: '7', nickname: '나', provider: 'KAKAO' }
    useChatStore().setUser('7')
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:any(.*)*', component: Blank }] })
    wrapper = mount(ChatListView, { global: { plugins: [pinia, router] } })
    await flushPromises()
    expect(getRooms).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('아직 나눈 대화가 없어요')
  })

  it('방이 없으면 빈 상태를 보인다', async () => {
    vi.mocked(getRooms).mockResolvedValue([])
    const w = await mountList()
    expect(w.text()).toContain('아직 나눈 대화가 없어요')
    expect(w.find('a.room').exists()).toBe(false)
  })

  it('불러오지 못하면 오류와 다시 시도를 보인다', async () => {
    vi.mocked(getRooms).mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const w = await mountList()
    const alert = w.find('[role="alert"]')
    expect(alert.text()).toContain('서버에 문제가 생겼어요')

    vi.mocked(getRooms).mockResolvedValueOnce([])
    await alert.find('button').trigger('click')
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(w.text()).toContain('아직 나눈 대화가 없어요')
  })

  it('실시간 연결이 끊기면 한 줄로 알리고 다시 연결할 수 있다', async () => {
    vi.mocked(getRooms).mockResolvedValue([])
    const w = await mountList()
    expect(w.find('.conn').text()).toBe('')

    chatSocket.state.value = 'offline'
    await flushPromises()
    expect(w.find('.conn').attributes('role')).toBe('status')
    expect(w.find('.conn').text()).toContain('실시간 연결이 끊겼어요')
    await w.find('.conn__retry').trigger('click')
    expect(chatSocket.retry).toHaveBeenCalledTimes(1)
  })

  it('chat-updates 구독이 거부되면 목록이 실시간으로 바뀌지 않는다고 알린다', async () => {
    vi.mocked(getRooms).mockResolvedValue([])
    const w = await mountList()
    useChatStore().updatesError = 'FORBIDDEN'
    await flushPromises()
    expect(w.find('.conn').text()).toContain('대화 목록이 실시간으로 바뀌지 않아요.')
    expect(w.find('.conn').text()).toContain(ERROR_MESSAGES.FORBIDDEN)
  })
})
