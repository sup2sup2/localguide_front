<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router'
import { getMessages, leaveRoom, markRead } from '@/api/chat'
import { uploadFile } from '@/api/files'
import { messageOf } from '@/api/errors'
import { chatSocket, ERRORS_DESTINATION, roomDestination, SEND_DESTINATION } from '@/api/stomp'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import { LEAVE_DRAFT } from '@/components/auth/useSignedOutDraft'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ChatComposer from '@/components/chat/ChatComposer.vue'
import ChatConnectionNotice from '@/components/chat/ChatConnectionNotice.vue'
import ChatMessage from '@/components/chat/ChatMessage.vue'
import ChatSummaryDialog from '@/components/chat/ChatSummaryDialog.vue'
import { useInertOutside } from '@/components/chat/useInertOutside'
import {
  compareIds,
  dayKey,
  formatDayLabel,
  isEditOf,
  isImageFile,
  isWithdrawnPartner,
  MAX_MESSAGE_LENGTH,
  maxId,
  mergeMessages,
  roomName,
  roomRecruitTitle,
  validateChatFile,
} from '@/components/chat/chatUtils'
import { textLength } from '@/components/courses/courseModel'

const PAGE_SIZE = 30
const READ_DEBOUNCE_MS = 400
/**
 * 보낸 글이 이만큼 지나도 돌아오지 않으면 연결이 죽은 것으로 본다. 이미 열린 연결의 왕복 한 번이라
 * 느린 3G(왕복 약 2초)나 패킷을 몇 번 다시 보내는 경우(약 3초)보다 길게 두었다.
 */
const SEND_TIMEOUT_MS = 5000
const LIVE_RESTORE_MS = 150
const BOTTOM_GAP = 48
const CATCH_UP_PAGES = 5
/** 다시 연결된 뒤 대화를 읽어 전달 여부를 확인하는 상한. 넘으면 중복될 수 있다고 알리고 보내기를 푼다 */
const CHECK_TIMEOUT_MS = 10000
const UNCONFIRMED = '보낸 메시지가 전달됐는지 확인하지 못했어요. 다시 연결되면 대화를 확인해 알려 드려요.'
const NOT_DELIVERED = '보낸 메시지가 대화에 없어요. 필요하면 다시 보내 주세요.'
const MAYBE_DELIVERED = '보낸 메시지가 전달됐는지 확인하지 못했어요. 이미 전달됐다면 다시 보낼 때 두 번 보일 수 있어요.'
/** 상대가 나갔고 문의한 모집도 지워진 방. 모집이 없으면 다시 열 수 없다 */
const PARTNER_GONE = '상대가 대화방을 나갔고 문의한 투어도 삭제돼, 이 대화방에서는 이어서 대화할 수 없어요.'
const DELIVERY_NOTICES = [UNCONFIRMED, NOT_DELIVERED, MAYBE_DELIVERED]

const props = defineProps({
  roomId: { type: String, required: true },
})

const router = useRouter()
const auth = useAuthStore()
const chat = useChatStore()

const signedOut = computed(() => !auth.isLoggedIn)
/** 대화를 연 회원. 로그아웃돼도 내 메시지가 상대 쪽으로 넘어가지 않게 그대로 둔다 */
const myId = ref(auth.user?.userId != null ? String(auth.user.userId) : null)
/** 로그아웃되면 방 목록이 비므로, 그때는 마지막에 본 방 정보를 쓴다 */
const lastRoom = shallowRef(null)
const room = computed(() => {
  const current = chat.roomById(props.roomId)
  if (current || !signedOut.value) return current
  return lastRoom.value?.roomId === String(props.roomId) ? lastRoom.value : null
})
watch(
  () => chat.roomById(props.roomId),
  (current) => {
    if (current) lastRoom.value = current
  },
  { immediate: true, flush: 'sync' },
)
const title = computed(() => (room.value ? roomName(room.value) : '대화'))
const recruitTitle = computed(() => roomRecruitTitle(room.value))
const readOnly = computed(() => !!room.value?.readOnly)
const withdrawn = computed(() => isWithdrawnPartner(room.value))
const isGroup = computed(() => room.value?.roomType === 'GROUP')
const connected = computed(() => chat.connection === 'connected')
/** 방을 구독했고 서버가 거부하지 않았는지. 소켓은 연결되는 순간 구독을 다시 보내므로, 연결까지 됐으면 구독된 것이다 */
const subscribed = ref(false)
const ready = computed(() => !signedOut.value && connected.value && subscribed.value && !verifying.value)
const blockedReason = computed(() => {
  if (signedOut.value) return '로그아웃돼 보낼 수 없어요. 다시 로그인하면 보낼 수 있어요.'
  if (!connected.value) return '' // 연결 상태에 맞는 문구는 ChatComposer가 정한다
  if (!subscribed.value) return '새 메시지를 받지 못하고 있어 보낼 수 없어요. 대화방을 다시 열어 주세요.'
  return verifying.value ? '보낸 메시지가 전달됐는지 확인하고 있어요. 확인이 끝나면 보낼 수 있어요.' : ''
})
/** 실시간으로 받지 못하는 이유(구독 거부) */
const roomProblem = ref('')
const liveProblem = computed(() => {
  if (roomProblem.value) return roomProblem.value
  if (chat.updatesError) return `대화 목록이 실시간으로 바뀌지 않아요. ${messageOf(chat.updatesError)}`
  return ''
})

// 이력
const messages = ref([])
const loaded = ref(false)
const initialLoading = ref(false)
const initialError = ref(null)
const notFound = ref(false)
const hasNext = ref(false)
let nextCursor = null
const olderLoading = ref(false)
const olderError = ref(null)

