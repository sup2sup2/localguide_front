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

  it('글자 수는 보낼 때처럼 양 끝 공백을 빼고 센다', async () => {
    const { w, ta, send } = await ready()
    await ta.setValue(`${'가'.repeat(1000)}\n  `)
    expect(w.find('.composer__count').text()).toBe('남은 글자 0')
    expect(send().attributes('aria-disabled')).toBeUndefined()
    await ta.trigger('keydown', { key: 'Enter' })
    expect(chatSocket.publish).toHaveBeenCalledWith('/pub/chat/messages', expect.objectContaining({ content: '가'.repeat(1000) }))
  })

  it.each(['CHAT_ROOM_READ_ONLY', 'CHAT_PARTNER_LEFT'])('/user/queue/errors로 온 오류(%s)를 alert로 보이고 쓴 글을 되돌린다', async (code) => {
    const { w, ta } = await ready()
    await ta.setValue('안녕')
    await ta.trigger('keydown', { key: 'Enter' })
    errorSub().onMessage({ success: false, code, message: 'x', data: null })
    await flushPromises()
    expect(ERROR_MESSAGES[code]).toBeTruthy()
    expect(w.find('[role="alert"]').text()).toBe(ERROR_MESSAGES[code])
    expect(ta.element.value).toBe('안녕')
    expect(w.find('.composer__send').text()).toBe('보내기')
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

  it('파일은 이름과 크기를 보이고, 누르면 blob으로 받아 저장한 뒤 URL을 해제한다', async () => {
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
      vi.advanceTimersByTime(1000)
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-1')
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
    for (const text of ['최대 300개', 'SSAFY GMS', 'Google Gemini', '닉네임은 가려서', '전화번호', '사진과 파일', '하루 10번']) {
      expect(dialog.text()).toContain(text)
    }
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
    [429, 'CHAT_SUMMARY_LIMITED'],
    [503, 'CHAT_SUMMARY_UNAVAILABLE'],
  ])('오류 %i %s는 문구와 다시 시도 버튼을 보인다', async (status, code) => {
    vi.mocked(summarizeRoom)
      .mockRejectedValueOnce(new ApiError(status, code, 'x'))
      .mockResolvedValueOnce(summary())
    const w = await openSummary()
    await start(w)
    expect(ERROR_MESSAGES[code]).toBeTruthy()
    expect(summaryDialog(w).find('[role="alert"]').text()).toContain(ERROR_MESSAGES[code])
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
