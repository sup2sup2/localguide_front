<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getMessages, leaveRoom, markRead } from '@/api/chat'
import { uploadFile } from '@/api/files'
import { messageOf } from '@/api/errors'
import { chatSocket, ERRORS_DESTINATION, roomDestination, SEND_DESTINATION } from '@/api/stomp'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'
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
  isImageFile,
  isWithdrawnPartner,
  MAX_MESSAGE_LENGTH,
  maxId,
  mergeMessages,
  roomName,
  validateChatFile,
} from '@/components/chat/chatUtils'

const PAGE_SIZE = 30
const READ_DEBOUNCE_MS = 400
const SEND_TIMEOUT_MS = 10000
const LIVE_RESTORE_MS = 150
const BOTTOM_GAP = 48
const CATCH_UP_PAGES = 5

const props = defineProps({
  roomId: { type: String, required: true },
})

const router = useRouter()
const auth = useAuthStore()
const chat = useChatStore()

const myId = computed(() => (auth.user?.userId != null ? String(auth.user.userId) : null))
const room = computed(() => chat.roomById(props.roomId))
const title = computed(() => (room.value ? roomName(room.value) : '대화'))
const readOnly = computed(() => !!room.value?.readOnly)
const withdrawn = computed(() => isWithdrawnPartner(room.value))
const isGroup = computed(() => room.value?.roomType === 'GROUP')
const connected = computed(() => chat.connection === 'connected')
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
let liveTimer = null

// 보내기
const draft = ref('')
/** 보낸 뒤 서버가 돌려주기를 기다리는 메시지 {type: 'TEXT', text} | {type: 'FILE', fileId} */
const pending = ref(null)
const sendError = ref('')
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

// 요약
const summaryOpen = ref(false)

// 방이 바뀌거나 화면을 떠나면 1 늘린다. 늦게 온 응답·메시지를 버리는 데 쓴다.
let seq = 0
let stopRoomSub = null
let stopErrorSub = null
let catchingUpSeq = -1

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
function isAtBottom() {
  const el = logEl.value
  if (!el) return true
  return el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_GAP
}

function scrollToBottom() {
  const el = logEl.value
  if (el) el.scrollTop = el.scrollHeight
  stick = true
  newCount.value = 0
}

function onScroll() {
  stick = isAtBottom()
  if (stick) newCount.value = 0
}

function onMediaLoad() {
  // 사진이 늦게 그려져 높이가 늘어도 맨 아래를 보고 있었으면 맨 아래에 둔다
  if (stick) scrollToBottom()
}