// 화면
const logEl = ref(null)
/** 첫 로드·이전 메시지 로드 때는 'off'로 두어 보조기기가 한꺼번에 읽지 않게 한다 */
const live = ref('off')
const newCount = ref(0)
let stick = true
/** 맨 아래 맞추기까지 끝낸 대화 영역과 대화방의 높이, 마지막으로 본 위치 */
let settled = { log: 0, room: 0 }
let lastTop = 0
let liveTimer = null

// 보내기
const draft = ref('')
/** 보낸 뒤 서버가 돌려주기를 기다리는 메시지 {type: 'TEXT', text} | {type: 'FILE', file, fileId} */
const pending = ref(null)
const sendError = ref('')
/**
 * 보내지 못했거나 전달됐는지 모르는 것. 저절로 다시 보내지 않는다.
 * 새 글을 쓰고 있어 입력칸에 되돌리지 못한 글과, 파일(fileId가 null이면 아직 올리지 않았다)
 * unsure면 전달됐는지 아직 모른다.
 * [{id, unsure, type: 'TEXT', text} | {id, unsure, type: 'FILE', file, fileId}]
 */
const unsent = ref([])
let unsentSeq = 0
/** 보냈지만 돌아오지 않아 입력칸에 되돌린 글 {text, unsure}. 늦게라도 대화에 나타나면 지운다 */
const restored = ref(null)
/** 입력칸의 글이 되돌린 글이거나 그것을 고친 것인지. 지우고 다른 글을 쓰면 평범한 초안이다 */
const restoredInDraft = computed(() => !!restored.value && isEditOf(draft.value.trim(), restored.value.text))
/** 다시 연결된 뒤 대화를 읽어 확인하는 중 */
const checkActive = ref(false)
let checkTimer = null
const doubtful = computed(
  () => (restoredInDraft.value && restored.value.unsure) || unsent.value.some((u) => u.unsure),
)
/** 전달 여부를 알 때까지 보내기를 막는다. 확인할 것이 없으면 막지 않는다 */
const verifying = computed(() => checkActive.value && doubtful.value)
const composer = ref(null)
const upload = ref(null)
let uploadController = null
let sendTimer = null

// 읽음
let readSent = null
let readTimer = null

// 나가기
const leaveOpen = ref(false)
const leaving = ref(false)
const leaveError = ref(null)
/** 대화방을 나갔다. 남은 글을 다시 보낼 곳이 없으므로 묻지 않는다 */
let left = false
/** 다른 화면으로 떠나는 중인지. 늦게 온 나가기 응답이 채팅 목록으로 데려가지 않게 한다 */
let going = false
let alive = true

// 요약
const summaryOpen = ref(false)

// 방이 바뀌거나 화면을 떠나면 1 늘린다. 늦게 온 응답·메시지를 버리는 데 쓴다.
let seq = 0
let stopRoomSub = null
let stopErrorSub = null
let catchUpRun = 0
/** 빠짐없이 가진 마지막 메시지. 채우다 끊기면 다음에 여기까지 다시 읽는다 */
let catchUpFrom = null

function isMine(m) {
  return !!myId.value && m?.senderId != null && String(m.senderId) === myId.value
}

/** 기다리던 내 메시지인지. 다른 탭에서 보낸 내 메시지로 "보내는 중"이 풀리지 않게 내용·파일까지 맞춘다 */
function matchesPending(m) {
  const p = pending.value
  if (!p || !isMine(m)) return false
  if (p.type === 'TEXT') return m.messageType === 'TEXT' && m.content === p.text
  return m.file?.fileId != null && String(m.file.fileId) === String(p.fileId)
}

const items = computed(() => {
  const out = []
  let prevDay = ''
  let prevSender = null
  for (const m of messages.value) {
    const day = dayKey(m.createdAt)
    if (day && day !== prevDay) {
      out.push({ kind: 'day', key: `day-${day}`, label: formatDayLabel(m.createdAt) })
      prevDay = day
      prevSender = null
    }
    const mine = isMine(m)
    const senderKey = m.messageType === 'SYSTEM' ? null : String(m.senderId ?? 'withdrawn')
    out.push({
      kind: 'msg',
      key: `m-${m.messageId}`,
      message: m,
      mine,
      showSender: isGroup.value && !mine && senderKey !== null && senderKey !== prevSender,
    })
    prevSender = senderKey
  }
  return out
})

const latestId = computed(() => messages.value.at(-1)?.messageId ?? null)

// ----- 스크롤 -----
const roomHeight = () => logEl.value?.closest('.chat-room')?.clientHeight ?? 0

function scrollToBottom() {
  const el = logEl.value
  if (el) {
    el.scrollTop = el.scrollHeight
    lastTop = el.scrollTop
  }
  stick = true
  newCount.value = 0
}

/**
 * 맨 아래를 따라갈지 정한다. 자판이 뜨는 동안에는 영역 높이와 여백이 여러 번 바뀌고, 그때마다 브라우저가 위치를
 * 당기거나 맨 아래가 멀어진다. 크기 변경을 처리(ResizeObserver)하기 전에 온 스크롤 이벤트는 그 때문일 수 있다.
 * - 따라가던 중: 크기가 바뀐 때면 그 때문이라고 볼 수 없을 만큼 올라갔을 때만 그만둔다. 배치를 다시 잡는 동안 영역이
 *   잠시 대화방만큼 커질 수 있어, 브라우저가 당기는 양은 바뀐 높이가 아니라 대화방 높이까지다
 * - 위를 보던 중: 아래로 내려와 끝에 닿았을 때만 다시 따라간다. 영역이 커져 끝에 닿은 것은 뺀다
 */
