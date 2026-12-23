import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Client } from '@stomp/stompjs'
import { createChatSocket } from './stomp'

// @stomp/stompjs Client 흉내. 테스트가 연결·끊김·ERROR를 직접 일으킨다.
const instances = []
class FakeClient {
  constructor(conf) {
    Object.assign(this, conf)
    this.active = false
    this.connected = false
    this.subs = []
    this.published = []
    this.deactivated = 0
    this.forced = false
    this.ready = null
    instances.push(this)
  }

  activate() {
    this.active = true
    this.ready = (async () => {
      await this.beforeConnect?.(this)
    })()
  }

  deactivate({ force = false } = {}) {
    this.forced = force
    this.active = false
    this.connected = false
    this.deactivated += 1
    return Promise.resolve()
  }

  subscribe(destination, callback, headers) {
    const sub = { destination, callback, headers, unsubscribe: vi.fn() }
    this.subs.push(sub)
    return sub
  }

  publish(params) {
    this.published.push(params)
  }

  // 테스트 조작
  open() {
    this.connected = true
    this.onConnect?.({})
  }

  close(code = 1006) {
    this.connected = false
    this.onWebSocketClose?.({ code })
  }

  error(headers) {
    this.onStompError?.({ headers })
  }
}

let token
let tokenListeners
let socket

function setup(opts = {}) {
  instances.length = 0
  token = 'tok-1'
  tokenListeners = new Set()
  const refresh = vi.fn(async () => {
    token = 'tok-2'
  })
  socket = createChatSocket({
    ClientClass: FakeClient,
    getToken: () => token,
    refresh,
    watchToken: (fn) => {
      tokenListeners.add(fn)
      return () => tokenListeners.delete(fn)
    },
    brokerUrl: () => 'ws://test/ws-stomp',
    baseDelay: 100,
    maxDelay: 1000,
    maxAttempts: 3,
    stableMs: 5000,
    ...opts,
  })
  return { socket, refresh }
}

const last = () => instances.at(-1)

async function startAndOpen() {
  socket.start()
  await last().ready
  last().open()
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  socket?.dispose()
  socket = null
  vi.useRealTimers()
})

