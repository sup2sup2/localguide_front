import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const fake = vi.hoisted(() => ({ subs: [] }))

vi.mock('@/api/stomp', async () => {
  const { ref } = await import('vue')
  const state = ref('offline')
  return {
    chatSocket: {
      state,
      start: vi.fn(() => {
        state.value = 'connecting'
      }),
      stop: vi.fn(() => {
        state.value = 'offline'
      }),
      retry: vi.fn(),
      publish: vi.fn(),
      subscribe: vi.fn((destination, onMessage, opts = {}) => {
        const entry = { destination, onMessage, ...opts, active: true }
        fake.subs.push(entry)
        return () => {
          entry.active = false
        }
      }),
    },
    userUpdatesDestination: (id) => `/sub/users/${id}/chat-updates`,
    roomDestination: (id) => `/sub/chat/rooms/${id}`,
    ERRORS_DESTINATION: '/user/queue/errors',
    SEND_DESTINATION: '/pub/chat/messages',
  }
})
vi.mock('@/api/chat', () => ({ getRooms: vi.fn() }))
vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({ getMe: vi.fn() }))
vi.mock('@/api/auth', () => ({ logout: vi.fn(async () => null), oauthLoginUrl: (p) => `/oauth2/authorization/${p}` }))

const { getRooms } = await import('@/api/chat')
const { chatSocket } = await import('@/api/stomp')
const { useChatStore, sortRooms, compareRoomRecency } = await import('./chat')
const { useChatBadgeStore } = await import('./chatBadge')
const { useAuthStore } = await import('./auth')

function room(id, { at = '2026-12-20T09:00:00', unread = 0, lastId = null, readId = null } = {}) {
  return {
    roomId: String(id),
    roomType: 'DIRECT',
    title: '',
    recruitId: null,
    readOnly: false,
    otherUser: { userId: '8', nickname: `상대${id}` },
    lastMessage: lastId ? { messageId: String(lastId), messageType: 'TEXT', preview: `말 ${lastId}` } : null,
    lastMessageAt: at,
    lastReadMessageId: readId,
    unreadCount: unread,
  }
}

const updatesFor = (id) => fake.subs.filter((s) => s.destination === `/sub/users/${id}/chat-updates`)

beforeEach(() => {
  setActivePinia(createPinia())
  fake.subs.length = 0
  vi.mocked(getRooms).mockReset().mockResolvedValue([])
  vi.mocked(chatSocket.start).mockClear()
  vi.mocked(chatSocket.stop).mockClear()
  vi.mocked(chatSocket.subscribe).mockClear()
})

afterEach(() => {
  useAuthStore().$dispose()
})

describe('정렬', () => {
  it('lastMessageAt 내림차순, 없으면 뒤로, 같으면 roomId 내림차순', () => {
    const list = sortRooms([
      room(1, { at: '2026-12-19T10:00:00' }),
      room(2, { at: null }),
      room(3, { at: '2026-12-20T08:00:00' }),
      room(4, { at: '2026-12-20T08:00:00' }),
    ])
    expect(list.map((r) => r.roomId)).toEqual(['4', '3', '1', '2'])
  })
})