function onScroll() {
  const el = logEl.value
  if (!el) return
  const top = el.scrollTop
  const atBottom = el.scrollHeight - top - el.clientHeight <= BOTTOM_GAP
  if (!stick) stick = top > lastTop && atBottom
  else if (settled.log && el.clientHeight !== settled.log) {
    const tallest = Math.max(settled.log, settled.room, el.clientHeight, roomHeight())
    stick = el.scrollHeight - top - tallest <= BOTTOM_GAP
  } else stick = atBottom
  lastTop = top
  if (stick) newCount.value = 0
}

function onMediaLoad() {
  // 사진이 늦게 그려져 높이가 늘어도 맨 아래를 보고 있었으면 맨 아래에 둔다
  if (stick) scrollToBottom()
}

// 입력창이 늘거나 화면 높이가 줄어 대화 영역 크기가 바뀌어도, 맨 아래를 보고 있었으면 맨 아래에 둔다
watch(logEl, (el, _prev, onCleanup) => {
  settled = { log: 0, room: 0 }
  lastTop = 0
  if (!el || typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(() => {
    if (stick) scrollToBottom()
    settled = { log: el.clientHeight, room: roomHeight() }
    lastTop = el.scrollTop
  })
  observer.observe(el)
  onCleanup(() => observer.disconnect())
})

function quiet() {
  clearTimeout(liveTimer)
  live.value = 'off'
}

function restoreLive() {
  clearTimeout(liveTimer)
  liveTimer = setTimeout(() => {
    live.value = 'polite'
  }, LIVE_RESTORE_MS)
}

// ----- 이력 -----
async function loadInitial() {
  const mySeq = seq
  const id = props.roomId
  initialLoading.value = true
  initialError.value = null
  quiet()
  try {
    const page = await getMessages(id, { size: PAGE_SIZE })
    if (mySeq !== seq) return
    // 응답은 최신순이다. mergeMessages가 오래된 것부터 정렬하고 중복을 없앤다.
    messages.value = mergeMessages(messages.value, page?.messages || [])
    nextCursor = page?.nextCursor ?? null
    hasNext.value = !!page?.hasNext && nextCursor != null
    loaded.value = true
    initialLoading.value = false
    subscribeRoom(id, mySeq)
    await nextTick()
    if (mySeq !== seq) return
    scrollToBottom()
    restoreLive()
  } catch (e) {
    if (mySeq !== seq) return
    initialLoading.value = false
    if (e?.status === 404 || e?.status === 400) notFound.value = true
    else initialError.value = e
  }
}

async function loadOlder() {
  if (olderLoading.value || !hasNext.value || nextCursor == null) return
  const mySeq = seq
  const el = logEl.value
  const fromBottom = el ? el.scrollHeight - el.scrollTop : 0
  const buttonHadFocus = !!el && el.contains(document.activeElement) && document.activeElement !== el
  olderLoading.value = true
  olderError.value = null
  quiet()
  try {
    const page = await getMessages(props.roomId, { cursor: nextCursor, size: PAGE_SIZE })
    if (mySeq !== seq) return
    messages.value = mergeMessages(messages.value, page?.messages || [])
    nextCursor = page?.nextCursor ?? null
    hasNext.value = !!page?.hasNext && nextCursor != null
    await nextTick()
    if (mySeq !== seq) return
    // 위에 붙은 만큼 내려 보던 자리를 그대로 둔다
    if (el) el.scrollTop = el.scrollHeight - fromBottom
    // 버튼이 사라졌으면 포커스를 대화 영역으로 옮긴다
    if (!hasNext.value && buttonHadFocus) el?.focus({ preventScroll: true })
  } catch (e) {
    if (mySeq === seq) olderError.value = e
  } finally {
    if (mySeq === seq) {
      olderLoading.value = false
      restoreLive()
    }
  }
}

/** 실시간·재구독 보충으로 들어온 메시지 */
function addIncoming(list) {
  const known = new Set(messages.value.map((m) => String(m.messageId)))
  const fresh = (list || []).filter(
    (m) =>
      m &&
      m.messageId != null &&
      !known.has(String(m.messageId)) &&
      (m.roomId == null || String(m.roomId) === String(props.roomId)),
  )
  if (!fresh.length) return
  const wasBottom = stick
  messages.value = mergeMessages(messages.value, fresh)
  const mineArrived = fresh.some(isMine)
  if (pending.value && fresh.some(matchesPending)) finishPending()
  dropDelivered(fresh)
  const others = fresh.filter((m) => !isMine(m)).length
  nextTick(() => {
    if (wasBottom || mineArrived) scrollToBottom()
    else newCount.value += others
  })
}

/**
 * (재)구독할 때 그사이 놓친 메시지를 최신 쪽부터 읽어 채운다.
 * @returns {Promise<boolean|null>} 빠짐없이 읽었는지. 그사이 다른 읽기로 바뀌었으면 null
 */
async function catchUp(id, mySeq) {
  const run = ++catchUpRun // 죽은 망에 매달린 앞선 읽기는 버리고 새로 읽는다
  try {
    catchUpFrom ??= messages.value.at(-1)?.messageId ?? null
    const newest = catchUpFrom
    let cursor = null
    let complete = false
    for (let i = 0; i < CATCH_UP_PAGES; i += 1) {
      const page = await getMessages(id, { size: PAGE_SIZE, cursor })
      if (mySeq !== seq || run !== catchUpRun) return null
      const list = page?.messages || []
      addIncoming(list)
      const oldest = list.at(-1)?.messageId ?? null
      if (!page?.hasNext || page.nextCursor == null || !newest || !oldest || compareIds(oldest, newest) <= 0) {
        complete = true
        break
      }
      cursor = page.nextCursor
    }
    catchUpFrom = null
    return complete
  } catch {
    // 다음 재구독이나 새로고침 때 다시 맞춘다
    return mySeq === seq && run === catchUpRun ? false : null
  }
}

/** 구독될 때마다 놓친 메시지를 채우고, 전달됐는지 모르는 메시지가 있으면 그 결과로 판단한다 */
async function onRoomSubscribed(id, mySeq) {
  clearTimeout(checkTimer)
  checkActive.value = doubtful.value
  if (checkActive.value) checkTimer = setTimeout(() => finishCheck(false), CHECK_TIMEOUT_MS)
  const complete = await catchUp(id, mySeq)
  if (complete !== null) finishCheck(complete)
}

/** @param {boolean} complete 대화를 빠짐없이 읽었는지. 읽었는데 없으면 전달되지 않은 것이다 */
function finishCheck(complete) {
  if (!checkActive.value) return
  clearTimeout(checkTimer)
  checkActive.value = false
  if (!doubtful.value) return
  sendError.value = complete ? NOT_DELIVERED : MAYBE_DELIVERED
  if (!complete) return // 다음에 다시 연결되면 또 확인한다
  if (restored.value) restored.value = { ...restored.value, unsure: false }
  unsent.value = unsent.value.map((u) => ({ ...u, unsure: false }))
}

function subscribeRoom(id, mySeq) {
  if (stopRoomSub) return
  subscribed.value = true
  stopRoomSub = chatSocket.subscribe(
    roomDestination(id),
    (msg) => {
      if (mySeq === seq) addIncoming([msg])
    },
    {
      onError: (code) => {
        if (mySeq !== seq) return
        stopRoomSub = null
        subscribed.value = false
        if (code === 'NOT_FOUND' || code === 'FORBIDDEN') notFound.value = true
        else roomProblem.value = `새 메시지를 실시간으로 받지 못하고 있어요. ${messageOf(code || 'UNKNOWN')}`
      },
      onSubscribed: () => {
        if (mySeq === seq) onRoomSubscribed(id, mySeq)
      },
    },
  )
}

// ----- 읽음 -----
function readBase() {
  return maxId(readSent, room.value?.lastReadMessageId ?? null)
}

function scheduleRead() {
  clearTimeout(readTimer)
  readTimer = null
  if (!loaded.value || notFound.value) return
  if (document.visibilityState !== 'visible') return
  const id = latestId.value
  const base = readBase()
  if (!id || (base && compareIds(id, base) <= 0)) return
  const mySeq = seq
  readTimer = setTimeout(() => sendRead(mySeq), READ_DEBOUNCE_MS)
}

async function sendRead(mySeq) {
  if (mySeq !== seq) return
  const id = latestId.value
  const base = readBase()
  // 읽음 위치는 앞으로만 옮긴다
  if (!id || (base && compareIds(id, base) <= 0)) return
  const prev = readSent
  readSent = id
  try {
    const updated = await markRead(props.roomId, id)
    if (mySeq === seq && updated) chat.upsertRoom(updated)
  } catch {
    // 실패하면 다음 메시지나 화면 복귀 때 다시 보낸다
    if (mySeq === seq && readSent === id) readSent = prev
  }
}

function onVisibility() {
  if (document.visibilityState === 'visible') scheduleRead()
}

watch(latestId, scheduleRead)

// ----- 보내기 -----
function finishPending() {
  clearTimeout(sendTimer)
  sendTimer = null
  pending.value = null
}

function hold(item) {
  unsent.value.push({ ...item, id: ++unsentSeq })
}

/**
 * 보낸 것이 거부됐거나(unsure: false) 전달됐는지 모를 때(unsure: true) 글을 돌려준다.
 * 그사이 쓰던 글이 있으면 건드리지 않고 따로 보인다. 거부된 파일은 다시 보내도 같으므로 버린다.
 */
function failPending(text, { unsure = false } = {}) {
  const p = pending.value
  finishPending()
  if (p?.type === 'TEXT' && !draft.value.trim()) {
    draft.value = p.text
    restored.value = unsure ? { text: p.text, unsure } : null
  } else if (p?.type === 'TEXT' || (p && unsure)) hold({ ...p, unsure })
  sendError.value = text
}

/** 확인하지 못했던 것이 대화에 나타나면 돌려준 글·파일과 안내를 지운다. 두 번 보내지 않게 한다 */
function dropDelivered(list) {
  for (const m of list) {
    if (!isMine(m)) continue
    const isText = m.messageType === 'TEXT'
    const waiting = unsent.value.find((u) =>
      isText ? u.text === m.content : u.fileId && String(u.fileId) === String(m.file?.fileId),
    )
    if (isText && restored.value && m.content === restored.value.text) {
      if (draft.value === restored.value.text) draft.value = ''
      restored.value = null
    } else if (waiting) removeUnsent(waiting)
    else continue
    if (DELIVERY_NOTICES.includes(sendError.value)) sendError.value = ''
  }
}

function removeUnsent(item) {
  unsent.value = unsent.value.filter((u) => u.id !== item.id)
}

function putBackUnsent(item) {
  if (!draft.value.trim()) {
    draft.value = item.text
    restored.value = { text: item.text, unsure: !!item.unsure }
  } else draft.value = `${draft.value.trimEnd()}\n${item.text}`
  removeUnsent(item)
  composer.value?.focus()
}

function discardUnsent(item) {
  removeUnsent(item)
  composer.value?.focus()
}

function resendFile(item) {
  if (!canSendNow()) return
  sendError.value = ''
  removeUnsent(item)
  composer.value?.focus() // 누른 버튼이 사라진다
  sendFile(item)
}

function startPending(p) {
  pending.value = p
  clearTimeout(sendTimer)
  const mySeq = seq
  sendTimer = setTimeout(() => {
    if (mySeq !== seq || !pending.value) return
    // 서버가 확인을 따로 보내지 않으므로, 오래 돌아오지 않으면 결과를 모른다고 알리고 글을 돌려준다.
    // 이미 전달됐을 수 있어 저절로 다시 보내지 않는다. 연결은 끊긴 것으로 보고 새로 연결하며,
    // 그때 다시 읽은 대화(catchUp)에 있으면 돌려준 글을 지운다.
    failPending(UNCONFIRMED, { unsure: true })
    chatSocket.reconnect()
  }, SEND_TIMEOUT_MS)
}

function onSocketError(payload, mySeq) {
  if (mySeq !== seq) return
  const partnerLeft = payload?.code === 'CHAT_PARTNER_LEFT'
  const text = partnerLeft && recruitGone() ? PARTNER_GONE : messageOf(payload?.code ? payload : 'UNKNOWN')
  if (pending.value) failPending(text)
  else sendError.value = text
  if (partnerLeft && text !== PARTNER_GONE) checkRecruit(text, mySeq)
}

/** 모집이 지워지면 서버가 방의 recruitId를 비운다 */
function recruitGone() {
  return room.value?.roomType === 'DIRECT' && room.value.recruitId == null
}

/** 모집이 지워진 것은 실시간으로 오지 않으므로 방 정보를 다시 읽어 안내를 맞춘다 */
async function checkRecruit(shown, mySeq) {
  await chat.loadRooms()
  if (mySeq === seq && sendError.value === shown && recruitGone()) sendError.value = PARTNER_GONE
}

function canSendNow() {
  return !readOnly.value && ready.value && !pending.value && !upload.value
}

function onSubmit() {
  const text = draft.value.trim()
  if (!text || textLength(text) > MAX_MESSAGE_LENGTH || !canSendNow()) return
  sendError.value = ''
  try {
    chatSocket.publish(SEND_DESTINATION, { roomId: props.roomId, messageType: 'TEXT', content: text })
  } catch {
    sendError.value = '연결이 끊겨 보내지 못했어요. 다시 연결되면 보내 주세요.'
    return
  }
  // 낙관적으로 목록에 넣지 않는다. 서버가 방 구독으로 돌려주면 그때 보인다.
  draft.value = ''
  restored.value = null
  startPending({ type: 'TEXT', text })
}

async function onPick(file) {
  sendError.value = ''
  const problem = validateChatFile(file)
  if (problem) {
    sendError.value = problem
    return
  }
  if (readOnly.value) return
  await sendFile({ type: 'FILE', file, fileId: null })
}

/** 아직 올리지 않았으면 올리고 보낸다. 연결 때문에 못 보내면 다시 고르지 않아도 되게 남겨 둔다 */
async function sendFile({ file, fileId }) {
  const keep = (id) => {
    hold({ type: 'FILE', file, fileId: id })
    sendError.value = blockedReason.value || '연결이 끊겨 파일을 보내지 못했어요. 다시 연결되면 다시 보내 주세요.'
  }
  if (!canSendNow()) {
    keep(fileId)
    return
  }
  const mySeq = seq
  let uploadedId = fileId
  if (!uploadedId) {
    const ctrl = new AbortController()
    uploadController = ctrl
    upload.value = { name: file.name, progress: 0 }
    let uploaded
    try {
      uploaded = await uploadFile(file, 'CHAT', {
        signal: ctrl.signal,
        onProgress: (ratio) => {
          if (uploadController === ctrl) upload.value = { name: file.name, progress: ratio }
        },
      })
    } catch (e) {
      if (uploadController === ctrl) {
        uploadController = null
        upload.value = null
        if (e?.code !== 'CANCELED') {
          if (e?.status === 0) hold({ type: 'FILE', file, fileId: null })
          sendError.value = messageOf(e)
        }
      }
      return
    }
    if (mySeq !== seq || uploadController !== ctrl) return
    uploadController = null
    upload.value = null
    uploadedId = uploaded.fileId
  }
  if (!ready.value) {
    keep(uploadedId)
    return
  }
  try {
    chatSocket.publish(SEND_DESTINATION, {
      roomId: props.roomId,
      messageType: isImageFile(file) ? 'IMAGE' : 'FILE',
      content: null,
      fileId: uploadedId,
    })
  } catch {
    keep(uploadedId)
    return
  }
  startPending({ type: 'FILE', file, fileId: uploadedId })
}

function cancelUpload() {
  uploadController?.abort()
  uploadController = null
  upload.value = null
}

// ----- 나가기 -----
async function confirmLeave() {
  if (leaving.value) return
  leaving.value = true
  leaveError.value = null
  going = false // 떠나려다 다음 화면을 받지 못해 남았을 수 있다
  const id = props.roomId
  const member = myId.value
  const mySeq = seq
  try {
    await leaveRoom(id)
  } catch (e) {
    if (mySeq !== seq && e?.status !== 404) return // 그사이 옮겼다. 창은 이미 닫혔다
    // 이미 없는 방(404)이면 나간 것과 같다
    if (e?.status !== 404) {
      // 로그아웃했으면 창을 닫았고, 계정이 바뀐 것이 이유면 SignedOutNotice가 알린다
      if (String(auth.user?.userId) === member) leaveError.value = e
      leaving.value = false
      return
    }
  }
  // 그사이 다른 회원으로 바뀌었으면 그 회원의 목록이다
  const same = String(auth.user?.userId) === member
  if (same) chat.removeRoom(id)
  // 기다리는 동안 다른 방이나 화면으로 옮겼으면 그대로 둔다
  if (!alive || props.roomId !== id || myId.value !== member) return
  leaving.value = false
  leaveOpen.value = false
  if (!same || going) {
    // 떠나는 중이거나 로그아웃했으면(로그인 화면으로 끌려간다) 목록으로 옮기지 않는다.
    // 다음 화면을 받지 못해 남아도 나간 방을 보이지 않고, 쓰던 글도 버린다
    draft.value = ''
    notFound.value = true
    return
  }
  left = true
  router.replace('/chat')
}

function onLeaveCancel() {
  leaveError.value = null
}

// ----- 확인되지 않은 글이 있을 때 -----
/** 보냈거나 보내려던 것이 아직 전달되지 않은 채 남아 있는지. 평범한 초안은 세지 않는다 */
function hasUnconfirmed() {
  if (left || notFound.value) return false
  return !!pending.value || unsent.value.length > 0 || restoredInDraft.value
}

/** 로그아웃된 채 쓰던 글이 있는지. 로그인하러 가면 사라진다 */
function hasSignedOutDraft() {
  return signedOut.value && !!draft.value.trim()
}

function confirmUnconfirmed() {
  if (hasUnconfirmed()) {
    return window.confirm('전달됐는지 확인되지 않은 메시지가 있어요. 나가면 다시 보낼 수 없어요. 나갈까요?')
  }
  return !hasSignedOutDraft() || window.confirm(LEAVE_DRAFT)
}

onBeforeRouteLeave(confirmUnconfirmed)
// 위의 확인보다 뒤에 둔다. 확인 창에서 머무르면 이 가드까지 오지 않는다
onBeforeRouteLeave(() => {
  going = true
})
onBeforeRouteUpdate((to, from) => to.path === from.path || confirmUnconfirmed())

// 이동이 끝난 뒤에 남겨, 확인 창에서 취소한 이동으로는 남기지 않고 그사이 쓴 글은 빠뜨리지 않는다.
const stopDraftHook = router.afterEach((to, from, failure) => {
  if (!failure && to.path !== from.path) keepDraft()
})

/** 떠나는 방에 쓰던 글을 남긴다. 전달됐는지 모르는 글과, 로그아웃됐거나 나간 방의 글은 남기지 않는다 */
function keepDraft() {
  const mine = auth.user?.userId != null && String(auth.user.userId) === myId.value
  const keep = mine && !left && !notFound.value && !restoredInDraft.value
  chat.saveDraft(myId.value, props.roomId, keep ? draft.value : '')
}

function onBeforeUnload(e) {
  if (!hasUnconfirmed() && !hasSignedOutDraft()) return
  e.preventDefault()
  e.returnValue = ''
}

// ----- 방 준비·정리 -----
function teardown() {
  seq += 1
  stopRoomSub?.()
  stopRoomSub = null
  subscribed.value = false
  catchUpFrom = null
  stopErrorSub?.()
  stopErrorSub = null
  uploadController?.abort()
  uploadController = null
  upload.value = null
  clearTimeout(sendTimer)
  clearTimeout(checkTimer)
  checkActive.value = false
  clearTimeout(readTimer)
  clearTimeout(liveTimer)
  sendTimer = null
  readTimer = null
  pending.value = null
}

function setupRoom() {
  teardown()
  messages.value = []
  loaded.value = false
  notFound.value = false
  initialError.value = null
  hasNext.value = false
  nextCursor = null
  olderError.value = null
  olderLoading.value = false
  newCount.value = 0
  draft.value = chat.draftOf(myId.value, props.roomId)
  unsent.value = []
  restored.value = null
  sendError.value = ''
  readSent = null
  stick = true
  live.value = 'off'
  leaveOpen.value = false
  leaving.value = false
  leaveError.value = null
  left = false
  going = false
  summaryOpen.value = false
  roomProblem.value = ''
  subscribeErrors()
  chat.ensureRooms()
  loadInitial()
}

/** 보내기 오류는 보낸 연결로만 온다. 연결은 유지된다. */
function subscribeErrors() {
  const mySeq = seq
  stopErrorSub = chatSocket.subscribe(ERRORS_DESTINATION, (payload) => onSocketError(payload, mySeq))
}

watch(() => props.roomId, setupRoom, { immediate: true })

// 로그아웃하면 앞 회원이 열어 둔 나가기 창과 오류를 치운다
watch(
  () => auth.user?.userId,
  () => {
    leaveOpen.value = false
    leaveError.value = null
  },
  { flush: 'sync' },
)

// 로그아웃되면 소켓이 구독을 모두 버린다. 같은 회원으로 다시 로그인하면 쓰던 글을 둔 채 다시 구독한다.
watch(
  () => auth.user?.userId ?? null,
  (id) => {
    if (id === null) {
      stopRoomSub?.()
      stopRoomSub = null
      subscribed.value = false
      stopErrorSub?.()
      stopErrorSub = null
      return
    }
    const same = myId.value === null || myId.value === String(id)
    myId.value = String(id)
    if (!same) {
      setupRoom()
      return
    }
    if (!stopErrorSub) subscribeErrors()
    if (loaded.value) {
      roomProblem.value = ''
      subscribeRoom(props.roomId, seq)
    } else if (!initialLoading.value && !notFound.value) loadInitial()
  },
)

// 모바일에서 대화방이 화면을 덮는 동안 가려진 헤더·푸터를 탭 순서와 가상 커서에서 뺀다
useInertOutside(() => !notFound.value)

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('beforeunload', onBeforeUnload)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('beforeunload', onBeforeUnload)
  alive = false
  stopDraftHook()
  teardown()
})
</script>

