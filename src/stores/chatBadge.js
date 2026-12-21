import { defineStore } from 'pinia'
import { ref } from 'vue'

// 헤더 채팅 메뉴의 안 읽은 메시지 수. 값 채우기(방 목록·STOMP chat-updates 반영)는 chat 기능의 몫이다.
export const useChatBadgeStore = defineStore('chatBadge', () => {
  const unread = ref(0)

  /** @param {number} n */
  function setUnread(n) {
    unread.value = Math.max(0, Number(n) || 0)
  }

  return { unread, setUnread }
})
