<script setup>
import { computed, onMounted } from 'vue'
import { messageOf } from '@/api/errors'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'
import { seoulNow } from '@/utils/format'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ChatConnectionNotice from '@/components/chat/ChatConnectionNotice.vue'
import { formatRoomTime, initialOf, isWithdrawnPartner, roomName, roomRecruitTitle } from '@/components/chat/chatUtils'

const auth = useAuthStore()
const chat = useChatStore()

// 새 1:1 대화를 시작할 상대를 고르는 API가 없어서, 이미 있는 방만 보여 준다.
const firstLoading = computed(() => chat.loading && !chat.loaded)
const showError = computed(() => !!chat.error && !chat.loaded)
// 서버가 chat-updates 구독을 거부하면 목록이 실시간으로 바뀌지 않는다
const liveProblem = computed(() =>
  chat.updatesError ? `대화 목록이 실시간으로 바뀌지 않아요. ${messageOf(chat.updatesError)}` : '',
)

const TINTS = ['var(--c-tint-1)', 'var(--c-tint-2)', 'var(--c-tint-3)', 'var(--c-tint-4)']

function tintOf(roomId) {
  const n = Number(String(roomId).slice(-3))
  return TINTS[(Number.isFinite(n) ? n : 0) % TINTS.length]
}

const items = computed(() => {
  const now = seoulNow()
  return chat.rooms.map((room) => {
    const name = roomName(room)
    const withdrawn = isWithdrawnPartner(room)
    const unread = Number(room.unreadCount) > 0 ? Number(room.unreadCount) : 0
    return {
      room,
      name,
      recruitTitle: roomRecruitTitle(room),
      withdrawn,
      initial: initialOf(name),
      tint: withdrawn ? 'var(--c-line)' : tintOf(room.roomId),
      preview: room.lastMessage?.preview || '아직 주고받은 메시지가 없어요',
      time: formatRoomTime(room.lastMessageAt, now),
      unread,
      unreadText: unread > 99 ? '99+' : String(unread),
    }
  })
})

onMounted(() => {
  // 들어올 때마다 최신 목록을 읽는다(로그인하며 막 읽었으면 그대로 쓴다). 그 뒤 갱신은 chat-updates로 이어진다.
  chat.refreshRooms()
})
</script>

<template>
  <div class="container page chat-list">
    <PageHeader title="채팅" description="동네에서 나눈 대화를 이어 가요." />

    <SignedOutNotice
      v-if="!auth.isLoggedIn"
      class="chat-list__conn"
      view-only
      message="로그아웃돼 대화 목록을 볼 수 없어요. 다른 탭에서 같은 계정으로 로그인했다면 다시 확인해 주세요."
    />
    <ChatConnectionNotice
      v-else
      class="chat-list__conn"
      :state="chat.connection"
      :problem="liveProblem"
      @retry="chat.retryConnection()"
    />

    <section v-if="auth.isLoggedIn" class="chat-list__body" aria-label="대화 목록" :aria-busy="firstLoading ? 'true' : undefined">
      <LoadingBlock v-if="firstLoading" :lines="4" label="대화 목록 불러오는 중" />
      <ErrorNotice
        v-else-if="showError"
        :error="chat.error"
        retry
        :retrying="chat.loading"
        @retry="chat.loadRooms()"
      />
      <EmptyState
        v-else-if="!items.length"
        message="아직 나눈 대화가 없어요"
        description="투어 화면에서 가이드에게 문의하면 여기에서 이어져요."
        action-label="동네 투어 보기"
        action-to="/guides"
      />
      <ul v-else class="rooms">
        <li v-for="it in items" :key="it.room.roomId">
          <RouterLink :to="`/chat/${it.room.roomId}`" class="room">
            <span class="room__avatar" :style="{ background: it.tint }" aria-hidden="true">{{ it.initial }}</span>
            <span class="room__body">
              <span class="room__top">
                <span class="room__name" :class="{ 'is-withdrawn': it.withdrawn }">{{ it.name }}</span>
                <span v-if="it.room.readOnly" class="room__tag">대화 종료</span>
                <time v-if="it.time" class="room__time" :datetime="it.room.lastMessageAt">{{ it.time }}</time>
              </span>
              <span v-if="it.recruitTitle" class="room__recruit">{{ it.recruitTitle }}</span>
              <span class="room__preview">{{ it.preview }}</span>
            </span>
            <span v-if="it.unread" class="room__unread">
              <span aria-hidden="true">{{ it.unreadText }}</span>
              <span class="sr-only">, 안 읽은 메시지 {{ it.unreadText }}개</span>
            </span>
          </RouterLink>
        </li>
      </ul>
      <ErrorNotice
        v-if="chat.error && chat.loaded"
        class="chat-list__stale"
        message="목록을 새로 고치지 못했어요. 보이는 내용이 최신이 아닐 수 있어요."
        retry
        :retrying="chat.loading"
        @retry="chat.loadRooms()"
      />
    </section>
  </div>
</template>

<style scoped>
.chat-list {
  max-width: 800px;
}

.chat-list__conn {
  margin-top: 20px;
}

.chat-list__body {
  margin-top: 20px;
}

.chat-list__stale {
  margin-top: 16px;
}

.rooms {
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--c-line);
}

.rooms li {
  border-bottom: 1px solid var(--c-line);
}

.room {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 76px;
  padding: 14px 8px;
  color: var(--c-ink);
  text-decoration: none;
  border-radius: var(--r-md);
}

.room:hover {
  background: var(--c-sage);
  color: var(--c-ink);
}

.room__avatar {
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 16px;
  color: var(--c-ink);
}

.room__body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.room__top {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.room__name {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: 18px;
  line-height: 1.4;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.room__name.is-withdrawn {
  color: var(--c-muted);
}

.room__tag {
  flex: 0 0 auto;
  padding: 1px 8px;
  border-radius: 6px;
  background: var(--c-chip);
  color: var(--c-muted);
  font-size: var(--fs-small);
  font-weight: 700;
}

.room__time {
  flex: 0 0 auto;
  margin-left: auto;
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.room__recruit {
  font-size: var(--fs-sub);
  font-weight: 700;
  color: var(--c-pine);
}

.room__preview {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.room__recruit,
.room__preview {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.room__unread {
  flex: 0 0 auto;
  min-width: 26px;
  padding: 0 8px;
  border-radius: var(--r-sm);
  background: var(--c-mustard);
  color: var(--c-ink);
  font-size: 13px;
  font-weight: 700;
  line-height: 24px;
  text-align: center;
}
</style>