<template>
  <div v-if="notFound" class="container page chat-missing">
    <PageHeader title="대화방을 찾을 수 없어요" description="나간 대화방이거나 참여하지 않은 대화방이에요." />
    <BaseButton class="chat-missing__link" variant="secondary" to="/chat">채팅 목록으로</BaseButton>
  </div>

  <div v-else class="container chat-room-page">
    <section class="chat-room" aria-labelledby="chat-room-title">
      <header class="chat-room__bar">
        <RouterLink to="/chat" class="chat-room__back">
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
            <path d="M13.5 4.5L7 11l6.5 6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span class="sr-only">채팅 목록으로</span>
        </RouterLink>
        <div class="chat-room__who">
          <h1 id="chat-room-title" class="chat-room__title" :class="{ 'is-withdrawn': withdrawn }">{{ title }}</h1>
          <p v-if="recruitTitle" class="chat-room__recruit">{{ recruitTitle }}</p>
          <p v-if="readOnly" class="chat-room__state">
            {{ withdrawn ? '상대가 탈퇴해 대화가 끝났어요.' : '읽기 전용 대화방이에요.' }}
          </p>
        </div>
        <BaseButton class="chat-room__action" variant="ghost" size="sm" @click="summaryOpen = true">
          <span><span class="chat-room__long">대화 </span>요약</span>
        </BaseButton>
        <BaseButton class="chat-room__action" variant="ghost" size="sm" @click="leaveOpen = true">
          <span><span class="chat-room__long">대화방 </span>나가기</span>
        </BaseButton>
      </header>

      <SignedOutNotice v-if="signedOut" class="chat-room__signed-out" />
      <ChatConnectionNotice
        v-else
        class="chat-room__conn"
        :state="chat.connection"
        :problem="liveProblem"
        @retry="chat.retryConnection()"
      />

      <div class="chat-room__main" :aria-busy="initialLoading ? 'true' : undefined">
        <LoadingBlock v-if="initialLoading" variant="spinner" label="대화 불러오는 중" />
        <div v-else-if="initialError" class="chat-room__error">
          <ErrorNotice :error="initialError" retry @retry="loadInitial" />
        </div>
        <template v-else-if="loaded">
          <div
            ref="logEl"
            class="chat-log"
            role="log"
            :aria-live="live"
            aria-label="대화 내용"
            tabindex="0"
            @scroll.passive="onScroll"
          >
            <div v-if="hasNext || olderError" class="chat-log__older">
              <ErrorNotice v-if="olderError" :error="olderError" />
              <BaseButton v-if="hasNext" variant="secondary" size="sm" pill :loading="olderLoading" @click="loadOlder">
                이전 메시지 보기
              </BaseButton>
            </div>
            <p v-if="!messages.length" class="chat-log__empty">아직 주고받은 메시지가 없어요.</p>
            <ol class="msgs">
              <template v-for="it in items" :key="it.key">
                <li v-if="it.kind === 'day'" class="day">
                  <span class="day__label">{{ it.label }}</span>
                </li>
                <ChatMessage
                  v-else
                  :message="it.message"
                  :mine="it.mine"
                  :show-sender="it.showSender"
                  @media-load="onMediaLoad"
                />
              </template>
            </ol>
          </div>
          <button v-if="newCount > 0" type="button" class="chat-new" @click="scrollToBottom">
            새 메시지 {{ newCount }}개
          </button>
        </template>
      </div>

      <p v-if="sendError" class="chat-room__alert" role="alert">{{ sendError }}</p>

      <section v-if="unsent.length" class="chat-unsent" aria-label="보내지 못했을 수 있는 메시지">
        <div v-for="u in unsent" :key="u.id" class="chat-unsent__item">
          <p class="chat-unsent__text">{{ u.type === 'FILE' ? `파일: ${u.file.name}` : u.text }}</p>
          <div class="chat-unsent__actions">
            <BaseButton
              v-if="u.type === 'FILE'"
              variant="secondary"
              size="sm"
              :disabled="!ready || readOnly || !!pending || !!upload"
              @click="resendFile(u)"
            >
              보내기
            </BaseButton>
            <BaseButton v-else variant="secondary" size="sm" @click="putBackUnsent(u)">입력칸에 넣기</BaseButton>
            <BaseButton variant="ghost" size="sm" @click="discardUnsent(u)">지우기</BaseButton>
          </div>
        </div>
      </section>

      <ChatComposer
        v-if="loaded"
        ref="composer"
        v-model="draft"
        :read-only="readOnly"
        :connection="chat.connection"
        :blocked-reason="blockedReason"
        :sending="!!pending"
        :upload="upload"
        @submit="onSubmit"
        @pick="onPick"
        @cancel-upload="cancelUpload"
      />
    </section>

    <ConfirmDialog
      v-model:open="leaveOpen"
      title="대화방을 나갈까요?"
      confirm-label="나가기"
      danger
      :loading="leaving"
      @confirm="confirmLeave"
      @cancel="onLeaveCancel"
    >
      <p>나가면 목록에서 사라지고 이 대화의 메시지와 파일을 더 볼 수 없어요.</p>
      <ErrorNotice v-if="leaveError" class="chat-room__leave-error" :error="leaveError" />
    </ConfirmDialog>

    <ChatSummaryDialog v-model:open="summaryOpen" :room-id="roomId" @missing="notFound = true" />
  </div>
