<script setup>
// 화면 오른쪽 아래에 떠 있는 채팅 버튼. 메뉴가 보이지 않는 곳에서도 새 메시지가 온 것을 알린다.
// 안 읽은 수는 헤더 배지와 같은 스토어 값이라 요청이나 연결을 새로 만들지 않는다.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'
import { useChatBadgeStore } from '@/stores/chatBadge'

/** 채팅 화면과 로그인·가입 화면 */
const HIDDEN_ON = ['chat', 'chat-room', 'login', 'signup-agreements']

const route = useRoute()
const auth = useAuthStore()
const chat = useChatStore()
const badge = useChatBadgeStore()

const visible = computed(() => auth.isLoggedIn && !HIDDEN_ON.includes(route.name))
const unreadText = computed(() => (badge.unread > 99 ? '99+' : String(badge.unread)))

// 새 메시지가 오면 한 번만 튀어 오른다. 처음 읽은 목록의 안 읽은 수는 새로 온 것이 아니므로 뺀다
const popping = ref(false)
watch([() => badge.unread, () => chat.loaded], ([unread], [before, wasLoaded]) => {
  if (visible.value && wasLoaded && unread > before) popping.value = true
})
watch(visible, () => {
  popping.value = false
})
</script>

<template>
  <!-- 새 메시지마다 읽기를 끊지 않게 알림 영역(aria-live)으로 만들지 않는다 -->
  <RouterLink
    v-if="visible"
    to="/chat"
    class="chat-fab"
    :class="{ 'is-popping': popping }"
    @animationend="popping = false"
  >
    <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.5 3.6v-3.6H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linejoin="round"
      />
      <path d="M7.5 9h9M7.5 12.3h5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
    </svg>
    <span class="sr-only">채팅</span>
    <template v-if="badge.unread > 0">
      <span class="chat-fab__badge" aria-hidden="true">{{ unreadText }}</span>
      <span class="sr-only">, 안 읽은 메시지 {{ unreadText }}개</span>
    </template>
  </RouterLink>
</template>

<style scoped>
/* 본문보다 위, 계정 메뉴(z-index 20)와 화면 파일 안내(60)보다 아래. 확인 창은 showModal이라 늘 그 위에 뜬다.
   폭과 오른쪽 여백을 더해 64px이라 1280px부터는 본문 옆 빈 곳에 놓인다 */
.chat-fab {
  position: fixed;
  right: calc(12px + env(safe-area-inset-right, 0px));
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  z-index: 10;
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--c-pine);
  color: var(--c-white);
  box-shadow: 0 0 0 2px var(--c-white), 0 4px 14px rgba(34, 48, 43, 0.3);
}

.chat-fab:hover {
  background: var(--c-pine-dark);
  color: var(--c-white);
}

.chat-fab:focus-visible {
  box-shadow: 0 0 0 var(--focus-inner) var(--c-pine);
}

.chat-fab__badge {
  position: absolute;
  top: -6px;
  right: -4px;
  min-width: 22px;
  padding: 0 6px;
  border: 1px solid var(--c-white);
  border-radius: var(--r-pill);
  background: var(--c-mustard);
  color: var(--c-ink);
  font-size: 12px;
  font-weight: 700;
  line-height: 20px;
  text-align: center;
}

/* 움직임 줄이기 설정에서는 base.css가 길이를 없앤다 */
.chat-fab.is-popping {
  animation: chat-fab-pop 600ms ease-out 1;
}

@keyframes chat-fab-pop {
  30% {
    transform: translateY(-6px) scale(1.12);
  }
  60% {
    transform: translateY(0) scale(0.97);
  }
}
</style>

<style>
/* 키보드로 옮겨 간 칸이 버튼 뒤에 숨지 않게 한다 */
html:has(.chat-fab) {
  scroll-padding-bottom: calc(84px + env(safe-area-inset-bottom, 0px));
}

/* 맨 아래까지 내리면 바닥글까지 버튼 위로 올라오게 자리를 둔다. 더 넓은 화면은 버튼이 본문과 떨어져 있어 두지 않는다 */
@media (max-width: 1319px) {
  .app-shell:has(> .chat-fab) {
    padding-bottom: calc(76px + env(safe-area-inset-bottom, 0px));
  }
}

/* 사진을 크게 보는 동안에는 사진 넘기는 버튼을 가리지 않게 숨긴다 */
.app-shell:has(.viewer__controls) > .chat-fab {
  display: none;
}

/* 휴대폰에서 글을 쓰는 동안에는 자판 위로 올라와 입력칸을 가리지 않게 숨긴다 */
@media (hover: none) and (pointer: coarse) {
  .app-shell:has(
      :is(textarea, input:not([type='checkbox'], [type='radio'], [type='file'], [type='button'], [type='submit'])):focus
    )
    > .chat-fab {
    display: none;
  }
}
</style>