describe('chatSocket 연결', () => {
  it('CONNECT 헤더에 최신 토큰을 넣고, 자동 재연결은 끄고 heart-beat를 양방향 10초로 켠다', async () => {
    setup()
    expect(socket.state.value).toBe('offline')
    socket.start()
    expect(socket.state.value).toBe('connecting')
    await last().ready

    const c = last()
    expect(c.brokerURL).toBe('ws://test/ws-stomp')
    expect(c.connectHeaders).toEqual({ Authorization: 'Bearer tok-1' })
    expect(c.reconnectDelay).toBe(0)
    expect(c.heartbeatIncoming).toBe(10000)
    expect(c.heartbeatOutgoing).toBe(10000)
    // 뒤에 있는 탭의 타이머가 느려져도 서버가 끊지 않게 하고, 죽은 연결은 닫힘 응답을 기다리지 않는다
    expect(c.heartbeatStrategy).toBe('worker')
    expect(c.discardWebsocketOnCommFailure).toBe(true)

    c.open()
    expect(socket.state.value).toBe('connected')
  })

  it('연결할 때마다 그 시점의 토큰을 쓴다', async () => {
    setup()
    await startAndOpen()
    token = 'tok-9' // 다른 요청의 refresh로 토큰이 바뀜
    last().close(1006)
    await vi.advanceTimersByTimeAsync(100)
    await last().ready
    expect(instances).toHaveLength(2)
    expect(last().connectHeaders).toEqual({ Authorization: 'Bearer tok-9' })
  })

  it('토큰이 없으면 refresh한 뒤 연결한다', async () => {
    const { refresh } = setup()
    token = null
    socket.start()
    await last().ready
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(last().connectHeaders).toEqual({ Authorization: 'Bearer tok-2' })
  })

  it('refresh가 401이면 연결하지 않고 다시 시도하지도 않는다', async () => {
    const { refresh } = setup()
    token = null
    refresh.mockRejectedValue(Object.assign(new Error('x'), { status: 401 }))
    socket.start()
    await last().ready
    expect(last().active).toBe(false)
    expect(last().connectHeaders).toBeUndefined()
    expect(socket.state.value).toBe('offline')
    await vi.advanceTimersByTimeAsync(60000)
    expect(instances).toHaveLength(1)
  })

  it('1008로 닫히면 refresh 뒤 새 토큰으로 바로 재연결하고 구독을 되살린다', async () => {
    const { refresh } = setup()
    const onMessage = vi.fn()
    const onSubscribed = vi.fn()
    socket.subscribe('/sub/chat/rooms/12', onMessage, { onSubscribed })
    await startAndOpen()
    expect(last().subs.map((s) => s.destination)).toEqual(['/sub/chat/rooms/12'])
    expect(onSubscribed).toHaveBeenCalledTimes(1)

    last().close(1008)
    expect(socket.state.value).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(0)
    expect(instances).toHaveLength(2)
    await last().ready
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(last().connectHeaders).toEqual({ Authorization: 'Bearer tok-2' })

    last().open()
    expect(socket.state.value).toBe('connected')
    const sub = last().subs[0]
    expect(sub.destination).toBe('/sub/chat/rooms/12')
    expect(onSubscribed).toHaveBeenCalledTimes(2)

    sub.callback({ body: JSON.stringify({ messageId: '1', content: '안녕' }) })
    expect(onMessage).toHaveBeenCalledWith({ messageId: '1', content: '안녕' })
  })

  it('ERROR UNAUTHORIZED 뒤 끊기면 refresh 후 재연결한다', async () => {
    const { refresh } = setup()
    await startAndOpen()
    last().error({ message: 'UNAUTHORIZED' })
    last().close(1002)
    await vi.advanceTimersByTimeAsync(0)
    await last().ready
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(last().connectHeaders).toEqual({ Authorization: 'Bearer tok-2' })
  })

  it('로그아웃(토큰 없음)하면 끊고 재연결하지 않는다', async () => {
    setup()
    await startAndOpen()
    const c = last()
    tokenListeners.forEach((fn) => fn(null))
    expect(socket.state.value).toBe('offline')
    expect(c.deactivated).toBe(1)

    c.close(1000) // 옛 Client의 닫힘 알림은 무시한다
    await vi.advanceTimersByTimeAsync(60000)
    expect(instances).toHaveLength(1)
    expect(socket.state.value).toBe('offline')
  })

  it('재연결을 기다리는 중에 stop()하면 재연결하지 않는다', async () => {
    setup()
    await startAndOpen()
    last().close(1006)
    expect(socket.state.value).toBe('reconnecting')
    socket.stop()
    await vi.advanceTimersByTimeAsync(60000)
    expect(instances).toHaveLength(1)
    expect(socket.state.value).toBe('offline')
  })

  it('일반 끊김은 지수 백오프로 다시 시도하고, 상한을 넘으면 멈춘 뒤 retry()로 다시 연결한다', async () => {
    setup()
    await startAndOpen()

    last().close(1006)
    await vi.advanceTimersByTimeAsync(99)
    expect(instances).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(instances).toHaveLength(2)
    await last().ready

    last().close(1006)
    await vi.advanceTimersByTimeAsync(199)
    expect(instances).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(instances).toHaveLength(3)
    await last().ready

    last().close(1006)
    await vi.advanceTimersByTimeAsync(400)
    expect(instances).toHaveLength(4)
    await last().ready

    last().close(1006) // 네 번째 연속 실패: 상한(3) 초과
    expect(socket.state.value).toBe('offline')
    await vi.advanceTimersByTimeAsync(60000)
    expect(instances).toHaveLength(4)

    socket.retry()
    expect(instances).toHaveLength(5)
    expect(socket.state.value).toBe('reconnecting')
  })

  it('online이 되면 연결된 것처럼 보이는 죽은 연결을 버리고 새로 연결해 구독을 되살린다', async () => {
    setup()
    const onMessage = vi.fn()
    const onSubscribed = vi.fn()
    socket.subscribe('/sub/chat/rooms/12', onMessage, { onSubscribed })
    await startAndOpen()
    const dead = last()
    window.dispatchEvent(new Event('online'))
    expect(dead.forced).toBe(true)
    expect(socket.state.value).toBe('reconnecting')
    expect(() => socket.publish('/pub/chat/messages', {})).toThrow('NOT_CONNECTED')
    expect(instances).toHaveLength(2)
    await last().ready
    last().open()
    expect(socket.state.value).toBe('connected')
    expect(onSubscribed).toHaveBeenCalledTimes(2)

    dead.close(1006) // 버린 연결의 늦은 닫힘은 새 연결을 건드리지 않는다
    expect(socket.state.value).toBe('connected')
    await vi.advanceTimersByTimeAsync(60000)
    expect(instances).toHaveLength(2)
  })

  it('브라우저가 offline을 알리면 heartbeat를 기다리지 않고 끊고, online이 되면 다시 연결한다', async () => {
    setup()
    await startAndOpen()
    const dead = last()
    window.dispatchEvent(new Event('offline'))
    expect(dead.forced).toBe(true)
    expect(socket.state.value).toBe('offline')
    expect(() => socket.publish('/pub/chat/messages', {})).toThrow('NOT_CONNECTED')
    await vi.advanceTimersByTimeAsync(60000)
    expect(instances).toHaveLength(1) // 끊긴 동안 헛되이 시도하지 않는다
    window.dispatchEvent(new Event('online'))
    await last().ready
    last().open()
    expect(socket.state.value).toBe('connected')
  })

  it('offline으로 멈춘 동안에도 retry()로 직접 연결할 수 있고, 로그아웃한 뒤에는 offline을 무시한다', async () => {
    setup()
    await startAndOpen()
    window.dispatchEvent(new Event('offline'))
    socket.retry()
    await last().ready
    last().open()
    expect(socket.state.value).toBe('connected')
    const c = last()
    socket.stop()
    c.forced = false
    window.dispatchEvent(new Event('offline'))
    expect(c.forced).toBe(false)
  })

  it('reconnect()는 연결된 것처럼 보이는 연결을 버리고 새로 연결하며, 이미 다시 연결하는 중이면 그대로 둔다', async () => {
    setup()
    await startAndOpen()
    const dead = last()
    socket.reconnect()
    expect(dead.forced).toBe(true)
    expect(socket.state.value).toBe('reconnecting')
    socket.reconnect()
    expect(instances).toHaveLength(2)
  })

  it('다시 연결을 기다리던 중 online이 되면 바로 한 번만 연결하고, 로그아웃한 뒤에는 연결하지 않는다', async () => {
    setup()
    await startAndOpen()
    last().close(1006)
    window.dispatchEvent(new Event('online'))
    expect(instances).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(60000)
    expect(instances).toHaveLength(2)
    socket.stop()
    window.dispatchEvent(new Event('online'))
    expect(instances).toHaveLength(2)
  })

  describe('화면으로 돌아올 때', () => {
    let visibility
    let onLine
    beforeEach(() => {
      visibility = 'visible'
      onLine = true
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => onLine })
    })
    afterEach(() => {
      delete document.visibilityState
      delete navigator.onLine
    })
    const hide = () => {
      visibility = 'hidden'
      document.dispatchEvent(new Event('visibilitychange'))
    }
    const events = {
      visibilitychange: () => {
        visibility = 'visible'
        document.dispatchEvent(new Event('visibilitychange'))
      },
      resume: () => document.dispatchEvent(new Event('resume')),
      pageshow: () => window.dispatchEvent(new Event('pageshow')),
      online: () => window.dispatchEvent(new Event('online')),
    }

    async function giveUp() {
      await startAndOpen()
      hide()
      last().close(1006)
      for (const wait of [100, 200, 400]) {
        await vi.advanceTimersByTimeAsync(wait)
        await last().ready
        last().close(1006)
      }
      expect(socket.state.value).toBe('offline')
      expect(instances).toHaveLength(4)
    }

    it('뒤에 있는 동안 연속 실패로 멈췄으면 돌아왔을 때 바로 한 번 다시 연결한다', async () => {
      setup()
      await giveUp()
      hide()
      await vi.advanceTimersByTimeAsync(60000)
      expect(instances).toHaveLength(4)
      events.visibilitychange()
      expect(instances).toHaveLength(5)
      expect(socket.state.value).toBe('reconnecting')
      await last().ready
      last().open()
      expect(socket.state.value).toBe('connected')
    })

    it('다시 연결을 기다리던 중이면 기다리지 않고 한 번만 연결한다', async () => {
      setup()
      await startAndOpen()
      hide()
      last().close(1006)
      events.visibilitychange()
      expect(instances).toHaveLength(2)
      await vi.advanceTimersByTimeAsync(2000)
      expect(instances).toHaveLength(2)
    })

    it('정상 연결은 그대로 두고, 서버 신호가 20초 넘게 없었으면 버리고 새로 연결한다', async () => {
      setup()
      await startAndOpen()
      const c = last()
      await vi.advanceTimersByTimeAsync(15000)
      c.onHeartbeatReceived()
      await vi.advanceTimersByTimeAsync(15000)
      hide()
      Object.values(events).slice(0, 3).forEach((fire) => fire())
      expect(instances).toHaveLength(1)
      vi.setSystemTime(Date.now() + 60000) // 화면이 얼어 타이머도 멈춰 있었다
      events.resume()
      expect(instances).toHaveLength(2)
      expect(c.forced).toBe(true)
    })

    it('메시지만 오가 heartbeat가 없던 연결도 정상으로 본다', async () => {
      setup()
      socket.subscribe('/sub/chat/rooms/1', vi.fn())
      await startAndOpen()
      await vi.advanceTimersByTimeAsync(15000)
      last().subs[0].callback({ body: '{}' })
      await vi.advanceTimersByTimeAsync(15000)
      events.visibilitychange()
      expect(instances).toHaveLength(1)
    })

    it.each([
      ['visibilitychange', 'resume', 'pageshow', 'online'],
      ['online', 'pageshow', 'resume', 'visibilitychange'],
      ['resume', 'online', 'visibilitychange', 'online'],
    ])('%s, %s, %s, %s가 연달아 와도 한 번만 새로 연결한다', async (...order) => {
      setup()
      await startAndOpen()
      hide()
      vi.setSystemTime(Date.now() + 60000)
      visibility = 'visible'
      for (const name of order) {
        events[name]()
        await vi.advanceTimersByTimeAsync(20)
      }
      expect(instances).toHaveLength(2)
      await last().ready
      last().open()
      order.forEach((name) => events[name]())
      expect(instances).toHaveLength(2)
      expect(socket.state.value).toBe('connected')
    })

    it('인터넷이 없거나 화면이 숨어 있거나 로그아웃했으면 연결하지 않는다', async () => {
      setup()
      await startAndOpen()
      onLine = false
      window.dispatchEvent(new Event('offline'))
      events.visibilitychange()
      expect(instances).toHaveLength(1)
      onLine = true
      hide()
      events.pageshow()
      expect(instances).toHaveLength(1)
      events.online()
      expect(instances).toHaveLength(2)
      socket.stop()
      Object.values(events).forEach((fire) => fire())
      expect(instances).toHaveLength(2)
    })
  })

  it('충분히 유지된 연결이 끊기면 실패 횟수를 처음부터 센다', async () => {
    setup()
    await startAndOpen()
    last().close(1006)
    await vi.advanceTimersByTimeAsync(100)
    await last().ready
    last().open()
    await vi.advanceTimersByTimeAsync(5000)
    last().close(1006)
    await vi.advanceTimersByTimeAsync(100) // 200이 아니라 100 뒤에 다시 시도
    expect(instances).toHaveLength(3)
  })
})

