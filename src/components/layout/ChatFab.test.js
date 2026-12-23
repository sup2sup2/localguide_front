import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

const live = vi.hoisted(() => ({ onMessage: null }))
vi.mock('@/api/stomp', async () => {
  const { ref } = await import('vue')
  return {
    chatSocket: {
      state: ref('connected'),
      start: vi.fn(),
      stop: vi.fn(),
      retry: vi.fn(),
      subscribe: vi.fn((_destination, onMessage) => {
        live.onMessage = onMessage
        return () => {}
      }),
    },
    userUpdatesDestination: (id) => `/sub/users/${id}/chat-updates`,
  }
})
vi.mock('@/api/chat', () => ({ getRooms: vi.fn() }))

const { getRooms } = await import('@/api/chat')
const { chatSocket } = await import('@/api/stomp')
const { useAuthStore } = await import('@/stores/auth')
const { useChatStore } = await import('@/stores/chat')
const { default: ChatFab } = await import('./ChatFab.vue')

const room = (unreadCount, messageId, lastReadMessageId = null) => ({
  roomId: '1',
  lastMessage: { messageId: String(messageId) },
  lastMessageAt: '2026-12-23T10:00:00',
  lastReadMessageId,
  unreadCount,
})

let wrapper
let router
let stopChat

async function mountAt(name, { user = { userId: '7', nickname: '마실' }, unread = 0 } = {}) {
  vi.mocked(getRooms).mockResolvedValue([room(unread, 10)])
  const page = { template: '<p />' }
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: page },
      { path: '/chat', name: 'chat', component: page },
      { path: '/chat/1', name: 'chat-room', component: page },
      { path: '/login', name: 'login', component: page },
      { path: '/signup/agreements', name: 'signup-agreements', component: page },
    ],
  })
  await router.push({ name })
  useAuthStore().user = user
  wrapper = mount(ChatFab, { global: { plugins: [router] } })
  stopChat = useChatStore().bindToAuth()
  await flushPromises()
}
const fab = () => wrapper.find('.chat-fab')

beforeEach(() => {
  vi.clearAllMocks()
  setActivePinia(createPinia())
})
afterEach(() => {
  wrapper.unmount()
  stopChat()
  useAuthStore().$dispose()
})

describe('채팅 플로팅 버튼', () => {
  it('회원에게 보이고 누르면 채팅 목록으로 간다', async () => {
    await mountAt('home')
    expect(fab().text()).toBe('채팅')
    expect(fab().find('.chat-fab__badge').exists()).toBe(false)
    await fab().trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat')
    expect(fab().exists()).toBe(false)
  })

  it('비회원에게는 없다', async () => {
    await mountAt('home', { user: null })
    expect(fab().exists()).toBe(false)
  })

  it.each(['chat', 'chat-room', 'login', 'signup-agreements'])('%s 화면에는 없다', async (name) => {
    await mountAt(name)
    expect(fab().exists()).toBe(false)
  })

  it.each([
    [3, '3'],
    [99, '99'],
    [100, '99+'],
  ])('안 읽은 수 %i개를 %s로 보이고 읽어 준다', async (unread, text) => {
    await mountAt('home', { unread })
    expect(fab().find('.chat-fab__badge').text()).toBe(text)
    expect(fab().find('.chat-fab__badge').attributes('aria-hidden')).toBe('true')
    expect(fab().findAll('.sr-only').map((s) => s.text()).join('')).toBe(`채팅, 안 읽은 메시지 ${text}개`)
    expect(wrapper.find('[aria-live], [role="status"]').exists()).toBe(false)
  })

  it('다른 화면에서 새 메시지가 오면 바로 수를 바꾸고 한 번 튀며, 읽으면 배지가 사라진다', async () => {
    await mountAt('home', { unread: 2 })
    // 처음 읽은 목록은 새로 온 것이 아니다
    expect(fab().classes()).not.toContain('is-popping')

    live.onMessage(room(3, 11))
    await flushPromises()
    expect(fab().find('.chat-fab__badge').text()).toBe('3')
    expect(fab().classes()).toContain('is-popping')
    await fab().trigger('animationend')
    expect(fab().classes()).not.toContain('is-popping')

    live.onMessage(room(0, 11, '11'))
    await flushPromises()
    expect(fab().find('.chat-fab__badge').exists()).toBe(false)
    expect(fab().classes()).not.toContain('is-popping')

    // 연결과 목록 읽기는 채팅 스토어가 하는 한 번뿐이다
    expect(chatSocket.subscribe).toHaveBeenCalledTimes(1)
    expect(getRooms).toHaveBeenCalledTimes(1)
  })
})
