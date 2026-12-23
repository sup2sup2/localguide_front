// 채팅 실시간 연결(STOMP over 네이티브 WebSocket).
// - 연결마다 메모리의 최신 access 토큰을 CONNECT 헤더(Authorization: Bearer)에 넣는다(beforeConnect).
//   토큰이 없거나, 앞선 연결이 토큰 문제로 끊겼으면(1008, ERROR UNAUTHORIZED) refreshAccessToken()으로 먼저 갱신한다.
// - 서버는 access 토큰 만료 시각에 1008로 닫는다. refresh 뒤 다시 연결하고 구독을 모두 되살린다.
// - 재연결은 이 모듈이 직접 한다(stompjs 자동 재연결은 끈다). 지수 백오프, 연속 실패 상한,
//   로그아웃(토큰 없음)·refresh 401이면 멈춘다.
// - 닫힘 신호 없이 끊긴 연결은 heartbeat(양방향 10초)로 알아챈다. 서버 신호가 20초 넘게 없으면 끊긴 것으로 본다.
//   인터넷이 다시 연결되면(online) 앞선 연결은 살아 있어 보여도 버리고 새로 연결한다.
//   뒤에 있던 화면으로 돌아오면 멈췄거나 죽은 연결만 새로 연결하고, 정상 연결은 그대로 둔다(onWake).
//   브라우저가 오프라인을 알리거나(offline) 보낸 글이 돌아오지 않으면(reconnect) heartbeat를 기다리지 않는다.
// - 구독은 목적지별로 묶어 관리한다. 같은 목적지를 여러 곳에서 구독해도 STOMP 구독은 하나만 둔다.
// - 서버의 SUBSCRIBE 거부(ERROR 프레임)는 receipt 헤더로 어느 구독인지 찾아 그 구독만 버린다.
//   (거부한 구독을 재연결 때 다시 보내면 ERROR → 끊김이 반복된다.)

import { Client } from '@stomp/stompjs'
import { ref } from 'vue'
import { refreshAccessToken } from './http'
import { getAccessToken, onAccessTokenChange } from './token'

export const SEND_DESTINATION = '/pub/chat/messages'
export const ERRORS_DESTINATION = '/user/queue/errors'

/** @param {string} roomId */
export function roomDestination(roomId) {
  return `/sub/chat/rooms/${roomId}`
}

/** @param {string} userId */
export function userUpdatesDestination(userId) {
  return `/sub/users/${userId}/chat-updates`
}