</template>

<style scoped>
.chat-missing__link {
  margin-top: 24px;
}

.chat-room-page {
  padding-block: 24px 40px;
}

.chat-room {
  max-width: 880px;
  margin-inline: auto;
  height: calc(100dvh - 190px);
  /* 낮은 창에서는 헤더(약 100px) 아래 남은 높이에 맞춰, 페이지를 내리지 않아도 입력창까지 보이게 한다 */
  min-height: min(520px, calc(100dvh - 116px));
  display: flex;
  flex-direction: column;
  border: 1px solid var(--c-line);
  border-radius: var(--r-xl);
  overflow: hidden;
  background: var(--c-white);
}

.chat-room__bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--c-line);
}

.chat-room__back {
  flex: 0 0 auto;
  width: var(--tap);
  height: var(--tap);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-sm);
  color: var(--c-ink);
}

.chat-room__back:hover {
  background: var(--c-sage);
  color: var(--c-pine-dark);
}

.chat-room__who {
  flex: 1 1 auto;
  min-width: 0;
}

.chat-room__title {
  font-size: 21px;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-room__title.is-withdrawn {
  color: var(--c-muted);
}

.chat-room__recruit {
  font-size: var(--fs-sub);
  font-weight: 700;
  color: var(--c-pine);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-room__state {
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.chat-room__action {
  flex: 0 0 auto;
}

/* 안내와 못 보낸 글이 겹쳐 자리가 모자라면 이것들이 줄고 안에서 스크롤된다. 머리글과 입력창은 줄이지 않는다 */
.chat-room__conn,
.chat-room__signed-out,
.chat-room__alert,
.chat-unsent {
  flex: 0 1 auto;
  overflow-y: auto;
}

.chat-room__signed-out {
  margin: 8px 12px 0;
}

.chat-room__conn :deep(.conn__line) {
  margin: 8px 12px 0;
}

.chat-room__main {
  position: relative;
  flex: 1 1 0; /* 기준 높이가 0이어야 모자란 만큼을 안내들이 나눠 줄인다 */
  min-height: 24px;
  display: flex;
  flex-direction: column;
  background: var(--c-sage);
}

.chat-room__error {
  padding: 16px;
}

.chat-log {
  position: relative; /* 안의 .sr-only가 대화방의 높이를 늘려 화면이 밀리지 않게 한다 */
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px;
}

.chat-log:focus-visible {
  outline-offset: -3px;
}

.chat-log__older {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.chat-log__empty {
  padding: 24px 0;
  text-align: center;
  color: var(--c-muted);
}

.msgs {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.day {
  align-self: center;
  margin: 8px 0 2px;
}

.day__label {
  display: inline-block;
  padding: 2px 12px;
  border-radius: var(--r-pill);
  background: var(--c-white);
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.chat-new {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  min-height: var(--tap);
  padding: 0 18px;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--c-ink);
  color: var(--c-white);
  font-weight: 700;
  box-shadow: 0 4px 14px rgba(34, 48, 43, 0.18);
}

.chat-room__alert {
  min-height: 26px; /* 한 줄은 늘 보인다 */
  padding: 8px 16px;
  background: var(--c-error-bg);
  color: var(--c-ink);
  font-size: var(--fs-sub);
  border-top: 1px solid var(--c-line);
}

.chat-unsent {
  max-height: 30%;
  border-top: 1px solid var(--c-line);
}

.chat-unsent__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  padding: 8px 16px;
}

.chat-unsent__actions {
  display: flex;
  gap: 4px;
}

.chat-unsent__text {
  flex: 1 1 180px;
  min-width: 0;
  max-height: 4.95em;
  overflow-y: auto;
  white-space: pre-wrap;
  font-size: var(--fs-sub);
}

.chat-room__leave-error {
  margin-top: 12px;
}

/* 이 폭에서는 닉네임이 길거나 배지가 있으면 헤더가 두 줄(약 156px)이 된다 */
@media (max-width: 800px) {
  .chat-room {
    min-height: min(520px, calc(100dvh - 172px));
  }
}

/* 모바일(가로로 눕힌 휴대폰 포함): 화면 높이를 꽉 채우고 입력창을 아래에 둔다.
   조건은 useInertOutside.js의 FULLSCREEN_QUERY와 같아야 한다 */
@media (max-width: 640px), (max-height: 500px) {
  .chat-room-page {
    padding: 0;
  }

  .chat-room {
    position: fixed;
    inset: 0;
    /* 안전 영역은 주소창이 접히고 펴질 때 바뀐다. 입력창 여백은 최댓값으로 고정하고 방 아래쪽을 옮겨 맞춘다 */
    --safe-bottom: env(safe-area-max-inset-bottom, env(safe-area-inset-bottom, 0px));
    bottom: calc(env(safe-area-inset-bottom, 0px) - var(--safe-bottom));
    z-index: 40;
    height: auto;
    min-height: 0;
    max-width: none;
    border: 0;
    border-radius: 0;
  }
}

/* 가로로 눕힌 휴대폰에 자판이 뜨면 200px쯤 남는다. 머리글과 안내의 여백을 줄여 대화가 보이게 한다.
   위의 전체 화면 규칙 안에서만 걸리고, 입력창은 ChatComposer가 같은 조건으로 줄인다 */
@media (max-height: 320px) {
  .chat-room__bar {
    padding-block: 0;
  }

  .chat-room__title {
    font-size: 16px;
  }

  .chat-room__recruit {
    line-height: 1.5;
  }

  .chat-room .chat-room__signed-out {
    margin: 0;
    padding-block: 4px;
    border-radius: 0;
  }

  .chat-room__conn {
    gap: 0;
  }

  .chat-room__conn :deep(.conn__line) {
    margin: 0;
    padding-block: 2px;
    border-radius: 0;
    border-bottom: 1px solid var(--c-line); /* 대화 바탕과 같은 색이라 경계가 필요하다 */
  }

  .chat-room__alert {
    padding-block: 2px;
  }

  .chat-log {
    padding-block: 8px;
  }

  .chat-new {
    bottom: 4px;
  }

  /* 위에 연결이나 로그인 안내가 보이면 입력창의 같은 이유는 보조기기에만 남긴다 */
  .chat-room:has(.conn__line, .chat-room__signed-out) :deep(.composer__status) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}

/* 화면을 크게 확대한 폭. 제목이 한 글자도 안 보이지 않게 "요약", "나가기"를 다음 줄로 내린다 */
@media (max-width: 240px) {
  .chat-room__bar {
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .chat-room__who {
    flex-basis: calc(100% - 60px);
  }
}

@media (max-width: 640px) {
  .chat-room__bar {
    gap: 4px;
  }

  .chat-room__action {
    position: relative;
    padding-inline: 10px;
  }

  /* 제목 자리를 남기려고 "요약", "나가기"만 보인다. 보조기기에는 전체 이름을 그대로 읽힌다 */
  .chat-room__long {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
</style>
