<script setup>
import { computed } from 'vue'
import { formatTime } from '@/utils/format'
import ChatFile from './ChatFile.vue'
import ChatImage from './ChatImage.vue'
import { WITHDRAWN_NAME } from './chatUtils'

// 메시지 한 개. 내 메시지는 오른쪽 pine 말풍선, 상대는 왼쪽 흰 말풍선, SYSTEM은 가운데 작은 글씨.
// 내용은 텍스트로만 넣는다(v-html 금지). 줄바꿈은 white-space: pre-wrap.
const props = defineProps({
  message: { type: Object, required: true },
  mine: { type: Boolean, default: false },
  /** 보낸 사람 이름을 말풍선 위에 보일지(그룹 방에서 보낸 사람이 바뀔 때) */
  showSender: { type: Boolean, default: false },
})

defineEmits(['media-load'])

const type = computed(() => props.message.messageType)
const sender = computed(() => props.message.senderNickname || WITHDRAWN_NAME)
const time = computed(() => formatTime(props.message.createdAt))
const srLabel = computed(() => {
  const who = props.mine ? '내 메시지' : `${sender.value} 님 메시지`
  return time.value ? `${who}, ${time.value}` : who
})
</script>

<template>
  <li v-if="type === 'SYSTEM'" class="msg msg--system">
    <p class="msg__system">
      <span class="sr-only">안내, </span>{{ message.content }}
    </p>
  </li>
  <li v-else class="msg" :class="mine ? 'msg--mine' : 'msg--other'">
    <span class="sr-only">{{ srLabel }}</span>
    <span v-if="showSender && !mine" class="msg__sender" aria-hidden="true">{{ sender }}</span>
    <div class="msg__row">
      <div class="msg__bubble" :class="`msg__bubble--${type.toLowerCase()}`">
        <p v-if="type === 'TEXT'" class="msg__text">{{ message.content }}</p>
        <template v-else-if="message.file">
          <ChatImage v-if="type === 'IMAGE'" :file="message.file" @load="$emit('media-load')" />
          <ChatFile v-else :file="message.file" :mine="mine" />
        </template>
        <p v-else class="msg__text msg__text--gone">파일을 더 볼 수 없어요.</p>
      </div>
      <time v-if="time" class="msg__time" :datetime="message.createdAt" aria-hidden="true">{{ time }}</time>
    </div>
  </li>
</template>

<style scoped>
.msg {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.msg--mine {
  align-items: flex-end;
}

.msg--other {
  align-items: flex-start;
}

.msg__sender {
  font-size: var(--fs-small);
  font-weight: 700;
  color: var(--c-muted);
  padding-left: 4px;
}

.msg__row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  max-width: min(78%, 560px);
}

.msg--mine .msg__row {
  flex-direction: row-reverse;
}

.msg__bubble {
  min-width: 0;
  padding: 10px 14px;
  border-radius: var(--r-lg);
}

.msg--mine .msg__bubble {
  background: var(--c-pine);
  color: var(--c-white);
  border-bottom-right-radius: 4px;
}

.msg--other .msg__bubble {
  background: var(--c-white);
  border: 1px solid var(--c-line);
  border-bottom-left-radius: 4px;
}

/* 사진은 말풍선 바탕 없이 사진만 */
.msg .msg__bubble--image {
  padding: 0;
  background: none;
  border: 0;
}

.msg .msg__bubble--file {
  padding: 0;
  background: none;
  border: 0;
}

.msg__text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.msg__text--gone {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.msg--mine .msg__text--gone {
  color: var(--c-white);
}

.msg__time {
  flex: 0 0 auto;
  font-size: 12px;
  color: var(--c-muted);
  white-space: nowrap;
}

.msg--system {
  align-items: center;
}

.msg__system {
  max-width: 90%;
  padding: 2px 12px;
  font-size: var(--fs-small);
  color: var(--c-muted);
  text-align: center;
  white-space: pre-wrap;
}
</style>
