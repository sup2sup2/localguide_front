import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

const fake = vi.hoisted(() => ({ subs: [] }))

vi.mock('@/api/stomp', async () => {
  const { ref } = await import('vue')
  const state = ref('connected')
  return {
    chatSocket: {
      state,
      start: vi.fn(),
      stop: vi.fn(),
      retry: vi.fn(),
      reconnect: vi.fn(() => {
        state.value = 'reconnecting'
      }),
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
vi.mock('@/api/chat', () => ({
  getRooms: vi.fn(),
  getMessages: vi.fn(),
  markRead: vi.fn(),
  leaveRoom: vi.fn(),
  summarizeRoom: vi.fn(),
  getSummaryUsage: vi.fn(async () => ({ dailyLimit: 10, remaining: 7, status: 'AVAILABLE' })),
}))
vi.mock('@/api/files', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, uploadFile: vi.fn(), downloadBlob: vi.fn() }
})
vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({ getMe: vi.fn() }))
vi.mock('@/api/auth', () => ({ logout: vi.fn(async () => null), oauthLoginUrl: (p) => `/oauth2/authorization/${p}` }))

const { ApiError } = await import('@/api/http')
const { ERROR_MESSAGES } = await import('@/api/errors')
const { getRooms, getMessages, markRead, leaveRoom, summarizeRoom } = await import('@/api/chat')
const { uploadFile, downloadBlob } = await import('@/api/files')
const { chatSocket } = await import('@/api/stomp')
const { refreshAccessToken } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { useChatStore } = await import('@/stores/chat')
const { FULLSCREEN_QUERY } = await import('@/components/chat/useInertOutside')
const { default: ChatRoomView } = await import('./ChatRoomView.vue')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const Blank = { template: '<div />' }

let visibility = 'visible'
let wrapper = null
let router = null

function msg(id, extra = {}) {
  return {
    messageId: String(id),
    roomId: '12',
    senderId: '8',
    senderNickname: '마실',
    messageType: 'TEXT',
    content: `메시지 ${id}`,
    file: null,
    createdAt: '2026-12-20T09:00:00',
    ...extra,
  }
}

function room(extra = {}) {
  return {
    roomId: '12',
    roomType: 'DIRECT',
    title: '',
    recruitId: null,
    readOnly: false,
    otherUser: { userId: '8', nickname: '마실' },
    lastMessage: null,
    lastMessageAt: '2026-12-20T09:00:00',
    lastReadMessageId: null,
    unreadCount: 0,
    ...extra,
  }
}

const page = (messages, nextCursor = null) => ({ messages, nextCursor, hasNext: nextCursor !== null })
const subOf = (destination) => fake.subs.filter((s) => s.destination === destination && s.active).at(-1)
const roomSub = () => subOf('/sub/chat/rooms/12')
const errorSub = () => subOf('/user/queue/errors')
const texts = (w) => w.findAll('.msg__text').map((n) => n.text())

async function mountRoom({ rooms = [room()] } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  setAccessToken('tok')
  auth.user = { userId: '7', nickname: '나', provider: 'KAKAO' }
  vi.mocked(getRooms).mockResolvedValue(rooms)
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/chat', component: Blank },
      { path: '/login', component: Blank },
      { path: '/chat/:roomId', component: ChatRoomView, props: true },
    ],
  })
  await router.push('/chat/12')
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  fake.subs.length = 0
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  chatSocket.state.value = 'connected'
  vi.mocked(chatSocket.publish).mockReset()
  vi.mocked(chatSocket.reconnect).mockClear()
  vi.mocked(chatSocket.subscribe).mockClear()
  vi.mocked(getMessages).mockReset().mockResolvedValue(page([]))
  vi.mocked(markRead).mockReset().mockImplementation(async (roomId, id) => room({ lastReadMessageId: id }))
  vi.mocked(leaveRoom).mockReset().mockResolvedValue(null)
  vi.mocked(summarizeRoom).mockReset()
  vi.mocked(uploadFile).mockReset()
  vi.mocked(downloadBlob).mockReset()
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:test-${++n}`)
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useAuthStore().$dispose()
  setAccessToken(null)
})

describe('ChatRoomView 이력', () => {
  it('최신순 응답을 시간순으로 보이고, 이전 메시지는 커서로 이어 붙이며 중복을 없앤다', async () => {
    vi.mocked(getMessages)
      .mockResolvedValueOnce(page([msg(5), msg(4), msg(3)], '3'))
      .mockResolvedValueOnce(page([msg(3), msg(2), msg(1)]))
    const w = await mountRoom()

    expect(getMessages).toHaveBeenNthCalledWith(1, '12', { size: 30 })
    expect(texts(w)).toEqual(['메시지 3', '메시지 4', '메시지 5'])
    expect(w.find('h1').text()).toBe('마실')

    const older = w.findAll('button').find((b) => b.text() === '이전 메시지 보기')
    await older.trigger('click')
    await flushPromises()
    expect(getMessages).toHaveBeenNthCalledWith(2, '12', { cursor: '3', size: 30 })
    expect(texts(w)).toEqual(['메시지 1', '메시지 2', '메시지 3', '메시지 4', '메시지 5'])
    expect(w.findAll('button').some((b) => b.text() === '이전 메시지 보기')).toBe(false)

    // 실시간으로 이미 있는 메시지와 새 메시지가 오면 새 것만 붙는다
    roomSub().onMessage(msg(5))
    roomSub().onMessage(msg(6))
    await flushPromises()
    expect(texts(w)).toEqual(['메시지 1', '메시지 2', '메시지 3', '메시지 4', '메시지 5', '메시지 6'])
  })

  it('메시지 목록은 role=log이고, 불러오는 동안에는 aria-live를 끈다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(2), msg(1)], '1'))
    const w = await mountRoom()
    const log = w.find('[role="log"]')
    expect(log.attributes('aria-live')).toBe('off')
    await sleep(200)
    expect(log.attributes('aria-live')).toBe('polite')

    let resolve
    vi.mocked(getMessages).mockImplementationOnce(() => new Promise((r) => (resolve = r)))
    await w.findAll('button').find((b) => b.text() === '이전 메시지 보기').trigger('click')
    expect(log.attributes('aria-live')).toBe('off')
    resolve(page([]))
    await flushPromises()
    await sleep(200)
    expect(log.attributes('aria-live')).toBe('polite')
  })

  it('내 메시지·상대 메시지·SYSTEM을 구분하고, 날짜가 바뀌면 구분선을 넣는다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(
      page([
        msg(4, { messageType: 'SYSTEM', senderId: null, senderNickname: null, content: '상대가 나갔어요', createdAt: '2026-12-20T10:00:00' }),
        msg(3, { senderId: '7', senderNickname: '나', content: '첫 줄\n둘째 줄', createdAt: '2026-12-20T09:30:00' }),
        msg(2, { createdAt: '2026-12-19T22:00:00' }),
      ]),
    )
    const w = await mountRoom()
    const items = w.findAll('.msgs > li')
    expect(items.map((li) => li.classes().find((c) => ['day', 'msg--other', 'msg--mine', 'msg--system'].includes(c)))).toEqual([
      'day',
      'msg--other',
      'day',
      'msg--mine',
      'msg--system',
    ])
    expect(items[0].text()).toBe('2026년 12월 19일 토요일')
    expect(items[1].find('.sr-only').text()).toBe('마실 님 메시지, 22:00')
    expect(items[3].find('.sr-only').text()).toBe('내 메시지, 09:30')
    expect(items[3].find('.msg__text').element.textContent).toBe('첫 줄\n둘째 줄')
    expect(items[4].text()).toContain('상대가 나갔어요')
  })

  it('방이 없거나 참여자가 아니면(404) 안내와 목록 링크를 보이고 방을 구독하지 않는다', async () => {
    vi.mocked(getMessages).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'x'))
    const w = await mountRoom({ rooms: [] })
    expect(w.find('h1').text()).toBe('대화방을 찾을 수 없어요')
    expect(w.find('a[href="/chat"]').exists()).toBe(true)
    expect(roomSub()).toBeUndefined()
    expect(w.find('textarea').exists()).toBe(false)
  })

  it('1:1 방이면 상대 이름 아래에 모집 제목을 보인다', async () => {
    const w = await mountRoom({ rooms: [room({ recruitTitle: '성곽길 산책' })] })
    expect(w.find('h1').text()).toBe('마실')
    expect(w.find('.chat-room__recruit').text()).toBe('성곽길 산책')
    useChatStore().upsertRoom(room({ recruitTitle: null }))
    await flushPromises()
    expect(w.find('.chat-room__recruit').exists()).toBe(false)
  })

  it('다시 구독되면 그사이 놓친 메시지를 채운다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(3)]))
    const w = await mountRoom()
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(5), msg(4), msg(3)], '3'))
    roomSub().onSubscribed()
    await flushPromises()
    expect(texts(w)).toEqual(['메시지 3', '메시지 4', '메시지 5'])
  })
})

describe('ChatRoomView 입력', () => {
  async function ready() {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    return { w, ta: w.find('textarea'), send: () => w.find('.composer__send') }
  }

  it('Enter로 보내고, Shift+Enter와 한글 조합 중 Enter는 보내지 않는다', async () => {
    const { w, ta, send } = await ready()
    expect(w.find(`label[for="${ta.attributes('id')}"]`).text()).toBe('메시지')
    await ta.setValue('  안녕  ')

    await ta.trigger('keydown', { key: 'Enter', isComposing: true })
    await ta.trigger('keydown', { key: 'Enter', keyCode: 229 })
    await ta.trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(chatSocket.publish).not.toHaveBeenCalled()

    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).toHaveBeenCalledWith('/pub/chat/messages', {
      roomId: '12',
      messageType: 'TEXT',
      content: '안녕',
    })
    expect(ta.element.value).toBe('')
    // 낙관적으로 넣지 않는다. 서버가 돌려줄 때까지 보내는 중
    expect(texts(w)).toEqual(['메시지 1'])
    expect(send().text()).toBe('보내는 중')

    roomSub().onMessage(msg(2, { senderId: '7', senderNickname: '나', content: '안녕' }))
    await flushPromises()
    expect(texts(w)).toEqual(['메시지 1', '안녕'])
    expect(send().text()).toBe('보내기')
  })

  it('공백만 있거나 1000자를 넘으면 보낼 수 없다', async () => {
    const { w, ta, send } = await ready()
    expect(send().attributes('aria-disabled')).toBe('true')
    await ta.setValue('   \n  ')
    expect(send().attributes('aria-disabled')).toBe('true')
    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).not.toHaveBeenCalled()

    await ta.setValue('가'.repeat(1000))
    expect(send().attributes('aria-disabled')).toBeUndefined()
    expect(w.find('.composer__count').text()).toBe('남은 글자 0')

    await ta.setValue('가'.repeat(1001))
    expect(send().attributes('aria-disabled')).toBe('true')
    expect(ta.attributes('aria-invalid')).toBe('true')
    expect(w.find('.composer__count').text()).toContain('1자 넘었어요')
    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).not.toHaveBeenCalled()
  })

  it('이모지 하나를 한 자로 세어 1,000개까지 보낸다', async () => {
    const { w, ta, send } = await ready()
    await ta.setValue('😀'.repeat(1001))
    expect(w.find('.composer__count').text()).toContain('1자 넘었어요')
    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).not.toHaveBeenCalled()
    await ta.setValue('😀'.repeat(1000))
    expect(w.find('.composer__count').text()).toBe('남은 글자 0')
    expect(send().attributes('aria-disabled')).toBeUndefined()
    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).toHaveBeenCalledTimes(1)
  })

  it('글자 수는 보낼 때처럼 양 끝 공백을 빼고 센다', async () => {
    const { w, ta, send } = await ready()
    await ta.setValue(`${'가'.repeat(1000)}\n  `)
    expect(w.find('.composer__count').text()).toBe('남은 글자 0')
    expect(send().attributes('aria-disabled')).toBeUndefined()
    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).toHaveBeenCalledWith('/pub/chat/messages', expect.objectContaining({ content: '가'.repeat(1000) }))
  })

  it.each(['CHAT_ROOM_READ_ONLY', 'CHAT_PARTNER_LEFT'])('/user/queue/errors로 온 오류(%s)를 alert로 보이고 쓴 글을 되돌린다', async (code) => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom({ rooms: [room({ recruitId: '5' })] })
    const ta = w.find('textarea')
    await ta.setValue('안녕')
    await ta.trigger('keydown', { key: 'Enter' })
    errorSub().onMessage({ success: false, code, message: 'x', data: null })
    await flushPromises()
    expect(ERROR_MESSAGES[code]).toBeTruthy()
    expect(w.find('[role="alert"]').text()).toBe(ERROR_MESSAGES[code])
    expect(ta.element.value).toBe('안녕')
    expect(w.find('.composer__send').text()).toBe('보내기')
  })

  it.each([
    ['이미 알고 있으면', null],
    ['방 정보가 오래됐어도 다시 읽어', '5'],
  ])('상대가 나갔고 모집도 지워졌으면 다시 열 수 없다고 안내한다(%s)', async (_, known) => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom({ rooms: [room({ recruitId: known })] })
    vi.mocked(getRooms).mockResolvedValue([room({ recruitId: null })])
    const ta = w.find('textarea')
    await ta.setValue('안녕')
    await ta.trigger('keydown', { key: 'Enter' })
    errorSub().onMessage({ success: false, code: 'CHAT_PARTNER_LEFT', message: 'x', data: null })
    await flushPromises()
    const text = w.find('[role="alert"]').text()
    expect(text).toContain('이어서 대화할 수 없어요')
    expect(text).not.toContain('문의하기')
    expect(ta.element.value).toBe('안녕')
  })

  it('파일 형식과 크기를 올리기 전에 검사하고, 사진은 IMAGE·그 밖은 FILE로 보낸다', async () => {
    const { w } = await ready()
    const input = w.find('input[type="file"]')
    expect(input.attributes('accept')).toBe('.jpg,.jpeg,.png,.gif,.webp,.pdf,.txt,.zip')
    const pick = async (name, size) => {
      const file = new File(['x'], name)
      Object.defineProperty(file, 'size', { value: size })
      Object.defineProperty(input.element, 'files', { configurable: true, value: [file] })
      await input.trigger('change')
      await flushPromises()
      return file
    }

    await pick('설치.exe', 100)
    expect(w.find('[role="alert"]').text()).toBe(ERROR_MESSAGES.UNSUPPORTED_FILE_TYPE)
    await pick('큰사진.png', 10 * 1024 * 1024 + 1)
    expect(w.find('[role="alert"]').text()).toBe(ERROR_MESSAGES.PAYLOAD_TOO_LARGE)
    expect(uploadFile).not.toHaveBeenCalled()

    let finish
    vi.mocked(uploadFile).mockImplementationOnce((file, domain, { onProgress }) => {
      onProgress(0.42)
      return new Promise((r) => (finish = r))
    })
    const photo = await pick('사진.PNG', 2000)
    expect(uploadFile).toHaveBeenCalledWith(photo, 'CHAT', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(w.find('.composer__upload [role="status"]').text()).toBe('사진.PNG 올리는 중')
    expect(w.find('.composer__percent').text()).toBe('42%')
    expect(w.find('progress').attributes('value')).toBe('42')
    expect(w.find('.composer__attach').attributes('aria-disabled')).toBe('true')
    finish({ fileId: '99', domainType: 'CHAT', originalName: '사진.PNG', contentType: 'image/png', fileSize: 2000 })
    await flushPromises()
    expect(chatSocket.publish).toHaveBeenLastCalledWith('/pub/chat/messages', {
      roomId: '12',
      messageType: 'IMAGE',
      content: null,
      fileId: '99',
    })
    expect(w.find('.composer__upload').exists()).toBe(false)

    roomSub().onMessage(msg(2, { senderId: '7', messageType: 'IMAGE', content: null, file: { fileId: '99' } }))
    vi.mocked(downloadBlob).mockResolvedValue(new Blob(['x']))
    await flushPromises()

    vi.mocked(uploadFile).mockResolvedValueOnce({ fileId: '100' })
    await pick('지도.pdf', 3000)
    expect(chatSocket.publish).toHaveBeenLastCalledWith('/pub/chat/messages', {
      roomId: '12',
      messageType: 'FILE',
      content: null,
      fileId: '100',
    })
  })

  it('읽기 전용 방이면 입력과 버튼을 막고 이유를 보인다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom({ rooms: [room({ readOnly: true, otherUser: { userId: null, nickname: '탈퇴한 회원' } })] })
    expect(w.find('h1').text()).toBe('탈퇴한 회원')
    expect(w.find('textarea').attributes('disabled')).toBeDefined()
    expect(w.find('.composer__send').attributes('aria-disabled')).toBe('true')
    expect(w.find('.composer__attach').attributes('aria-disabled')).toBe('true')
    expect(w.find('.composer__reason').text()).toContain('대화가 끝난 방')
    expect(w.text()).toContain('상대가 탈퇴해 대화가 끝났어요.')
  })

  it('연결이 끊기면 보내기와 첨부를 막고 이유를 보인다', async () => {
    const { w, ta, send } = await ready()
    await ta.setValue('안녕')
    chatSocket.state.value = 'reconnecting'
    await flushPromises()
    expect(send().attributes('aria-disabled')).toBe('true')
    expect(w.find('.composer__attach').attributes('aria-disabled')).toBe('true')
    expect(ta.attributes('disabled')).toBeUndefined()
    expect(w.find('.composer__reason').text()).toContain('연결이 끊겨')
    expect(w.find('.conn').text()).toContain('다시 연결하고 있어요')
    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).not.toHaveBeenCalled()
  })
})

describe('ChatRoomView 보내기 상태', () => {
  async function ready() {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    return { w, ta: w.find('textarea'), send: () => w.find('.composer__send') }
  }

  it('보내기 버튼을 눌러 보내도 버튼이 disabled가 되지 않아 포커스가 남고, 막힌 동안 누르면 무시한다', async () => {
    const { ta, send } = await ready()
    await ta.setValue('안녕')
    send().element.focus()
    await send().trigger('click')
    expect(chatSocket.publish).toHaveBeenCalledTimes(1)
    expect(send().attributes('disabled')).toBeUndefined()
    expect(send().attributes('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(send().element)

    await ta.setValue('또')
    await send().trigger('click') // 아직 보내는 중
    expect(chatSocket.publish).toHaveBeenCalledTimes(1)
  })

  it('처음 연결하는 중이면 "연결하는 중"으로 안내한다', async () => {
    chatSocket.state.value = 'connecting'
    const { w, send } = await ready()
    expect(w.find('.composer__reason').text()).toBe('연결하는 중이에요. 연결되면 보낼 수 있어요.')
    expect(send().attributes('aria-disabled')).toBe('true')
    expect(w.find('.conn').text()).toBe('')
  })

  it('보낸 내용과 같은 내 메시지가 와야 "보내는 중"이 풀린다(다른 탭에서 보낸 내 메시지로는 풀리지 않는다)', async () => {
    const { w, ta, send } = await ready()
    await ta.setValue('  안녕  ')
    await ta.trigger('keydown', { key: 'Enter' })
    roomSub().onMessage(msg(2, { senderId: '7', content: '다른 탭에서 보낸 말' }))
    await flushPromises()
    expect(texts(w)).toContain('다른 탭에서 보낸 말')
    expect(send().text()).toBe('보내는 중')
    roomSub().onMessage(msg(3, { senderId: '8', content: '안녕' })) // 상대가 같은 말을 보냄
    await flushPromises()
    expect(send().text()).toBe('보내는 중')
    roomSub().onMessage(msg(4, { senderId: '7', content: '안녕' }))
    await flushPromises()
    expect(send().text()).toBe('보내기')
  })

  it('파일은 올린 fileId와 같은 내 메시지가 와야 "보내는 중"이 풀린다', async () => {
    const { w, send } = await ready()
    vi.mocked(uploadFile).mockResolvedValueOnce({ fileId: '77' })
    const input = w.find('input[type="file"]')
    const file = new File(['x'], '메모.txt')
    Object.defineProperty(input.element, 'files', { configurable: true, value: [file] })
    await input.trigger('change')
    await flushPromises()
    expect(send().text()).toBe('보내는 중')
    roomSub().onMessage(msg(2, { senderId: '7', messageType: 'FILE', content: null, file: { fileId: '76', originalName: 'a.txt' } }))
    await flushPromises()
    expect(send().text()).toBe('보내는 중')
    roomSub().onMessage(msg(3, { senderId: '7', messageType: 'FILE', content: null, file: { fileId: '77', originalName: '메모.txt' } }))
    await flushPromises()
    expect(send().text()).toBe('보내기')
  })
})

describe('ChatRoomView 확인되지 않은 전송', () => {
  const mine = (id, content) => msg(id, { senderId: '7', senderNickname: '나', content })

  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
  afterEach(() => vi.useRealTimers())

  async function sendAndWait({ meanwhile } = {}) {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    const ta = w.find('textarea')
    await ta.setValue('조용히 끊긴 글')
    await ta.trigger('keydown', { key: 'Enter' })
    if (meanwhile) await ta.setValue(meanwhile)
    vi.mocked(getMessages).mockResolvedValue(page([msg(1)]))
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    return { w, ta }
  }

  it('5초 동안 돌아오지 않으면 연결이 끊긴 것으로 보고 전송을 막으며, 글은 되돌리고 저절로 다시 보내지 않는다', async () => {
    const { w, ta } = await sendAndWait()
    expect(ta.element.value).toBe('조용히 끊긴 글')
    expect(w.find('.chat-room__alert').text()).toContain('전달됐는지 확인하지 못했어요')
    expect(chatSocket.reconnect).toHaveBeenCalledTimes(1)
    expect(w.find('.composer__send').attributes('aria-disabled')).toBe('true')
    await ta.trigger('keydown', { key: 'Enter' })
    chatSocket.state.value = 'connected'
    roomSub().onSubscribed()
    await flushPromises()
    expect(chatSocket.publish).toHaveBeenCalledTimes(1)
    expect(w.find('.composer__send').attributes('aria-disabled')).toBeUndefined()
    expect(ta.element.value).toBe('조용히 끊긴 글')
  })

  it('늦게라도 대화에 나타나면 되돌린 글과 안내를 지워 두 번 보내지 않게 한다', async () => {
    const { w, ta } = await sendAndWait()
    roomSub().onMessage(mine(2, '조용히 끊긴 글'))
    await flushPromises()
    expect(texts(w)).toEqual(['메시지 1', '조용히 끊긴 글'])
    expect(ta.element.value).toBe('')
    expect(w.find('.chat-room__alert').exists()).toBe(false)
  })

  it('되돌린 글을 고쳤으면 늦게 나타나도 고친 글은 지우지 않는다', async () => {
    const { w, ta } = await sendAndWait()
    await ta.setValue('고친 글')
    roomSub().onMessage(mine(2, '조용히 끊긴 글'))
    await flushPromises()
    expect(ta.element.value).toBe('고친 글')
    expect(w.find('.chat-room__alert').exists()).toBe(false)
  })

  it('다시 연결해 읽은 대화에 이미 있으면 되돌린 글을 지운다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    const ta = w.find('textarea')
    await ta.setValue('조용히 끊긴 글')
    await ta.trigger('keydown', { key: 'Enter' })
    vi.mocked(getMessages).mockResolvedValue(page([mine(2, '조용히 끊긴 글'), msg(1)]))
    await vi.advanceTimersByTimeAsync(5000)
    chatSocket.state.value = 'connected'
    roomSub().onSubscribed()
    await flushPromises()
    expect(texts(w)).toEqual(['메시지 1', '조용히 끊긴 글'])
    expect(ta.element.value).toBe('')
    expect(w.find('.chat-room__alert').exists()).toBe(false)
    expect(w.find('.composer__send').text()).toBe('보내기')
  })

  it('그사이 새 글을 쓰고 있으면 건드리지 않고 따로 보여 주며, 누르면 입력칸 뒤에 붙인다', async () => {
    const { w, ta } = await sendAndWait({ meanwhile: '다음 글' })
    expect(ta.element.value).toBe('다음 글')
    const box = () => w.find('.chat-unsent')
    expect(box().text()).toContain('조용히 끊긴 글')
    await box().findAll('button').find((b) => b.text() === '입력칸에 넣기').trigger('click')
    expect(ta.element.value).toBe('다음 글\n조용히 끊긴 글')
    expect(box().exists()).toBe(false)
  })

  it('따로 보여 준 글도 대화에 나타나면 지운다', async () => {
    const { w, ta } = await sendAndWait({ meanwhile: '다음 글' })
    roomSub().onMessage(mine(2, '조용히 끊긴 글'))
    await flushPromises()
    expect(w.find('.chat-unsent').exists()).toBe(false)
    expect(ta.element.value).toBe('다음 글')
  })
})

describe('ChatRoomView 끊긴 동안', () => {
  async function ready() {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    return { w, ta: w.find('textarea'), send: () => w.find('.composer__send') }
  }
  const pick = async (w, name = '메모.txt') => {
    const input = w.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { configurable: true, value: [new File(['x'], name)] })
    await input.trigger('change')
    await flushPromises()
  }
  const held = (w) => w.find('.chat-unsent')
  const boxButton = (w, text) => held(w).findAll('button').find((b) => b.text() === text)

  it.each(['connecting', 'reconnecting', 'offline'])('%s이면 버튼·Enter·첨부로 보낼 수 없고, 이유가 보조기기에 전해지며, 이어지면 바로 보낼 수 있다', async (state) => {
    const { w, ta, send } = await ready()
    chatSocket.state.value = state
    await flushPromises()
    await ta.setValue('쓰던 글')
    await ta.trigger('keydown', { key: 'Enter' })
    await send().trigger('click')
    await w.find('form').trigger('submit')
    expect(chatSocket.publish).not.toHaveBeenCalled()
    const reason = w.find('.composer__reason')
    expect(reason.element.closest('[role="status"]')).not.toBeNull()
    for (const el of [ta, send(), w.find('.composer__attach')]) {
      expect(el.attributes('aria-describedby').split(' ')).toContain(reason.attributes('id'))
    }
    chatSocket.state.value = 'connected'
    await flushPromises()
    expect(chatSocket.publish).not.toHaveBeenCalled()
    expect(ta.element.value).toBe('쓰던 글')
    await send().trigger('click')
    expect(chatSocket.publish).toHaveBeenCalledTimes(1)
  })

  it('방 구독이 거부되면 답이 돌아오지 않으므로 보낼 수 없다', async () => {
    const { w, ta, send } = await ready()
    await ta.setValue('글')
    roomSub().onError('INTERNAL_ERROR')
    await flushPromises()
    expect(send().attributes('aria-disabled')).toBe('true')
    expect(w.find('.composer__reason').text()).toContain('대화방을 다시 열어')
    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).not.toHaveBeenCalled()
  })

  it('파일을 고르는 사이 끊기면 올리지 않고 남겨 두었다가, 이어진 뒤 눌러야 보낸다', async () => {
    const { w } = await ready()
    chatSocket.state.value = 'reconnecting'
    await flushPromises()
    await pick(w)
    expect(uploadFile).not.toHaveBeenCalled()
    expect(held(w).text()).toContain('메모.txt')
    expect(boxButton(w, '보내기').attributes('disabled')).toBeDefined()
    chatSocket.state.value = 'connected'
    await flushPromises()
    expect(uploadFile).not.toHaveBeenCalled()
    vi.mocked(uploadFile).mockResolvedValueOnce({ fileId: '77' })
    await boxButton(w, '보내기').trigger('click')
    await flushPromises()
    expect(chatSocket.publish).toHaveBeenCalledWith('/pub/chat/messages', { roomId: '12', messageType: 'FILE', content: null, fileId: '77' })
    expect(held(w).exists()).toBe(false)
  })

  it('올리는 중에 끊기면 올린 파일을 남겨 두고, 다시 보낼 때 또 올리지 않는다', async () => {
    const { w } = await ready()
    let finish
    vi.mocked(uploadFile).mockReturnValueOnce(new Promise((r) => (finish = r)))
    await pick(w)
    chatSocket.state.value = 'reconnecting'
    finish({ fileId: '77' })
    await flushPromises()
    expect(chatSocket.publish).not.toHaveBeenCalled()
    expect(w.find('.chat-room__alert').text()).toContain('연결이 끊겨 파일을 보내지 못했어요')
    chatSocket.state.value = 'connected'
    await flushPromises()
    await boxButton(w, '보내기').trigger('click')
    await flushPromises()
    expect(uploadFile).toHaveBeenCalledTimes(1)
    expect(chatSocket.publish).toHaveBeenCalledTimes(1)
  })

  it('파일을 올리지 못한 이유가 연결이면 고른 파일을 남긴다', async () => {
    const { w } = await ready()
    vi.mocked(uploadFile).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
    await pick(w)
    expect(held(w).text()).toContain('메모.txt')
  })

  it('늦은 앞선 읽기가 끝나지 않았어도 다시 구독되면 놓친 메시지를 채운다', async () => {
    const { w } = await ready()
    vi.mocked(getMessages).mockReturnValueOnce(new Promise(() => {}))
    roomSub().onSubscribed()
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(2), msg(1)]))
    roomSub().onSubscribed()
    await flushPromises()
    expect(texts(w)).toEqual(['메시지 1', '메시지 2'])
  })
})

describe('ChatRoomView 놓친 메시지 채우기', () => {
  it('여러 쪽을 읽다가 다시 구독돼도 사이에 빠지는 메시지가 없다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    vi.mocked(getMessages)
      .mockResolvedValueOnce(page([msg(6), msg(5)], '5'))
      .mockReturnValueOnce(new Promise(() => {})) // 둘째 쪽에서 망이 끊겼다
    roomSub().onSubscribed()
    await flushPromises()
    vi.mocked(getMessages)
      .mockResolvedValueOnce(page([msg(6), msg(5)], '5'))
      .mockResolvedValueOnce(page([msg(4), msg(3)], '3'))
      .mockResolvedValueOnce(page([msg(2), msg(1)]))
    roomSub().onSubscribed()
    await flushPromises()
    expect(texts(w)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `메시지 ${n}`))
  })
})

describe('ChatRoomView 확인되지 않은 글이 있을 때 나가기', () => {
  let confirm
  beforeEach(() => {
    confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })
  afterEach(() => {
    vi.useRealTimers()
    confirm.mockRestore()
  })

  async function sent() {
    vi.mocked(getMessages).mockResolvedValue(page([msg(1)]))
    const w = await mountRoom({ rooms: [room(), room({ roomId: '13' })] })
    const ta = w.find('textarea')
    await ta.setValue('보낸 글')
    await ta.trigger('keydown', { key: 'Enter' })
    return { w, ta }
  }

  it.each(['/chat', '/chat/13'])('보내고 확인되기 전이나 되돌린 뒤에 %s로 가려 하면 묻고, 취소하면 남는다', async (to) => {
    const { ta } = await sent()
    await router.push(to)
    expect(confirm).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5000)
    await router.push(to)
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe('/chat/12')
    expect(ta.element.value).toBe('보낸 글')
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    confirm.mockReturnValue(true)
    await router.push(to)
    expect(router.currentRoute.value.path).toBe(to)
  })

  it('확인된 글, 평범한 초안, 스스로 지운 글, 대화방 나가기에는 묻지 않는다', async () => {
    const { w, ta } = await sent()
    roomSub().onMessage(msg(2, { senderId: '7', content: '보낸 글' }))
    await flushPromises()
    await ta.setValue('초안')
    await router.push('/chat/13')
    await flushPromises()
    await router.push('/chat/12')
    await flushPromises()
    const input = w.find('textarea')
    await input.setValue('또 보낸 글')
    await input.trigger('keydown', { key: 'Enter' })
    await vi.advanceTimersByTimeAsync(5000)
    await input.setValue('')
    await router.push('/chat/13')
    await flushPromises()
    chatSocket.state.value = 'connected'
    await flushPromises()
    const next = w.find('textarea')
    await next.setValue('마지막 글')
    await next.trigger('keydown', { key: 'Enter' })
    await w.findAll('button').find((b) => b.text() === '대화방 나가기').trigger('click')
    await w.findAll('dialog button').find((b) => b.text() === '나가기').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat')
    expect(confirm).not.toHaveBeenCalled()
  })
})

describe('ChatRoomView 구독 거부', () => {
  it('방 구독이 NOT_FOUND·FORBIDDEN이 아닌 코드로 거부되면 messageOf 문구로 안내한다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    roomSub().onError('INTERNAL_ERROR')
    await flushPromises()
    expect(w.find('.conn').text()).toContain('새 메시지를 실시간으로 받지 못하고 있어요.')
    expect(w.find('.conn').text()).toContain(ERROR_MESSAGES.INTERNAL_ERROR)
    expect(w.find('h1').text()).toBe('마실')
  })

  it('방 구독이 NOT_FOUND로 거부되면 찾을 수 없음 화면을 보인다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    roomSub().onError('NOT_FOUND')
    await flushPromises()
    expect(w.find('h1').text()).toBe('대화방을 찾을 수 없어요')
  })

  it('chat-updates 구독이 거부됐으면 연결 안내에 함께 보인다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    useChatStore().updatesError = 'FORBIDDEN'
    await flushPromises()
    expect(w.find('.conn').text()).toContain('대화 목록이 실시간으로 바뀌지 않아요.')
    expect(w.find('.conn').text()).toContain(ERROR_MESSAGES.FORBIDDEN)
  })
})

describe('ChatRoomView 대화 영역 크기', () => {
  const RealResizeObserver = globalThis.ResizeObserver
  let observers
  beforeEach(() => {
    observers = []
    globalThis.ResizeObserver = class {
      constructor(run) {
        this.run = run
        this.observe = vi.fn()
        this.disconnect = vi.fn()
        observers.push(this)
      }
    }
  })
  afterEach(() => {
    globalThis.ResizeObserver = RealResizeObserver
  })

  it('영역이 줄면 맨 아래를 보던 때만 맨 아래에 두고, 위를 보던 때는 그대로 둔다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    const log = w.find('[role="log"]')
    const el = log.element
    let clientHeight = 500
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => 2000 })
    Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => clientHeight })
    const observer = observers.find((o) => o.observe.mock.calls.some(([target]) => target === el))

    el.scrollTop = 1500
    await log.trigger('scroll')
    clientHeight = 400 // 입력창이 늘어 대화 영역이 줄었다
    observer.run()
    expect(el.scrollTop).toBe(2000) // 브라우저는 끝(1600)으로 맞춘다

    el.scrollTop = 300
    await log.trigger('scroll')
    clientHeight = 300
    observer.run()
    expect(el.scrollTop).toBe(300)

    w.unmount()
    wrapper = null
    expect(observer.disconnect).toHaveBeenCalled()
  })

  it('높이가 줄어든 뒤에 도착한 스크롤 이벤트로 맨 아래를 놓치지 않고, 위를 읽던 자리는 여러 번 바뀌어도 그대로다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    const log = w.find('[role="log"]')
    const el = log.element
    let clientHeight = 600
    let top = 1400
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => 2000 })
    Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => clientHeight })
    Object.defineProperty(el, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (v) => {
        top = Math.min(v, 2000 - clientHeight) // 브라우저처럼 끝에서 멈춘다
      },
    })
    const observer = observers.find((o) => o.observe.mock.calls.some(([target]) => target === el))
    observer.run()
    const resizeTo = async (h) => {
      clientHeight = h
      el.scrollTop = top
      await log.trigger('scroll') // 크기 변경을 처리하기 전에 온다
      observer.run()
    }
    for (const h of [250, 600, 250, 600]) {
      await resizeTo(h)
      expect(top).toBe(2000 - h)
    }
    top = 700
    await log.trigger('scroll')
    for (const h of [250, 600, 250, 600]) {
      await resizeTo(h)
      expect(top).toBe(700)
    }
  })

  /** 여백까지 바뀌는 낮은 화면의 경계를 넘는 대화 영역. 내용은 1990px이고 여백은 32px이나 16px이다 */
  async function edgeRoom() {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    const log = w.find('[role="log"]')
    const el = log.element
    Object.defineProperty(el.closest('.chat-room'), 'clientHeight', { configurable: true, value: 330 })
    const s = { client: 246, scroll: 2022, top: 0 }
    const end = () => s.scroll - s.client
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => s.scroll })
    Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => s.client })
    Object.defineProperty(el, 'scrollTop', { configurable: true, get: () => s.top, set: (v) => {
      s.top = Math.min(v, end())
    } })
    const observer = observers.find((o) => o.observe.mock.calls.some(([target]) => target === el))
    observer.run()
    const resize = (client, scroll) => {
      Object.assign(s, { client, scroll })
      s.top = Math.min(s.top, end())
    }
    return { s, end, resize, settle: () => observer.run(), scrolled: () => log.trigger('scroll') }
  }

  it('낮은 화면의 경계를 넘으며 높이가 여러 번 바뀌어도 맨 아래를 지킨다', async () => {
    const { s, end, resize, settle, scrolled } = await edgeRoom()
    s.top = end()
    await scrolled()
    // Chrome은 경계를 넘을 때 위치를 바뀐 높이보다 크게 당기기도 한다. 크기 변경을 처리하기 전에 앞서 옮긴 스크롤 이벤트가 온다
    resize(116, 2006)
    s.top = 1700
    await scrolled()
    settle()
    expect(s.top).toBe(end())
    resize(246, 2022)
    await scrolled()
    settle()
    expect(s.top).toBe(end())
  })

  it('높이가 바뀌는 중이라도 크게 올려 보면 끌어내리지 않는다', async () => {
    const { s, end, resize, settle, scrolled } = await edgeRoom()
    s.top = end()
    await scrolled()
    resize(116, 2006)
    s.top -= 400
    const at = s.top
    await scrolled()
    settle()
    expect(s.top).toBe(at)
  })

  it('조금 올려 보던 자리는 영역이 커져 끝에 닿았다가 다시 줄어도 그대로다', async () => {
    const { s, end, resize, settle, scrolled } = await edgeRoom()
    s.top = end() - 100
    await scrolled()
    resize(446, 2022)
    settle()
    await scrolled() // 끝으로 밀린 이벤트는 다음 프레임에 온다
    const at = s.top
    resize(246, 2022)
    await scrolled()
    settle()
    expect(s.top).toBe(at)
    // 직접 끝까지 내리면 다시 맨 아래를 따라간다
    s.top = end()
    await scrolled()
    resize(116, 2006)
    settle()
    expect(s.top).toBe(end())
  })
})

describe('ChatRoomView 모바일 전체 화면', () => {
  let media
  const realMatchMedia = window.matchMedia

  function mockMedia(matches) {
    const listeners = new Set()
    const mql = {
      matches,
      media: FULLSCREEN_QUERY,
      addEventListener: (_type, fn) => listeners.add(fn),
      removeEventListener: (_type, fn) => listeners.delete(fn),
    }
    window.matchMedia = vi.fn(() => mql)
    return {
      listeners,
      set(v) {
        mql.matches = v
        listeners.forEach((fn) => fn({ matches: v }))
      },
    }
  }

  let header
  let footer
  beforeEach(() => {
    header = document.createElement('header')
    header.className = 'app-header'
    header.innerHTML = '<a href="/">Masil</a>'
    footer = document.createElement('footer')
    footer.className = 'app-footer'
    document.body.prepend(header)
    document.body.append(footer)
  })
  afterEach(() => {
    header.remove()
    footer.remove()
    window.matchMedia = realMatchMedia
  })

  it('화면을 덮는 조건은 좁은 화면과 가로로 눕힌 휴대폰이다', () => {
    // ChatRoomView.vue의 전체 화면 @media와 같아야 한다
    expect(FULLSCREEN_QUERY).toBe('(max-width: 640px), (max-height: 500px)')
  })

  it('화면을 덮는 크기에서 대화방이 열려 있으면 헤더·푸터에 inert를 주고, 폭이 바뀌거나 떠나면 되돌린다', async () => {
    media = mockMedia(true)
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    expect(window.matchMedia).toHaveBeenCalledWith(FULLSCREEN_QUERY)
    expect(header.hasAttribute('inert')).toBe(true)
    expect(footer.hasAttribute('inert')).toBe(true)

    media.set(false)
    expect(header.hasAttribute('inert')).toBe(false)
    expect(footer.hasAttribute('inert')).toBe(false)

    media.set(true)
    expect(header.hasAttribute('inert')).toBe(true)

    w.unmount()
    wrapper = null
    expect(header.hasAttribute('inert')).toBe(false)
    expect(footer.hasAttribute('inert')).toBe(false)
    expect(media.listeners.size).toBe(0)
  })

  it('넓은 화면이거나 찾을 수 없음 화면이면 inert를 주지 않는다', async () => {
    media = mockMedia(false)
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    await mountRoom()
    expect(header.hasAttribute('inert')).toBe(false)
    wrapper.unmount()
    wrapper = null

    media = mockMedia(true)
    vi.mocked(getMessages).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'x'))
    await mountRoom()
    expect(header.hasAttribute('inert')).toBe(false)
  })

  it('원래 inert였던 요소는 떠날 때도 그대로 둔다', async () => {
    media = mockMedia(true)
    footer.setAttribute('inert', '')
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    w.unmount()
    wrapper = null
    expect(footer.hasAttribute('inert')).toBe(true)
    expect(header.hasAttribute('inert')).toBe(false)
  })
})

describe('ChatRoomView 읽음·파일·나가기', () => {
  it('화면이 보일 때 가장 최신 메시지로 읽음을 보내고, 앞으로만 옮긴다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(5), msg(4), msg(3)]))
    await mountRoom({ rooms: [room({ lastReadMessageId: '3', unreadCount: 2 })] })
    expect(markRead).not.toHaveBeenCalled() // 디바운스
    await sleep(450)
    await flushPromises()
    expect(markRead).toHaveBeenCalledTimes(1)
    expect(markRead).toHaveBeenCalledWith('12', '5')
    expect(useChatStore().roomById('12').lastReadMessageId).toBe('5')

    // 이미 읽은 위치 이하이면 보내지 않는다
    roomSub().onMessage(msg(4))
    await sleep(450)
    expect(markRead).toHaveBeenCalledTimes(1)

    // 숨겨진 동안 온 메시지는 화면이 다시 보일 때 읽는다
    visibility = 'hidden'
    roomSub().onMessage(msg(6))
    await sleep(450)
    expect(markRead).toHaveBeenCalledTimes(1)
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await sleep(450)
    await flushPromises()
    expect(markRead).toHaveBeenCalledTimes(2)
    expect(markRead).toHaveBeenLastCalledWith('12', '6')
  })

  it('늦게 도착한 읽음 응답이 그사이 온 더 새 방 정보를 덮어쓰지 않는다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(5), msg(4)]))
    let resolveRead
    vi.mocked(markRead).mockImplementationOnce(() => new Promise((r) => (resolveRead = r)))
    await mountRoom({ rooms: [room({ lastMessage: { messageId: '5' }, lastReadMessageId: '3', unreadCount: 2 })] })
    await sleep(450)
    expect(markRead).toHaveBeenCalledWith('12', '5')

    const chat = useChatStore()
    chat.upsertRoom(room({ lastMessage: { messageId: '6' }, lastReadMessageId: '3', unreadCount: 3 }))
    resolveRead(room({ lastMessage: { messageId: '5' }, lastReadMessageId: '5', unreadCount: 0 }))
    await flushPromises()
    expect(chat.roomById('12').lastMessage.messageId).toBe('6')
    expect(chat.roomById('12').unreadCount).toBe(3)
  })

  it('서버 읽음 위치가 더 앞이면 보내지 않는다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(5)]))
    await mountRoom({ rooms: [room({ lastReadMessageId: '9' })] })
    await sleep(450)
    expect(markRead).not.toHaveBeenCalled()
  })

  it('사진은 blob URL로 보여 주고 화면을 떠나면 URL을 해제한다', async () => {
    vi.mocked(downloadBlob).mockResolvedValue(new Blob(['png']))
    vi.mocked(getMessages).mockResolvedValueOnce(
      page([msg(1, { messageType: 'IMAGE', content: null, file: { fileId: '55', originalName: '골목.png', contentType: 'image/png', fileSize: 10 } })]),
    )
    const w = await mountRoom()
    expect(downloadBlob).toHaveBeenCalledWith('55', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    const img = w.find('img')
    expect(img.attributes('src')).toBe('blob:test-1')
    expect(img.attributes('alt')).toBe('골목.png')
    expect(w.find('a[target="_blank"]').attributes('href')).toBe('blob:test-1')

    w.unmount()
    wrapper = null
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-1')
  })

  it('사진을 못 받으면 대체 문구를 보인다', async () => {
    vi.mocked(downloadBlob).mockRejectedValue(new ApiError(404, 'FILE_NOT_FOUND', 'x'))
    vi.mocked(getMessages).mockResolvedValueOnce(
      page([msg(1, { messageType: 'IMAGE', content: null, file: { fileId: '55', originalName: '골목.png' } })]),
    )
    const w = await mountRoom()
    expect(w.find('img').exists()).toBe(false)
    expect(w.text()).toContain('사진을 불러오지 못했어요.')
  })

  it('파일은 이름과 크기를 보이고, 누르면 blob으로 받아 저장한다. URL은 화면을 떠나도 60초 뒤에 해제한다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      vi.mocked(downloadBlob).mockResolvedValue(new Blob(['pdf']))
      vi.mocked(getMessages).mockResolvedValueOnce(
        page([msg(1, { messageType: 'FILE', content: null, file: { fileId: '56', originalName: '지도.pdf', contentType: 'application/pdf', fileSize: 2048 } })]),
      )
      const clicks = []
      const spy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
        clicks.push({ href: this.href, download: this.download })
      })
      const w = await mountRoom()
      const button = w.find('.chat-file__button')
      expect(button.text()).toContain('지도.pdf')
      expect(button.text()).toContain('2KB')
      await button.trigger('click')
      await flushPromises()
      expect(clicks).toEqual([{ href: 'blob:test-1', download: '지도.pdf' }])
      vi.advanceTimersByTime(30000)
      await button.trigger('click') // 다시 받아도 앞선 저장을 끊지 않는다
      await flushPromises()
      expect(clicks).toHaveLength(2)
      w.unmount()
      wrapper = null
      vi.advanceTimersByTime(29999)
      expect(URL.revokeObjectURL).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(vi.mocked(URL.revokeObjectURL).mock.calls).toEqual([['blob:test-1']])
      vi.advanceTimersByTime(30000)
      expect(vi.mocked(URL.revokeObjectURL).mock.calls).toEqual([['blob:test-1'], ['blob:test-2']])
      spy.mockRestore()
    } finally {
      vi.useRealTimers()
    }
  })

  it('대화방 나가기: 확인하면 나가고 목록으로 간다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    await w.findAll('button').find((b) => b.text() === '대화방 나가기').trigger('click')
    await flushPromises()
    const dialog = w.find('dialog')
    expect(dialog.text()).toContain('대화방을 나갈까요?')
    await dialog.findAll('button').find((b) => b.text() === '나가기').trigger('click')
    await flushPromises()
    expect(leaveRoom).toHaveBeenCalledWith('12')
    expect(router.currentRoute.value.path).toBe('/chat')
    expect(useChatStore().roomById('12')).toBeNull()
  })
})

describe('ChatRoomView 나가는 중에 옮겼을 때', () => {
  const MEMBER = { userId: '7', nickname: '나', provider: 'KAKAO' }
  const button = (w, text) => w.findAll('button').find((b) => b.text() === text)
  const dialogOf = (w) => w.findAll('dialog').find((d) => d.text().includes('대화방을 나갈까요?'))
  async function openLeave(w) {
    await button(w, '대화방 나가기').trigger('click')
    await flushPromises()
  }
  const confirmLeave = (w) => dialogOf(w).findAll('button').find((b) => b.text() === '나가기').trigger('click')

  /** 12번 방에 글을 쓰다 나가기를 누르고, 응답이 오기 전에 to로 옮긴다 */
  async function leaveThenGo(to) {
    let answer
    vi.mocked(getMessages).mockResolvedValue(page([msg(1)]))
    vi.mocked(leaveRoom).mockImplementationOnce(
      () => new Promise((resolve, reject) => (answer = { ok: () => resolve(null), fail: () => reject(new ApiError(500, 'INTERNAL_ERROR', 'x')) })),
    )
    const w = await mountRoom({ rooms: [room(), room({ roomId: '13' })] })
    await w.find('textarea').setValue('쓰던 글')
    await openLeave(w)
    await confirmLeave(w)
    await router.push(to)
    await flushPromises()
    return { w, answer }
  }

  it('다른 방은 그대로 두고, 나간 방은 목록과 초안에서 지운다', async () => {
    const { w, answer } = await leaveThenGo('/chat/13')
    expect(dialogOf(w).element.open).toBe(false) // 옮겨 간 방의 나가기 창으로 보이면 안 된다
    await w.find('textarea').setValue('13번 방 글')
    await openLeave(w)
    answer.ok()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat/13')
    expect(dialogOf(w).element.open).toBe(true) // 13번 방에서 새로 연 창
    const chat = useChatStore()
    expect(chat.roomById('12')).toBeNull()
    expect(chat.roomById('13')).not.toBeNull()
    expect(chat.draftOf('7', '12')).toBe('')
    // 13번 방은 나간 방이 아니므로 쓰던 글이 남는다
    await router.push('/chat')
    await flushPromises()
    expect(chat.draftOf('7', '13')).toBe('13번 방 글')
  })

  it('다른 화면으로 옮겼으면 채팅 목록으로 끌고 가지 않는다', async () => {
    const { answer } = await leaveThenGo('/login')
    answer.ok()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/login')
    expect(useChatStore().roomById('12')).toBeNull()
    expect(useChatStore().draftOf('7', '12')).toBe('')
  })

  it('실패해도 옮겨 간 방의 나가기 창에 앞 방의 오류를 보이지 않는다', async () => {
    const { w, answer } = await leaveThenGo('/chat/13')
    await openLeave(w)
    answer.fail()
    await flushPromises()
    expect(dialogOf(w).find('[role="alert"]').exists()).toBe(false)
    expect(useChatStore().roomById('12')).not.toBeNull()
    await confirmLeave(w)
    await flushPromises()
    expect(leaveRoom).toHaveBeenLastCalledWith('13')
    expect(router.currentRoute.value.path).toBe('/chat')
  })

  it('옮겼다가 그 방으로 돌아와 있으면 목록으로 보낸다', async () => {
    const { answer } = await leaveThenGo('/chat/13')
    await router.push('/chat/12')
    await flushPromises()
    answer.ok()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat')
  })

  /** 다음 화면의 파일을 받는 중에 멈춘 이동. finish(false)면 받지 못해 이 화면에 남는다 */
  function holdLeaving(path) {
    let finish
    router.beforeResolve((to) => (to.path === path ? new Promise((r) => (finish = r)) : true))
    return { leaving: router.push(path), finish: (ok) => finish(ok) }
  }

  it('다음 화면을 받는 동안에도 목록으로 끌고 가지 않고, 받지 못해 남으면 나간 대화방으로 안내한다', async () => {
    const { w, answer } = await leaveThenGo('/chat/12')
    const { leaving, finish } = holdLeaving('/login')
    await flushPromises()
    answer.ok()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat/12')
    expect(useChatStore().roomById('12')).toBeNull()
    finish(false)
    await leaving
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat/12')
    expect(w.find('h1').text()).toBe('대화방을 찾을 수 없어요')
    expect(useChatStore().draftOf('7', '12')).toBe('')
  })

  it('받지 못해 남은 뒤 다시 나가면 목록으로 간다', async () => {
    const { w, answer } = await leaveThenGo('/chat/12')
    const { leaving, finish } = holdLeaving('/login')
    await flushPromises()
    answer.fail()
    await flushPromises()
    finish(false)
    await leaving
    expect(dialogOf(w).find('[role="alert"]').exists()).toBe(true)
    await confirmLeave(w)
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat')
  })

  it('확인 창에서 머무르기로 했으면 하던 나가기가 이어진다', async () => {
    const { w, answer } = await leaveThenGo('/chat/12')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    useAuthStore().user = null // 로그아웃된 채 쓰던 글이 있으면 묻는다
    await flushPromises()
    await router.push('/login')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(w.find('h1').text()).not.toBe('대화방을 찾을 수 없어요')
    useAuthStore().user = { ...MEMBER }
    await flushPromises()
    answer.ok()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat')
    confirm.mockRestore()
  })

  it.each([
    ['누르기 전', false],
    ['기다리는 중', true],
  ])('나가기를 %s 로그아웃하면 확인 창을 닫고, 늦은 오류를 보이지 않는다', async (_name, sent) => {
    vi.mocked(getMessages).mockResolvedValue(page([msg(1)]))
    let fail
    vi.mocked(leaveRoom).mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)))
    const w = await mountRoom()
    await openLeave(w)
    if (sent) await confirmLeave(w)
    useAuthStore().user = null
    await flushPromises()
    expect(dialogOf(w).element.open).toBe(false)
    if (!sent) return
    fail(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await flushPromises()
    useAuthStore().user = { ...MEMBER }
    await flushPromises()
    await openLeave(w)
    expect(dialogOf(w).find('[role="alert"]').exists()).toBe(false)
  })

  it('그사이 로그아웃했으면 옮기지 않고, 창을 닫고 나간 대화방으로 안내한다', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { w, answer } = await leaveThenGo('/chat/12') // 같은 주소라 옮기지 않는다
    useAuthStore().user = null
    await flushPromises()
    answer.ok()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/chat/12')
    expect(w.find('h1').text()).toBe('대화방을 찾을 수 없어요')
    expect(dialogOf(w)).toBeUndefined()
    // 나간 방에 쓰던 글 때문에 붙잡지 않는다
    await router.push('/login')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(confirm).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('그사이 회원이 바뀌었으면 새 회원의 목록에서 지우지 않는다', async () => {
    const { answer } = await leaveThenGo('/chat')
    useAuthStore().user = { ...MEMBER, userId: '9' }
    useChatStore().upsertRoom(room())
    answer.ok()
    await flushPromises()
    expect(useChatStore().roomById('12')).not.toBeNull()
  })
})

describe('ChatRoomView 대화 요약', () => {
  const summary = (extra = {}) => ({
    summary: '토요일에 만나기로 했어요.',
    decisions: ['토요일 10시에 만나요'],
    openQuestions: ['점심은 어디서 먹나요?'],
    messageCount: 42,
    hasOlder: false,
    createdAt: '2026-12-22T09:05:00',
    ...extra,
  })
  const summaryDialog = (w) => w.find('.summary-dialog')
  const button = (w, text) => w.findAll('button').find((b) => b.text() === text)
  function deferred() {
    let resolve
    let reject
    const promise = new Promise((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  async function openSummary(options) {
    const w = await mountRoom(options)
    button(w, '대화 요약').element.focus()
    await button(w, '대화 요약').trigger('click')
    await flushPromises()
    return w
  }

  async function start(w) {
    await button(w, '요약하기').trigger('click')
    await flushPromises()
  }

  it('먼저 안내를 보이고, "요약하기"를 누르기 전에는 요청하지 않는다', async () => {
    const w = await openSummary()
    const dialog = summaryDialog(w)
    expect(dialog.element.open).toBe(true)
    for (const text of ['최대 300개', '외부 AI 서비스로 전송', '닉네임은 가려서', '전화번호', '사진과 파일', '하루 10번']) {
      expect(dialog.text()).toContain(text)
    }
    expect(dialog.text()).not.toMatch(/Anthropic|Claude/)
    expect(document.activeElement.textContent.trim()).toBe('닫기')
    expect(summarizeRoom).not.toHaveBeenCalled()

    await button(w, '닫기').trigger('click')
    expect(dialog.element.open).toBe(false)
    expect(document.activeElement.textContent.trim()).toBe('대화 요약')
    expect(summarizeRoom).not.toHaveBeenCalled()
  })

  it('읽기 전용 그룹 방에서도 쓸 수 있다', async () => {
    vi.mocked(summarizeRoom).mockResolvedValue(summary())
    const w = await openSummary({ rooms: [room({ roomType: 'GROUP', title: '투어', readOnly: true, otherUser: null })] })
    await start(w)
    expect(w.find('.summary-result').exists()).toBe(true)
  })

  it('연달아 눌러도 한 번만 요청하고, 진행과 결과를 보인다', async () => {
    const d = deferred()
    vi.mocked(summarizeRoom).mockReturnValueOnce(d.promise)
    const w = await openSummary()
    const go = button(w, '요약하기').element
    go.click()
    go.click()
    await flushPromises()
    expect(summarizeRoom).toHaveBeenCalledTimes(1)
    expect(summarizeRoom).toHaveBeenCalledWith('12', { signal: expect.any(AbortSignal) })
    const status = summaryDialog(w).find('.summary-dialog__status')
    expect(status.attributes('role')).toBe('status')
    expect(status.text()).toContain('요약하고 있어요')
    expect(document.activeElement.textContent.trim()).toBe('닫기')

    d.resolve(summary({ summary: '<b>굵게</b>', hasOlder: true }))
    await flushPromises()
    const result = w.find('.summary-result')
    expect(result.find('.summary-result__text').text()).toBe('<b>굵게</b>')
    expect(result.findAll('h3').map((h) => h.text())).toEqual(['정해진 것', '아직 답이 없는 질문'])
    expect(result.text()).toContain('토요일 10시에 만나요')
    expect(result.text()).toContain('메시지 42개를 요약했어요')
    expect(result.text()).toContain('최근 메시지만 요약했어요')
    expect(result.text()).toContain('2026.12.22 09:05')
    expect(result.text()).toContain('AI가 만들어 틀릴 수 있어요')
    expect(status.text()).toBe('요약을 마쳤어요.')
    expect(document.activeElement).toBe(w.find('.summary-dialog__content').element)
  })

  it('항목이 없는 제목은 숨기고, 다시 요약할 수 있다', async () => {
    vi.mocked(summarizeRoom)
      .mockResolvedValueOnce(summary({ decisions: [], openQuestions: [] }))
      .mockResolvedValueOnce(summary({ summary: '새 요약' }))
    const w = await openSummary()
    await start(w)
    expect(w.findAll('.summary-result h3')).toHaveLength(0)
    expect(w.find('.summary-result').text()).not.toContain('최근 메시지만')
    await button(w, '다시 요약하기').trigger('click')
    await flushPromises()
    expect(summarizeRoom).toHaveBeenCalledTimes(2)
    expect(w.find('.summary-result__text').text()).toBe('새 요약')
  })

  it('요약할 글이 없으면 빈 대화로 안내한다', async () => {
    vi.mocked(summarizeRoom).mockResolvedValueOnce(
      summary({ summary: null, decisions: [], openQuestions: [], messageCount: 0 }),
    )
    const w = await openSummary()
    await start(w)
    expect(w.find('.summary-empty').text()).toBe('요약할 대화가 없어요.')
    expect(w.find('.summary-result').exists()).toBe(false)
  })

  it('최근 메시지가 사진·파일뿐이면 대화가 없다고 하지 않는다', async () => {
    vi.mocked(summarizeRoom).mockResolvedValueOnce(
      summary({ summary: null, decisions: [], openQuestions: [], messageCount: 0, hasOlder: true }),
    )
    const w = await openSummary()
    await start(w)
    expect(w.find('.summary-empty').text()).toContain('사진이나 파일뿐')
  })

  it.each([
    [429, 'CHAT_SUMMARY_LIMITED', '지금 다른 요약을 만들고 있어요.'],
    [503, 'CHAT_SUMMARY_UNAVAILABLE', ERROR_MESSAGES.CHAT_SUMMARY_UNAVAILABLE],
  ])('오류 %i %s는 문구와 다시 시도 버튼을 보인다', async (status, code, text) => {
    vi.mocked(summarizeRoom)
      .mockRejectedValueOnce(new ApiError(status, code, 'x'))
      .mockResolvedValueOnce(summary())
    const w = await openSummary()
    await start(w)
    expect(ERROR_MESSAGES[code]).toBeTruthy()
    expect(summaryDialog(w).find('[role="alert"]').text()).toContain(text)
    await button(w, '다시 시도').trigger('click')
    await flushPromises()
    expect(summaryDialog(w).find('[role="alert"]').exists()).toBe(false)
    expect(w.find('.summary-result').exists()).toBe(true)
  })

  it('404면 찾을 수 없음 화면을 보인다', async () => {
    vi.mocked(summarizeRoom).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'x'))
    const w = await openSummary()
    await start(w)
    expect(w.find('h1').text()).toBe('대화방을 찾을 수 없어요')
    expect(summaryDialog(w).exists()).toBe(false)
  })

  it('닫으면 요청을 취소하고, 늦게 온 응답을 버린다', async () => {
    const d = deferred()
    vi.mocked(summarizeRoom).mockReturnValueOnce(d.promise)
    const w = await openSummary()
    await start(w)
    await summaryDialog(w).trigger('cancel') // Esc
    expect(summaryDialog(w).element.open).toBe(false)
    expect(vi.mocked(summarizeRoom).mock.calls[0][1].signal.aborted).toBe(true)

    await button(w, '대화 요약').trigger('click')
    d.resolve(summary())
    await flushPromises()
    expect(w.find('.summary-result').exists()).toBe(false)
    expect(w.find('.summary-intro').exists()).toBe(true)
  })

  it('방이 바뀌면 대화상자를 닫고, 앞 방의 늦은 응답(결과·404)을 버린다', async () => {
    const first = deferred()
    const second = deferred()
    vi.mocked(summarizeRoom).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const w = await openSummary({ rooms: [room(), room({ roomId: '13' }), room({ roomId: '14' })] })
    await start(w)
    await router.push('/chat/13')
    await flushPromises()
    expect(summaryDialog(w).element.open).toBe(false)

    await button(w, '대화 요약').trigger('click')
    await start(w)
    expect(summarizeRoom).toHaveBeenLastCalledWith('13', expect.anything())
    first.resolve(summary({ summary: '12번 방 요약' }))
    await flushPromises()
    expect(w.text()).not.toContain('12번 방 요약')
    expect(w.find('.summary-dialog__status').text()).toContain('요약하고 있어요')

    await router.push('/chat/14')
    second.reject(new ApiError(404, 'NOT_FOUND', 'x'))
    await flushPromises()
    expect(w.find('h1').text()).toBe('마실')
  })
})

describe('ChatRoomView 전달 여부를 확인하는 동안', () => {
  const mine = (id, content) => msg(id, { senderId: '7', senderNickname: '나', content })
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
  afterEach(() => vi.useRealTimers())

  /** 글을 보냈는데 답이 없어 되돌아온 뒤, 다시 연결돼 대화를 읽기 시작한 상태 */
  async function checking() {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    const ta = w.find('textarea')
    await ta.setValue('한 번만')
    await ta.trigger('keydown', { key: 'Enter' })
    await vi.advanceTimersByTimeAsync(5000)
    let respond
    let reject
    vi.mocked(getMessages).mockReturnValueOnce(new Promise((a, b) => ([respond, reject] = [a, b])))
    chatSocket.state.value = 'connected'
    roomSub().onSubscribed()
    await flushPromises()
    const settle = async (fn, value) => {
      fn(value)
      await flushPromises()
    }
    return { w, ta, done: (list) => settle(respond, page(list)), fail: () => settle(reject, new ApiError(0, 'TIMEOUT', 'x')) }
  }
  const blocked = (w) => w.find('.composer__send').attributes('aria-disabled') === 'true'
  const alert = (w) => w.find('.chat-room__alert')

  it('읽기가 끝날 때까지 막고 이유를 보이며, 이미 전달됐으면 글을 지운다', async () => {
    const { w, ta, done } = await checking()
    expect(blocked(w)).toBe(true)
    expect(w.find('.composer__attach').attributes('aria-disabled')).toBe('true')
    expect(w.find('.composer__reason').text()).toContain('확인하고 있어요')
    await ta.trigger('keydown', { key: 'Enter' })
    await w.find('form').trigger('submit')
    expect(chatSocket.publish).toHaveBeenCalledTimes(1)
    await done([mine(2, '한 번만'), msg(1)])
    expect(ta.element.value).toBe('')
    expect(alert(w).exists()).toBe(false)
    expect(w.find('.composer__reason').exists()).toBe(false)
  })

  it('대화에 없으면 풀고, 다시 보낼 수 있다고 알린다', async () => {
    const { w, ta, done } = await checking()
    await done([msg(1)])
    expect(blocked(w)).toBe(false)
    expect(alert(w).text()).toContain('대화에 없어요')
    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).toHaveBeenCalledTimes(2)
    expect(alert(w).exists()).toBe(false)
  })

  it.each([
    ['실패하면', ({ fail }) => fail()],
    ['오래 걸리면', () => vi.advanceTimersByTimeAsync(10000)],
  ])('읽기가 %s 풀되 두 번 보일 수 있다고 알리고, 다음에 다시 연결되면 또 확인한다', async (_, end) => {
    const ctx = await checking()
    const { w, ta } = ctx
    await end(ctx)
    await flushPromises()
    expect(blocked(w)).toBe(false)
    expect(alert(w).text()).toContain('두 번')
    vi.mocked(getMessages).mockReturnValueOnce(new Promise(() => {}))
    roomSub().onSubscribed()
    await flushPromises()
    expect(blocked(w)).toBe(true)
    roomSub().onMessage(mine(2, '한 번만'))
    await flushPromises()
    expect(w.find('.composer__reason').exists()).toBe(false)
    expect(ta.element.value).toBe('')
  })

  it('되돌아온 글을 지웠거나 확인할 글이 없으면 연결되는 대로 보낼 수 있다', async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(1)]))
    const w = await mountRoom()
    vi.mocked(getMessages).mockReturnValue(new Promise(() => {}))
    await w.find('textarea').setValue('초안')
    chatSocket.state.value = 'reconnecting'
    await flushPromises()
    chatSocket.state.value = 'connected'
    roomSub().onSubscribed()
    await flushPromises()
    expect(blocked(w)).toBe(false)
  })

  it('나갈 때는 되돌아온 글이거나 그것을 고친 글일 때만 묻는다', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { ta, done } = await checking()
    await done([msg(1)])
    await router.push('/chat')
    expect(confirm).toHaveBeenCalledTimes(1)
    await ta.setValue('한 번만요')
    await router.push('/chat')
    expect(confirm).toHaveBeenCalledTimes(2)
    await ta.setValue('내일 뵐게요')
    await router.push('/chat')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe('/chat')
    confirm.mockRestore()
  })
})

describe('ChatRoomView 로그아웃', () => {
  it('로그인 안내로 바꾸고 내 메시지는 내 쪽에 두며, 다시 로그인하면 방을 다시 구독한다', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    vi.mocked(getMessages).mockResolvedValueOnce(page([msg(2, { senderId: '7', content: '내 글' }), msg(1)]))
    const w = await mountRoom()
    const auth = useAuthStore()
    await w.find('textarea').setValue('쓰던 글')
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
    await auth.logout()
    useChatStore().setUser(null)
    chatSocket.state.value = 'offline'
    await flushPromises()
    expect(w.find('h1').text()).toBe('마실')
    expect(w.findAll('.msg--mine')).toHaveLength(1)
    expect(w.text()).not.toContain('다시 연결')
    expect(w.find('.signed-out').text()).toContain('로그아웃')
    expect(w.find('.signed-out a').attributes('href')).toBe('/login?redirect=/chat/12')
    expect(w.find('.composer__reason').text()).toContain('로그인')
    expect(w.find('.composer__send').attributes('aria-disabled')).toBe('true')
    expect(w.find('textarea').element.value).toBe('쓰던 글')
    await router.push('/chat')
    expect(confirm).toHaveBeenCalledTimes(1) // 로그인하러 가면 쓰던 글이 사라진다
    expect(roomSub()).toBeUndefined()

    vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok2'))
    vi.mocked(getMe).mockResolvedValue({ userId: '7', nickname: '나', provider: 'KAKAO' })
    await w.findAll('.signed-out button').find((b) => b.text() === '로그인 다시 확인').trigger('click')
    chatSocket.state.value = 'connected'
    await flushPromises()
    expect(roomSub()).toBeDefined()
    expect(errorSub()).toBeDefined()
    expect(w.find('.signed-out').exists()).toBe(false)
    expect(w.find('textarea').element.value).toBe('쓰던 글')
    await w.find('textarea').trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).toHaveBeenCalledTimes(1)
    confirm.mockRestore()
  })
})

describe('ChatRoomView 방별 초안', () => {
  let confirm
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(getMessages).mockResolvedValue(page([msg(1)]))
  })
  afterEach(() => {
    vi.useRealTimers()
    confirm.mockRestore()
  })
  const open = () => mountRoom({ rooms: [room(), room({ roomId: '13' })] })
  const go = async (to) => {
    await router.push(to)
    await flushPromises()
  }
  const value = (w) => w.find('textarea').element.value

  it('다른 방이나 목록에 다녀와도 방마다 쓰던 글이 남고, 묻지 않는다', async () => {
    const w = await open()
    await w.find('textarea').setValue('열두 번 글')
    await go('/chat/13')
    expect(value(w)).toBe('')
    await w.find('textarea').setValue('열세 번 글')
    await go('/chat')
    await go('/chat/12')
    expect(value(w)).toBe('열두 번 글')
    await go('/chat/13')
    expect(value(w)).toBe('열세 번 글')
    await w.find('textarea').setValue('')
    await go('/chat/12')
    await go('/chat/13')
    expect(value(w)).toBe('')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('이동을 확인한 뒤 화면이 바뀌기 전까지 쓴 글도 남긴다', async () => {
    const w = await open()
    await w.find('textarea').setValue('쓰던')
    let pass
    const off = router.beforeResolve(() => new Promise((r) => (pass = () => r(true))))
    const moving = router.push('/chat')
    await flushPromises()
    await w.find('textarea').setValue('쓰던 글 더')
    pass()
    await moving
    off()
    await flushPromises()
    await go('/chat/12')
    expect(value(w)).toBe('쓰던 글 더')
  })

  it('전달됐는지 모르는 글은 묻고 나간 뒤 남기지 않는다', async () => {
    const w = await open()
    await w.find('textarea').setValue('보낸 글')
    await w.find('textarea').trigger('keydown', { key: 'Enter' })
    await vi.advanceTimersByTimeAsync(5000)
    expect(value(w)).toBe('보낸 글')
    await go('/chat')
    expect(confirm).toHaveBeenCalledTimes(1)
    await go('/chat/12')
    expect(value(w)).toBe('')
  })

  it('대화방을 나가면 초안도 지운다', async () => {
    const w = await open()
    await w.find('textarea').setValue('쓰던 글')
    await w.findAll('button').find((b) => b.text() === '대화방 나가기').trigger('click')
    await w.findAll('dialog button').find((b) => b.text() === '나가기').trigger('click')
    await flushPromises()
    await go('/chat/12')
    expect(value(w)).toBe('')
  })

  it('다른 회원에게는 보이지 않고, 로그아웃된 채 떠나면 남기지 않는다', async () => {
    const w = await open()
    const auth = useAuthStore()
    await w.find('textarea').setValue('나만 볼 글')
    await go('/chat')
    auth.user = { userId: '9', nickname: '이웃', provider: 'KAKAO' }
    await go('/chat/12')
    expect(value(w)).toBe('')
    await w.find('textarea').setValue('이웃 글')
    auth.user = null
    await flushPromises()
    expect(value(w)).toBe('이웃 글')
    await go('/chat')
    expect(confirm).toHaveBeenCalledTimes(1)
    auth.user = { userId: '9', nickname: '이웃', provider: 'KAKAO' }
    await go('/chat/12')
    expect(value(w)).toBe('')
  })
})