describe('useChatStore', () => {
  it('로그인하면 연결·chat-updates 구독·목록 읽기를 하고, 안 읽음 합계를 배지에 넣는다', async () => {
    vi.mocked(getRooms).mockResolvedValue([room(1, { unread: 2 }), room(2, { unread: 3, at: '2026-12-20T10:00:00' })])
    const chat = useChatStore()
    const badge = useChatBadgeStore()
    chat.setUser('7')
    await flushPromises()

    expect(chatSocket.start).toHaveBeenCalledTimes(1)
    expect(updatesFor('7')).toHaveLength(1)
    expect(chat.rooms.map((r) => r.roomId)).toEqual(['2', '1'])
    expect(chat.unreadTotal).toBe(5)
    expect(badge.unread).toBe(5)
  })

  it('chat-updates를 roomId로 바꾸거나 넣고 최근 활동순으로 다시 정렬한다', async () => {
    vi.mocked(getRooms).mockResolvedValue([
      room(1, { at: '2026-12-20T09:00:00', unread: 1 }),
      room(2, { at: '2026-12-20T08:00:00', unread: 0 }),
    ])
    const chat = useChatStore()
    const badge = useChatBadgeStore()
    chat.setUser('7')
    await flushPromises()
    const [sub] = updatesFor('7')

    // 기존 방 2에 새 메시지: 맨 위로, 안 읽음 반영
    sub.onMessage(room(2, { at: '2026-12-20T11:00:00', unread: 4, lastId: 30 }))
    await nextTick()
    expect(chat.rooms.map((r) => r.roomId)).toEqual(['2', '1'])
    expect(chat.rooms[0].unreadCount).toBe(4)
    expect(chat.rooms).toHaveLength(2)

    // 새 방 3
    sub.onMessage({ ...room(3, { at: '2026-12-20T12:00:00', unread: 1 }), roomId: 3 })
    await nextTick()
    expect(chat.rooms.map((r) => r.roomId)).toEqual(['3', '2', '1'])
    expect(chat.unreadTotal).toBe(6)
    expect(badge.unread).toBe(6)

    // 읽음 응답처럼 안 읽음 0으로 바뀐 방
    chat.upsertRoom(room(2, { at: '2026-12-20T11:00:00', unread: 0, lastId: 30 }))
    await nextTick()
    expect(badge.unread).toBe(2)

    chat.removeRoom('3')
    await nextTick()
    expect(chat.rooms.map((r) => r.roomId)).toEqual(['2', '1'])
    expect(badge.unread).toBe(1)
  })

  it('compareRoomRecency: 마지막 메시지 ID, 같으면 읽음 위치로 비교한다', () => {
    expect(compareRoomRecency(room(1, { lastId: 10 }), room(1, { lastId: 9, readId: 9 }))).toBeGreaterThan(0)
    expect(compareRoomRecency(room(1, { lastId: 10, readId: 8 }), room(1, { lastId: 10, readId: 10 }))).toBeLessThan(0)
    expect(compareRoomRecency(room(1, { lastId: 10, readId: 10, unread: 0 }), room(1, { lastId: 10, readId: 10, unread: 2 }))).toBe(0)
    expect(compareRoomRecency(room(1, { lastId: 1 }), room(1))).toBeGreaterThan(0)
  })

  it('upsertRoom은 오래된 정보(늦게 온 읽음 응답)로 새 정보를 덮어쓰지 않는다', async () => {
    vi.mocked(getRooms).mockResolvedValue([room(1, { lastId: 5, readId: 3, unread: 2 })])
    const chat = useChatStore()
    const badge = useChatBadgeStore()
    chat.setUser('7')
    await flushPromises()
    const [sub] = updatesFor('7')

    // 읽음 요청을 보낸 사이 새 메시지 6이 왔다
    sub.onMessage(room(1, { lastId: 6, readId: 3, unread: 3, at: '2026-12-20T10:00:00' }))
    // 메시지 5까지 읽었다는 응답이 늦게 도착: 마지막 메시지가 더 오래됐으므로 버린다
    expect(chat.upsertRoom(room(1, { lastId: 5, readId: 5, unread: 0 }))).toBe(false)
    await nextTick()
    expect(chat.roomById('1').lastMessage.messageId).toBe('6')
    expect(badge.unread).toBe(3)

    // 같은 메시지에서 읽음 위치가 앞선 정보는 반영한다
    expect(chat.upsertRoom(room(1, { lastId: 6, readId: 6, unread: 0, at: '2026-12-20T10:00:00' }))).toBe(true)
    await nextTick()
    expect(badge.unread).toBe(0)

    // 같은 메시지에서 읽음 위치가 뒤로 가는 정보는 버린다
    expect(chat.upsertRoom(room(1, { lastId: 6, readId: 4, unread: 2 }))).toBe(false)

    // 메시지와 읽음 위치가 같으면 안 읽음 수·읽기 전용 같은 변화는 반영한다
    expect(chat.upsertRoom({ ...room(1, { lastId: 6, readId: 6, unread: 1, at: '2026-12-20T10:00:00' }), readOnly: true })).toBe(true)
    await nextTick()
    expect(chat.roomById('1').readOnly).toBe(true)
    expect(badge.unread).toBe(1)
  })

  it('목록 응답과 읽는 동안 받은 갱신은 같은 기준으로 합친다(같은 메시지면 읽음 위치가 앞선 쪽)', async () => {
    let resolve
    vi.mocked(getRooms).mockImplementation(() => new Promise((r) => (resolve = r)))
    const chat = useChatStore()
    chat.setUser('7')
    const [sub] = updatesFor('7')
    sub.onMessage(room(1, { lastId: 10, readId: 10, unread: 0 }))
    sub.onMessage(room(2, { lastId: 20, readId: 15, unread: 5 }))
    resolve([room(1, { lastId: 10, readId: 8, unread: 2 }), room(2, { lastId: 20, readId: 20, unread: 0 })])
    await flushPromises()
    expect(chat.roomById('1').unreadCount).toBe(0) // 갱신이 더 새것
    expect(chat.roomById('2').unreadCount).toBe(0) // 응답이 더 새것
  })

  it('chat-updates 구독이 거부되면 updatesError에 코드를 남기고, 회원이 바뀌면 지운다', async () => {
    const chat = useChatStore()
    chat.setUser('7')
    await flushPromises()
    updatesFor('7')[0].onError('FORBIDDEN')
    expect(chat.updatesError).toBe('FORBIDDEN')
    chat.setUser(null)
    expect(chat.updatesError).toBeNull()
  })

  it('목록을 읽는 동안 받은 더 새 갱신은 응답으로 덮어쓰지 않는다', async () => {
    let resolve
    vi.mocked(getRooms).mockImplementation(() => new Promise((r) => (resolve = r)))
    const chat = useChatStore()
    chat.setUser('7')
    const [sub] = updatesFor('7')
    sub.onMessage(room(1, { at: '2026-12-20T12:00:00', unread: 2, lastId: 11 }))
    resolve([room(1, { at: '2026-12-20T09:00:00', unread: 1, lastId: 10 }), room(2)])
    await flushPromises()
    expect(chat.roomById('1').unreadCount).toBe(2)
    expect(chat.roomById('1').lastMessage.messageId).toBe('11')
    expect(chat.rooms).toHaveLength(2)
  })

  it('첫 구독과 재연결 모두 구독되면 목록을 새로 읽는다. 읽는 동안 가진 목록은 그대로 보인다', async () => {
    vi.mocked(getRooms).mockResolvedValueOnce([room(1)])
    const chat = useChatStore()
    chat.setUser('7')
    await flushPromises()
    expect(getRooms).toHaveBeenCalledTimes(1)
    const [sub] = updatesFor('7')
    // 목록을 읽고 구독하기 전에 온 메시지는 chat-updates로 오지 않는다
    vi.mocked(getRooms).mockResolvedValue([room(1, { unread: 2, lastId: 9 }), room(2, { unread: 1, lastId: 10 })])
    sub.onSubscribed()
    expect(chat.loaded).toBe(true)
    expect(chat.rooms).toHaveLength(1)
    await flushPromises()
    expect(getRooms).toHaveBeenCalledTimes(2)
    expect(chat.rooms).toHaveLength(2)
    expect(useChatBadgeStore().unread).toBe(3)
    sub.onSubscribed()
    await flushPromises()
    expect(getRooms).toHaveBeenCalledTimes(3)
  })

  it('첫 읽기가 끝나기 전에 구독되면 늦게 온 첫 응답은 버린다', async () => {
    const answers = []
    vi.mocked(getRooms).mockImplementation(() => new Promise((r) => answers.push(r)))
    const chat = useChatStore()
    chat.setUser('7')
    updatesFor('7')[0].onSubscribed()
    answers[1]([room(1, { unread: 2, lastId: 9 })])
    await flushPromises()
    answers[0]([room(1)])
    await flushPromises()
    expect(chat.unreadTotal).toBe(2)
    expect(chat.loading).toBe(false)
  })

  describe('목록 화면에 들어올 때(refreshRooms)', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }))
    afterEach(() => vi.useRealTimers())
    async function signIn() {
      const chat = useChatStore()
      chat.setUser('7')
      await flushPromises()
      return chat
    }

    it('로그인하며 읽는 중이거나 막 읽었으면 다시 읽지 않는다', async () => {
      const chat = useChatStore()
      chat.setUser('7')
      chat.refreshRooms()
      await flushPromises()
      chat.refreshRooms()
      expect(getRooms).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['5초가 지났으면', () => vi.setSystemTime(Date.now() + 5000)],
      ['대화방에 다녀왔으면(읽음·나가기)', (chat) => chat.ensureRooms()],
      ['실시간 구독이 거부됐으면', () => updatesFor('7')[0].onError('FORBIDDEN')],
    ])('%s 다시 읽는다', async (_, change) => {
      const chat = await signIn()
      change(chat)
      await chat.refreshRooms()
      expect(getRooms).toHaveBeenCalledTimes(2)
    })

    it('구독되며 읽은 목록도 다시 읽지 않는다. 첫 연결이 느렸어도 그때부터 센다', async () => {
      const chat = await signIn()
      vi.setSystemTime(Date.now() + 8000)
      updatesFor('7')[0].onSubscribed()
      chat.refreshRooms()
      await flushPromises()
      chat.refreshRooms()
      expect(getRooms).toHaveBeenCalledTimes(2)
    })

    it.each([
      ['대화방에 들어온 뒤', (chat) => chat.ensureRooms()],
      ['실시간 구독이 거부된 뒤', () => updatesFor('7')[0].onError('FORBIDDEN')],
    ])('%s 구독됐으면 목록 화면에서 다시 읽는다', async (_, change) => {
      const chat = await signIn()
      change(chat)
      updatesFor('7')[0].onSubscribed()
      await flushPromises()
      await chat.refreshRooms()
      expect(getRooms).toHaveBeenCalledTimes(3)
    })

    it('로그인하며 읽지 못했으면 다시 읽는다', async () => {
      vi.mocked(getRooms).mockRejectedValueOnce(new Error('x'))
      const chat = await signIn()
      await chat.refreshRooms()
      expect(getRooms).toHaveBeenCalledTimes(2)
      expect(chat.error).toBeNull()
    })
  })

  it('초안은 쓴 회원에게만 돌려주고, 방을 나가거나 회원이 바뀌거나 로그아웃하면 지운다', () => {
    const chat = useChatStore()
    chat.setUser('7')
    chat.saveDraft('7', '12', '쓰던 글')
    chat.saveDraft('7', '13', '다른 방 글')
    expect(chat.draftOf('7', '12')).toBe('쓰던 글')
    expect(chat.draftOf('8', '12')).toBe('')
    chat.removeRoom('12')
    expect(chat.draftOf('7', '12')).toBe('')
    chat.saveDraft('7', '13', '  ')
    expect(chat.draftOf('7', '13')).toBe('')
    for (const next of [null, '8']) {
      chat.setUser('7')
      chat.saveDraft('7', '12', '쓰던 글')
      chat.setUser(next)
      expect(chat.draftOf('7', '12')).toBe('')
      chat.setUser('7')
      expect(chat.draftOf('7', '12')).toBe('')
    }
  })

  it('로그아웃하면 연결을 끊고 목록과 배지를 비운다', async () => {
    vi.mocked(getRooms).mockResolvedValue([room(1, { unread: 3 })])
    const chat = useChatStore()
    const badge = useChatBadgeStore()
    chat.setUser('7')
    await flushPromises()
    expect(badge.unread).toBe(3)
    const [sub] = updatesFor('7')

    chat.setUser(null)
    await nextTick()
    expect(chatSocket.stop).toHaveBeenCalledTimes(1)
    expect(sub.active).toBe(false)
    expect(chat.rooms).toEqual([])
    expect(badge.unread).toBe(0)
    expect(chat.loaded).toBe(false)
  })

  it('bindToAuth: auth.user를 따라 시작·종료하고, 해제하면 끊는다', async () => {
    const auth = useAuthStore()
    const chat = useChatStore()
    const unbind = chat.bindToAuth()
    expect(chatSocket.start).not.toHaveBeenCalled()

    auth.user = { userId: '7', nickname: '', provider: '' }
    await nextTick()
    expect(chatSocket.start).toHaveBeenCalledTimes(1)

    // 닉네임만 채워지면(내 정보 다시 읽기) 다시 시작하지 않는다
    auth.user = { userId: '7', nickname: '마실', provider: 'KAKAO' }
    await nextTick()
    expect(chatSocket.start).toHaveBeenCalledTimes(1)

    auth.user = null
    await nextTick()
    expect(chatSocket.stop).toHaveBeenCalledTimes(1)

    auth.user = { userId: '9', nickname: '', provider: '' }
    await nextTick()
    expect(updatesFor('9')).toHaveLength(1)

    unbind()
    expect(chatSocket.stop).toHaveBeenCalledTimes(2)
  })
})

describe('나간 방', () => {
  it('나가기 전에 출발한 목록 응답이 늦게 와도 되살리지 않고, 다시 열리면 보인다', async () => {
    const chat = useChatStore()
    let respond
    vi.mocked(getRooms).mockReturnValueOnce(new Promise((r) => (respond = r)))
    const loading = chat.loadRooms()
    chat.removeRoom('12')
    chat.removeRoom('13')
    chat.upsertRoom(room(13, { at: '2026-12-21T09:00:00', lastId: 5 })) // 상대가 새로 말을 걸어 다시 열렸다
    respond([room(12), room(13, { lastId: 1 }), room(14)])
    await loading
    expect(chat.rooms.map((r) => r.roomId)).toEqual(['13', '14'])

    vi.mocked(getRooms).mockResolvedValueOnce([room(12)])
    await chat.loadRooms()
    expect(chat.rooms.map((r) => r.roomId)).toEqual(['12'])
  })
})