describe('chatSocket 구독과 보내기', () => {
  it('서버가 거부한 구독(receipt)만 버리고 다시 보내지 않는다', async () => {
    setup()
    const onError = vi.fn()
    socket.subscribe('/sub/chat/rooms/99', vi.fn(), { onError })
    socket.subscribe('/user/queue/errors', vi.fn())
    await startAndOpen()
    const [rejected] = last().subs
    expect(rejected.headers.receipt).toBeTruthy()

    last().error({ message: 'NOT_FOUND', 'receipt-id': rejected.headers.receipt })
    expect(onError).toHaveBeenCalledWith('NOT_FOUND')

    last().close(1002)
    await vi.advanceTimersByTimeAsync(100)
    await last().ready
    last().open()
    expect(last().subs.map((s) => s.destination)).toEqual(['/user/queue/errors'])
  })

  it('같은 목적지는 STOMP 구독 하나로 묶고, 마지막 구독자가 빠질 때 푼다', async () => {
    setup()
    await startAndOpen()
    const a = vi.fn()
    const b = vi.fn()
    const offA = socket.subscribe('/sub/chat/rooms/1', a)
    const offB = socket.subscribe('/sub/chat/rooms/1', b)
    expect(last().subs).toHaveLength(1)
    last().subs[0].callback({ body: '{"messageId":"3"}' })
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)

    offA()
    expect(last().subs[0].unsubscribe).not.toHaveBeenCalled()
    offB()
    expect(last().subs[0].unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('publish는 연결 전에는 던지고, 연결되면 JSON 본문으로 보낸다', async () => {
    setup()
    expect(() => socket.publish('/pub/chat/messages', { a: 1 })).toThrow('NOT_CONNECTED')
    await startAndOpen()
    socket.publish('/pub/chat/messages', { roomId: '12', messageType: 'TEXT', content: '안녕' })
    expect(last().published).toEqual([
      {
        destination: '/pub/chat/messages',
        body: JSON.stringify({ roomId: '12', messageType: 'TEXT', content: '안녕' }),
        headers: { 'content-type': 'application/json' },
      },
    ])
  })
})

describe('실제 stompjs로 조용히 끊긴 연결', () => {
  // 서버 흉내. CONNECTED까지만 답하고, close()를 불러도 닫힘을 알리지 않는다(망이 끊긴 상황)
  class SilentWebSocket {
    static opened = []
    constructor() {
      this.readyState = 0
      this.sent = []
      SilentWebSocket.opened.push(this)
      setTimeout(() => {
        this.readyState = 1
        this.onopen?.({})
      }, 0)
    }

    send(data) {
      this.sent.push(data)
      if (String(data).startsWith('CONNECT')) {
        setTimeout(() => this.onmessage?.({ data: 'CONNECTED\nversion:1.2\nheart-beat:10000,10000\n\n\0' }), 0)
      }
    }

    close() {
      this.readyState = 2
    }
  }

  it('서버 신호가 끊기면 30초 안에 알아채 다시 연결한다', async () => {
    SilentWebSocket.opened.length = 0
    vi.stubGlobal('WebSocket', SilentWebSocket)
    try {
      setup({ ClientClass: Client })
      socket.start()
      await vi.advanceTimersByTimeAsync(10)
      expect(socket.state.value).toBe('connected')
      expect(SilentWebSocket.opened[0].sent[0]).toContain('heart-beat:10000,10000')
      await vi.advanceTimersByTimeAsync(10000)
      expect(SilentWebSocket.opened[0].sent.at(-1)).toBe('\n')
      expect(socket.state.value).toBe('connected')
      await vi.advanceTimersByTimeAsync(20050)
      expect(socket.state.value).toBe('reconnecting')
      await vi.advanceTimersByTimeAsync(200)
      expect(SilentWebSocket.opened).toHaveLength(2)
      expect(socket.state.value).toBe('connected')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