// 입력창이 늘거나 화면 높이가 줄어 대화 영역 크기가 바뀌어도, 맨 아래를 보고 있었으면 맨 아래에 둔다
watch(logEl, (el, _prev, onCleanup) => {
  if (!el || typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(() => {
    if (stick) scrollToBottom()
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
  const others = fresh.filter((m) => !isMine(m)).length
  nextTick(() => {
    if (wasBottom || mineArrived) scrollToBottom()
    else newCount.value += others
  })
}

/** (재)구독할 때 그사이 놓친 메시지를 최신 쪽부터 읽어 채운다 */
async function catchUp(id, mySeq) {
  if (catchingUpSeq === mySeq) return
  catchingUpSeq = mySeq
  try {
    const newest = messages.value.at(-1)?.messageId ?? null
    let cursor = null
    for (let i = 0; i < CATCH_UP_PAGES; i += 1) {
      const page = await getMessages(id, { size: PAGE_SIZE, cursor })
      if (mySeq !== seq) return
      const list = page?.messages || []
      addIncoming(list)
      const oldest = list.at(-1)?.messageId ?? null
      if (!page?.hasNext || page.nextCursor == null || !newest || !oldest || compareIds(oldest, newest) <= 0) break
      cursor = page.nextCursor
    }
  } catch {
    // 다음 재구독이나 새로고침 때 다시 맞춘다
  } finally {
    if (catchingUpSeq === mySeq) catchingUpSeq = -1
  }
}

function subscribeRoom(id, mySeq) {
  if (stopRoomSub) return
  stopRoomSub = chatSocket.subscribe(
    roomDestination(id),
    (msg) => {
      if (mySeq === seq) addIncoming([msg])
    },
    {
      onError: (code) => {
        if (mySeq !== seq) return
        stopRoomSub = null
        if (code === 'NOT_FOUND' || code === 'FORBIDDEN') notFound.value = true
        else roomProblem.value = `새 메시지를 실시간으로 받지 못하고 있어요. ${messageOf(code || 'UNKNOWN')}`
      },
      onSubscribed: () => {
        if (mySeq === seq) catchUp(id, mySeq)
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

function failPending(text, { restore = false } = {}) {
  const p = pending.value
  finishPending()
  if (restore && p?.text && !draft.value) draft.value = p.text
  sendError.value = text
}

function startPending(p) {
  pending.value = p
  clearTimeout(sendTimer)
  const mySeq = seq
  sendTimer = setTimeout(() => {
    if (mySeq !== seq || !pending.value) return
    // 서버가 확인을 따로 보내지 않으므로, 오래 돌아오지 않으면 결과를 모른다고 알린다(다시 넣지 않는다)
    failPending('보낸 메시지가 아직 보이지 않아요. 잠시 뒤 대화 내용을 확인해 주세요.')
  }, SEND_TIMEOUT_MS)
}

function onSocketError(payload, mySeq) {
  if (mySeq !== seq) return
  const text = messageOf(payload?.code ? payload : 'UNKNOWN')
  if (pending.value) failPending(text, { restore: true })
  else sendError.value = text
}

function canSendNow() {
  return !readOnly.value && connected.value && !pending.value && !upload.value
}

function onSubmit() {
  const text = draft.value.trim()
  if (!text || text.length > MAX_MESSAGE_LENGTH || !canSendNow()) return
  sendError.value = ''
  try {
    chatSocket.publish(SEND_DESTINATION, { roomId: props.roomId, messageType: 'TEXT', content: text })
  } catch {
    sendError.value = '연결이 끊겨 보내지 못했어요. 다시 연결되면 보내 주세요.'
    return
  }
  // 낙관적으로 목록에 넣지 않는다. 서버가 방 구독으로 돌려주면 그때 보인다.
  draft.value = ''
  startPending({ type: 'TEXT', text })
}

async function onPick(file) {
  sendError.value = ''
  const problem = validateChatFile(file)
  if (problem) {
    sendError.value = problem
    return
  }
  if (!canSendNow()) return
  const mySeq = seq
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
      if (e?.code !== 'CANCELED') sendError.value = messageOf(e)
    }
    return
  }
  if (mySeq !== seq || uploadController !== ctrl) return
  uploadController = null
  upload.value = null
  try {
    chatSocket.publish(SEND_DESTINATION, {
      roomId: props.roomId,
      messageType: isImageFile(file) ? 'IMAGE' : 'FILE',
      content: null,
      fileId: uploaded.fileId,
    })
  } catch {
    sendError.value = '연결이 끊겨 파일을 보내지 못했어요. 다시 연결되면 다시 보내 주세요.'
    return
  }
  startPending({ type: 'FILE', fileId: uploaded.fileId })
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
  const id = props.roomId
  try {
    await leaveRoom(id)
  } catch (e) {
    // 이미 없는 방(404)이면 나간 것과 같다
    if (e?.status !== 404) {
      leaveError.value = e
      leaving.value = false
      return
    }
  }
  chat.removeRoom(id)
  leaving.value = false
  leaveOpen.value = false
  router.replace('/chat')
}

function onLeaveCancel() {
  leaveError.value = null
}

// ----- 방 준비·정리 -----
function teardown() {
  seq += 1
  stopRoomSub?.()
  stopRoomSub = null
  stopErrorSub?.()
  stopErrorSub = null
  uploadController?.abort()
  uploadController = null
  upload.value = null
  clearTimeout(sendTimer)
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
  draft.value = ''
  sendError.value = ''
  readSent = null
  stick = true
  live.value = 'off'
  leaveError.value = null
  summaryOpen.value = false
  roomProblem.value = ''
  const mySeq = seq
  // 보내기 오류는 보낸 연결로만 온다. 연결은 유지된다.
  stopErrorSub = chatSocket.subscribe(ERRORS_DESTINATION, (payload) => onSocketError(payload, mySeq))
  chat.ensureRooms()
  loadInitial()
}

watch(() => props.roomId, setupRoom, { immediate: true })

// 모바일에서 대화방이 화면을 덮는 동안 가려진 헤더·푸터를 탭 순서와 가상 커서에서 뺀다
useInertOutside(() => !notFound.value)

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility)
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

      <ChatConnectionNotice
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

      <ChatComposer
        v-if="loaded"
        v-model="draft"
        :read-only="readOnly"
        :connection="chat.connection"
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

.chat-room__state {
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.chat-room__action {
  flex: 0 0 auto;
}

.chat-room__conn {
  flex: 0 0 auto;
}

.chat-room__conn :deep(.conn__line) {
  margin: 8px 12px 0;
}

.chat-room__main {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--c-sage);
}

.chat-room__error {
  padding: 16px;
}

.chat-log {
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
  flex: 0 0 auto;
  padding: 8px 16px;
  background: var(--c-error-bg);
  color: var(--c-ink);
  font-size: var(--fs-sub);
  border-top: 1px solid var(--c-line);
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
    z-index: 40;
    height: auto;
    min-height: 0;
    max-width: none;
    border: 0;
    border-radius: 0;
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