/** 현재 페이지와 같은 출처의 /ws-stomp (dev 서버가 백엔드로 프록시한다) */
export function defaultBrokerUrl() {
  const { protocol, host } = window.location
  return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws-stomp`
}

const POLICY_VIOLATION = 1008
/** 서버(WebSocketConfig)와 같은 값 */
const HEARTBEAT_MS = 10000
/** 서버 신호가 이만큼 없으면 죽은 연결로 본다(stompjs의 heartbeat 판단과 같은 값) */
const SILENT_MS = HEARTBEAT_MS * 2
/** 화면으로 돌아올 때 이어서 오는 신호(visibilitychange, resume, pageshow, online)를 한 번으로 보는 시간 */
const SAME_WAKE_MS = 2000

/**
 * @typedef {'connecting'|'connected'|'reconnecting'|'offline'} SocketState
 *
 * @typedef {Object} Listener
 * @property {(data: any) => void} onMessage 본문(JSON)을 푼 값
 * @property {(code: string) => void} [onError] 서버가 이 구독을 거부했을 때(ERROR 프레임의 에러 코드)
 * @property {() => void} [onSubscribed] STOMP 구독을 보낼 때마다(첫 연결, 재연결). 놓친 메시지를 다시 읽을 때 쓴다
 */

/**
 * 채팅 소켓을 만든다. 앱은 아래 chatSocket 하나를 쓰고, 테스트는 의존성을 바꿔 새로 만든다.
 * @param {Object} [options]
 * @param {typeof Client} [options.ClientClass]
 * @param {() => string|null} [options.getToken]
 * @param {() => Promise<any>} [options.refresh]
 * @param {(fn: (token: string|null) => void) => () => void} [options.watchToken]
 * @param {() => string} [options.brokerUrl]
 * @param {number} [options.baseDelay] 첫 재연결 대기(ms). 이후 두 배씩
 * @param {number} [options.maxDelay] 재연결 대기 상한(ms)
 * @param {number} [options.maxAttempts] 연속 실패 상한. 넘으면 offline으로 두고 retry()를 기다린다
 * @param {number} [options.stableMs] 이 시간 이상 유지된 연결이 끊기면 실패 횟수를 0부터 다시 센다
 */
export function createChatSocket({
  ClientClass = Client,
  getToken = getAccessToken,
  refresh = refreshAccessToken,
  watchToken = onAccessTokenChange,
  brokerUrl = defaultBrokerUrl,
  baseDelay = 1000,
  maxDelay = 30000,
  maxAttempts = 8,
  stableMs = 10000,
} = {}) {
  /** @type {import('vue').Ref<SocketState>} */
  const state = ref('offline')

  let wanted = false
  /** @type {any} 지금 쓰는 stompjs Client. 바뀌면 옛 Client의 콜백은 무시한다 */
  let client = null
  let attempt = 0
  let timer = null
  let needRefresh = false
  let lastToken = null
  let connectedAt = 0
  /** 연결을 시작했거나 서버 신호를 마지막으로 받은 때 */
  let lastSeenAt = 0
  /** 화면 복귀나 online으로 새로 연결한 때 */
  let renewedAt = 0
  let everConnected = false
  let receiptSeq = 0
  /** @type {Map<string, {destination: string, listeners: Set<Listener>, sub: any, receipt: string|null}>} */
  const entries = new Map()

  function clearTimer() {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  /** force: 닫힘 응답을 기다리지 않고 버린다(죽은 연결) */
  function dropClient(c, { force = false } = {}) {
    if (!c) return
    try {
      const p = c.deactivate({ force })
      if (p && typeof p.catch === 'function') p.catch(() => {})
    } catch {
      // 이미 닫힌 Client
    }
  }

  function forgetSubscriptions() {
    for (const e of entries.values()) {
      e.sub = null
      e.receipt = null
    }
  }

  function notify(listener, key, arg) {
    try {
      listener[key]?.(arg)
    } catch (err) {
      console.error(err)
    }
  }

  function subscribeEntry(e) {
    if (!client || !client.connected || e.sub) return
    const receipt = `sub-${++receiptSeq}`
    e.receipt = receipt
    e.sub = client.subscribe(
      e.destination,
      (frame) => {
        lastSeenAt = Date.now() // 메시지가 오가는 동안에는 서버가 heartbeat를 보내지 않을 수 있다
        let data
        try {
          data = JSON.parse(frame.body)
        } catch {
          return
        }
        for (const l of [...e.listeners]) notify(l, 'onMessage', data)
      },
      { receipt },
    )
    for (const l of [...e.listeners]) notify(l, 'onSubscribed')
  }

  function scheduleReconnect() {
    attempt += 1
    if (attempt > maxAttempts) {
      // 계속 실패하면 멈추고 retry()(다시 연결 버튼, 온라인 복귀, 화면 복귀)를 기다린다
      state.value = 'offline'
      return
    }
    state.value = 'reconnecting'
    // 토큰 만료로 끊긴 첫 재연결은 바로 시도한다
    const delay = needRefresh && attempt === 1 ? 0 : Math.min(maxDelay, baseDelay * 2 ** (attempt - 1))
    clearTimer()
    timer = setTimeout(() => {
      timer = null
      open()
    }, delay)
  }

  /** 로그인이 끝났거나(refresh 401) 토큰을 구할 수 없을 때. 재연결하지 않고 멈춘다 */
  function haltForAuth() {
    stop()
  }

  function open() {
    clearTimer()
    if (!wanted || client) return
    state.value = everConnected || attempt > 0 ? 'reconnecting' : 'connecting'

    const c = new ClientClass({
      brokerURL: brokerUrl(),
      reconnectDelay: 0, // 재연결은 이 모듈이 한다
      heartbeatIncoming: HEARTBEAT_MS,
      heartbeatOutgoing: HEARTBEAT_MS,
      heartbeatStrategy: 'worker', // 뒤에 있는 탭은 타이머가 1분에 한 번까지 느려져 서버가 연결을 끊는다
      discardWebsocketOnCommFailure: true, // 죽은 연결은 닫힘 응답이 오지 않으므로 기다리지 않는다
      connectionTimeout: 10000,
      debug: () => {},
    })
    client = c
    lastSeenAt = Date.now()

    c.onHeartbeatReceived = () => {
      if (client === c) lastSeenAt = Date.now()
    }

    c.beforeConnect = async () => {
      if (client !== c) return
      let token = getToken()
      if (!token || (needRefresh && token === lastToken)) {
        try {
          await refresh()
        } catch (e) {
          if (client !== c) return // 그사이 stop()
          if (e?.status === 401) {
            haltForAuth()
          } else {
            // 네트워크 오류·5xx: 로그인 상태는 유지되므로 잠시 뒤 다시 시도한다
            client = null
            dropClient(c)
            scheduleReconnect()
          }
          return
        }
        if (client !== c) return
        token = getToken()
      }
      if (!token) {
        haltForAuth()
        return
      }
      needRefresh = false
      lastToken = token
      c.connectHeaders = { Authorization: `Bearer ${token}` }
    }

    c.onConnect = () => {
      if (client !== c) return
      connectedAt = Date.now()
      lastSeenAt = connectedAt
      everConnected = true
      state.value = 'connected'
      for (const e of [...entries.values()]) subscribeEntry(e)
    }

    c.onStompError = (frame) => {
      if (client !== c) return
      const headers = frame?.headers || {}
      const code = headers.message || ''
      // 토큰 만료로 거부됐으면 구독은 그대로 두고 refresh 뒤 다시 보낸다
      if (code === 'UNAUTHORIZED') {
        needRefresh = true
        return
      }
      const receipt = headers['receipt-id']
      if (!receipt) return
      for (const [destination, e] of entries) {
        if (e.receipt === receipt) {
          entries.delete(destination)
          e.sub = null
          for (const l of [...e.listeners]) notify(l, 'onError', code)
          break
        }
      }
    }

    c.onWebSocketClose = (evt) => {
      if (client !== c) return
      client = null
      dropClient(c)
      forgetSubscriptions()
      if (!wanted) {
        state.value = 'offline'
        return
      }
      if (evt?.code === POLICY_VIOLATION) needRefresh = true
      if (connectedAt && Date.now() - connectedAt >= stableMs) attempt = 0
      connectedAt = 0
      scheduleReconnect()
    }

    c.activate()
  }

  /** 지금 연결을 죽은 것으로 보고 닫힘 신호를 기다리지 않고 버린다. */
  function abandon() {
    clearTimer()
    const c = client
    client = null
    dropClient(c, { force: true })
    forgetSubscriptions()
    connectedAt = 0
  }

  function renew() {
    renewedAt = Date.now()
    abandon()
    retry()
  }

  /** 망이 바뀌면 앞선 연결은 닫힘 신호 없이 죽어 있을 수 있다. 버리고 바로 새로 연결한다. */
  function onOnline() {
    // 화면으로 돌아오며 방금 새로 연결했으면 또 버리지 않는다
    if (client && Date.now() - renewedAt < SAME_WAKE_MS) return
    renew()
  }

  /**
   * 화면으로 돌아왔다. 뒤에 있는 동안 연속 실패로 멈췄거나 재연결을 기다리던 중이면 바로 연결하고,
   * 화면이 얼어 있던 사이 신호가 끊긴 연결은 버리고 새로 연결한다. 정상 연결과 연결 중인 것은 그대로 둔다.
   */
  function onWake() {
    if (document.visibilityState === 'hidden' || navigator.onLine === false) return
    if (client && Date.now() - lastSeenAt <= SILENT_MS) return
    renew()
  }

  /** online이 오거나 화면으로 돌아오거나 retry()를 부를 때까지 멈춘다. */
  function onOffline() {
    abandon()
    state.value = 'offline'
  }

  /** 연결된 것처럼 보이지만 답이 없을 때 부른다. 버리고 바로 새로 연결한다. 이미 다시 연결하는 중이면 그대로 둔다. */
  function reconnect() {
    if (state.value !== 'connected') return
    abandon()
    retry()
  }

  /** 연결을 시작한다(로그인). 이미 시작했으면 그대로 둔다. */
  function start() {
    if (wanted) return
    wanted = true
    attempt = 0
    everConnected = false
    needRefresh = false
    lastToken = null
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline)
      window.addEventListener('offline', onOffline)
      window.addEventListener('pageshow', onWake)
      document.addEventListener('visibilitychange', onWake)
      document.addEventListener('resume', onWake)
    }
    open()
  }

  /** 연결을 끊고 재연결을 멈춘다(로그아웃·탈퇴). 구독도 모두 버린다. */
  function stop() {
    wanted = false
    clearTimer()
    const c = client
    client = null
    dropClient(c)
    entries.clear()
    connectedAt = 0
    state.value = 'offline'
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('pageshow', onWake)
      document.removeEventListener('visibilitychange', onWake)
      document.removeEventListener('resume', onWake)
    }
  }

  /** 연속 실패로 멈춘 연결을 다시 시도한다. */
  function retry() {
    if (!wanted || client) return
    attempt = 0
    open()
  }

  /**
   * 목적지를 구독한다. 연결 전이면 연결된 뒤, 재연결하면 다시 구독한다.
   * @param {string} destination
   * @param {(data: any) => void} onMessage
   * @param {{onError?: (code: string) => void, onSubscribed?: () => void}} [options]
   * @returns {() => void} 구독 해제
   */
  function subscribe(destination, onMessage, { onError, onSubscribed } = {}) {
    let e = entries.get(destination)
    if (!e) {
      e = { destination, listeners: new Set(), sub: null, receipt: null }
      entries.set(destination, e)
    }
    /** @type {Listener} */
    const listener = { onMessage, onError, onSubscribed }
    e.listeners.add(listener)
    if (e.sub) {
      // 이미 구독 중이면 이 구독자에게만 "구독됨"을 알린다
      queueMicrotask(() => {
        if (e.listeners.has(listener) && e.sub) notify(listener, 'onSubscribed')
      })
    } else if (state.value === 'connected') {
      subscribeEntry(e)
    }
    const entry = e
    return () => {
      entry.listeners.delete(listener)
      if (entry.listeners.size > 0 || entries.get(destination) !== entry) return
      entries.delete(destination)
      if (entry.sub) {
        try {
          entry.sub.unsubscribe()
        } catch {
          // 연결이 이미 끊겼다
        }
        entry.sub = null
      }
    }
  }

  /**
   * 메시지를 보낸다. 연결돼 있지 않으면 Error('NOT_CONNECTED')를 던진다.
   * @param {string} destination
   * @param {object} body JSON으로 보낸다
   */
  function publish(destination, body) {
    if (!client || state.value !== 'connected' || !client.connected) {
      throw new Error('NOT_CONNECTED')
    }
    client.publish({
      destination,
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    })
  }

  // 로그아웃(endSession)·refresh 실패로 토큰이 사라지면 바로 끊는다
  const stopWatch = watchToken((token) => {
    if (!token) stop()
  })

  return {
    state,
    start,
    stop,
    retry,
    reconnect,
    subscribe,
    publish,
    /** 테스트용: 토큰 구독까지 풀고 끊는다 */
    dispose() {
      stop()
      stopWatch?.()
    },
  }
}

/** 앱 전체가 함께 쓰는 채팅 소켓 */
export const chatSocket = createChatSocket()
