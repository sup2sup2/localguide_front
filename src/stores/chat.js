import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { getRooms } from '@/api/chat'
import { chatSocket, userUpdatesDestination } from '@/api/stomp'
import { useAuthStore } from '@/stores/auth'
import { useChatBadgeStore } from '@/stores/chatBadge'
import { compareIds } from '@/components/chat/chatUtils'

/**
 * 최근 활동순: lastMessageAt 내림차순(없으면 뒤로), 같으면 roomId 내림차순.
 * lastMessageAt은 시간대 없는 ISO라 문자열 비교로 순서를 정할 수 있다.
 */
function byRecent(a, b) {
  const x = a.lastMessageAt || ''
  const y = b.lastMessageAt || ''
  if (x !== y) {
    if (!x) return 1
    if (!y) return -1
    return x < y ? 1 : -1
  }
  return compareIds(b.roomId, a.roomId)
}

/** 로그인하거나 구독되며 읽은 목록을 목록 화면이 다시 읽지 않고 쓰는 시간 */
const LOGIN_READ_MS = 5000

export function sortRooms(list) {
  return [...list].sort(byRecent)
}

/**
 * 같은 방의 두 정보 중 어느 쪽이 새것인지. 마지막 메시지 ID를 먼저, 같으면 읽음 위치를 비교한다.
 * 0이면 둘 다 같은 시점이다(안 읽음 수·읽기 전용 같은 다른 값만 다를 수 있다).
 * @returns {number} 양수: a가 새것, 음수: a가 오래된 것
 */
export function compareRoomRecency(a, b) {
  const byMessage = compareIds(a?.lastMessage?.messageId ?? null, b?.lastMessage?.messageId ?? null)
  if (byMessage !== 0) return byMessage
  return compareIds(a?.lastReadMessageId ?? null, b?.lastReadMessageId ?? null)
}

// 채팅방 목록과 안 읽음 합계. 로그인하면 방 목록을 읽고 실시간 연결을 시작하며,
// /sub/users/{id}/chat-updates로 온 방 정보를 목록에 반영한다. 안 읽음 합계는 헤더 배지(chatBadge)에 넣는다.
export const useChatStore = defineStore('chat', () => {
  /** @type {import('vue').Ref<import('@/api/chat').Room[]>} */
  const rooms = ref([])
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref(null)
  /** chat-updates 구독을 서버가 거부한 코드. 있으면 목록이 실시간으로 바뀌지 않는다 */
  const updatesError = ref(null)

  const connection = computed(() => chatSocket.state.value)

  const unreadTotal = computed(() =>
    rooms.value.reduce((sum, r) => sum + (Number(r.unreadCount) > 0 ? Number(r.unreadCount) : 0), 0),
  )

  const badge = useChatBadgeStore()
  watch(unreadTotal, (n) => badge.setUnread(n), { immediate: true })

  let userId = null
  let loadSeq = 0
  /** 목록을 읽는 동안 실시간으로 받은 방. 응답이 이보다 오래됐으면 다시 덮는다 */
  let pendingUpdates = null
  /** 목록을 읽는 동안 나간 방. 나가기 전에 출발한 응답이 되살리지 못하게 뺀다 */
  const removedWhileLoading = new Set()
  let stopUpdates = null
  /** 로그인하거나 구독되며 목록을 읽기 시작한 때. 그 뒤 다시 읽어야 알 수 있는 변화가 생길 수 있으면 0 */
  let loginReadAt = 0
  /** 방별로 쓰던 글 roomId → {memberId, text}. 메모리에만 두고, 쓴 회원에게만 돌려준다 */
  const drafts = new Map()

  /** @param {string} roomId */
  function roomById(roomId) {
    return rooms.value.find((r) => r.roomId === String(roomId)) || null
  }

  /**
   * 방 하나를 roomId로 바꾸거나 넣고 다시 정렬한다(chat-updates, 읽음 응답).
   * 지금 가진 정보보다 오래된 정보(늦게 도착한 읽음 응답 등)면 버린다.
   * 마지막 메시지와 읽음 위치가 같으면 새 정보로 바꾼다(안 읽음 수·읽기 전용 변화 반영).
   * @param {import('@/api/chat').Room} room
   * @returns {boolean} 반영했는지
   */
  function upsertRoom(room) {
    if (!room || room.roomId == null) return false
    const next = { ...room, roomId: String(room.roomId) }
    const current = rooms.value.find((r) => r.roomId === next.roomId)
    if (current && compareRoomRecency(next, current) < 0) return false
    if (pendingUpdates) {
      const queued = pendingUpdates.get(next.roomId)
      if (!queued || compareRoomRecency(next, queued) >= 0) pendingUpdates.set(next.roomId, next)
    }
    const list = rooms.value.filter((r) => r.roomId !== next.roomId)
    list.push(next)
    rooms.value = sortRooms(list)
    return true
  }

  /** @param {string} roomId */
  function removeRoom(roomId) {
    const id = String(roomId)
    rooms.value = rooms.value.filter((r) => r.roomId !== id)
    pendingUpdates?.delete(id)
    if (pendingUpdates) removedWhileLoading.add(id)
    drafts.delete(id)
  }

  /** 빈 글이면 지운다. */
  function saveDraft(memberId, roomId, text) {
    if (memberId && text.trim()) drafts.set(String(roomId), { memberId: String(memberId), text })
    else drafts.delete(String(roomId))
  }

  /** @returns {string} 이 회원이 이 방에 쓰던 글. 없으면 '' */
  function draftOf(memberId, roomId) {
    const saved = drafts.get(String(roomId))
    return saved && saved.memberId === String(memberId) ? saved.text : ''
  }

  /** 방 목록을 (다시) 읽는다. 마지막 요청의 결과만 반영한다. */
  async function loadRooms() {
    const seq = ++loadSeq
    const owner = userId
    loading.value = true
    pendingUpdates = new Map()
    removedWhileLoading.clear()
    try {
      const list = await getRooms()
      if (seq !== loadSeq || owner !== userId) return
      const snapshot = new Map((Array.isArray(list) ? list : []).map((r) => [String(r.roomId), { ...r, roomId: String(r.roomId) }]))
      for (const id of removedWhileLoading) snapshot.delete(id)
      // 읽는 동안 받은 실시간 정보가 응답보다 새것이면 그것을 쓴다
      for (const [id, r] of pendingUpdates) {
        const s = snapshot.get(id)
        if (!s || compareRoomRecency(r, s) > 0) snapshot.set(id, r)
      }
      rooms.value = sortRooms([...snapshot.values()])
      loaded.value = true
      error.value = null
    } catch (e) {
      if (seq === loadSeq && owner === userId) error.value = e
    } finally {
      if (seq === loadSeq) {
        loading.value = false
        pendingUpdates = null
      }
    }
  }

  /**
   * 목록 화면에 들어올 때 최신 목록을 읽는다. 로그인하거나 구독되며 읽는 중이거나 막 읽은 목록은 다시 읽지 않는다.
   * 대화방에 들어갔거나(읽음, 나가기) 실시간 구독이 거부됐으면 가진 목록이 옛 값일 수 있으므로 읽는다.
   */
  function refreshRooms() {
    const reuse = loginReadAt && !error.value && Date.now() - loginReadAt < LOGIN_READ_MS
    return reuse ? Promise.resolve() : loadRooms()
  }

  /** 대화방에 들어올 때 아직 읽지 않았으면 읽는다. */
  function ensureRooms() {
    loginReadAt = 0
    if (!loaded.value && !loading.value) return loadRooms()
    return Promise.resolve()
  }

  function onRoomUpdate(room) {
    if (!userId) return
    upsertRoom(room)
  }

  function reset() {
    loadSeq += 1
    rooms.value = []
    loaded.value = false
    loading.value = false
    error.value = null
    updatesError.value = null
    pendingUpdates = null
    loginReadAt = 0
    drafts.clear()
  }

  /**
   * 로그인한 회원을 바꾼다. id가 있으면 연결·구독·목록 읽기, 없으면(로그아웃·탈퇴) 끊고 비운다.
   * @param {string|null} id
   */
  function setUser(id) {
    const next = id ? String(id) : null
    if (next === userId) return
    stopUpdates?.()
    stopUpdates = null
    userId = next
    reset()
    if (!next) {
      chatSocket.stop()
      return
    }
    chatSocket.start()
    stopUpdates = chatSocket.subscribe(userUpdatesDestination(next), onRoomUpdate, {
      onError: (code) => {
        if (userId !== next) return
        updatesError.value = code || 'UNKNOWN'
        loginReadAt = 0
      },
      // 구독하기 전(첫 읽기와 구독 사이, 재연결 사이)에 온 갱신은 놓치므로 구독할 때마다 목록을 새로 읽는다
      onSubscribed: () => {
        if (loginReadAt) loginReadAt = Date.now()
        loadRooms()
      },
    })
    loginReadAt = Date.now()
    loadRooms()
  }

  /**
   * 로그인 상태를 따라 연결을 시작·종료한다(App.vue에서 한 번 부른다).
   * @returns {() => void} 연결 해제
   */
  function bindToAuth() {
    const auth = useAuthStore()
    const stopWatch = watch(() => auth.user?.userId ?? null, (id) => setUser(id), { immediate: true })
    return () => {
      stopWatch()
      setUser(null)
    }
  }

  return {
    rooms,
    loading,
    loaded,
    error,
    updatesError,
    connection,
    unreadTotal,
    roomById,
    upsertRoom,
    removeRoom,
    saveDraft,
    draftOf,
    loadRooms,
    refreshRooms,
    ensureRooms,
    setUser,
    bindToAuth,
    retryConnection: () => chatSocket.retry(),
  }
})
