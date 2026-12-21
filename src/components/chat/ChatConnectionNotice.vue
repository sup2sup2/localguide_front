<script setup>
import { computed } from 'vue'
import BaseButton from '@/components/common/BaseButton.vue'

// 실시간 연결 상태 한 줄 안내. 연결됐거나 처음 연결 중이면 아무것도 보이지 않는다.
// 바깥 상자(role=status)는 늘 두어 문구가 바뀔 때 보조기기가 읽게 한다.
const props = defineProps({
  /** 'connecting' | 'connected' | 'reconnecting' | 'offline' */
  state: { type: String, required: true },
  /** 서버가 구독을 거부하는 등 실시간으로 받지 못하는 이유(선택). 연결 상태 문구 뒤에 한 줄 더 보인다 */
  problem: { type: String, default: '' },
})

defineEmits(['retry'])

const text = computed(() => {
  if (props.state === 'reconnecting') return '연결이 끊겨 다시 연결하고 있어요. 새 메시지가 늦게 보일 수 있어요.'
  if (props.state === 'offline') return '실시간 연결이 끊겼어요. 새 메시지가 바로 보이지 않아요.'
  return ''
})
</script>

<template>
  <div class="conn" role="status">
    <p v-if="text" class="conn__line" :class="`conn__line--${state}`">
      <span class="conn__dot" aria-hidden="true"></span>
      <span class="conn__text">{{ text }}</span>
      <BaseButton v-if="state === 'offline'" class="conn__retry" variant="secondary" size="sm" @click="$emit('retry')">
        다시 연결
      </BaseButton>
    </p>
    <p v-if="problem" class="conn__line conn__line--problem">
      <span class="conn__dot" aria-hidden="true"></span>
      <span class="conn__text">{{ problem }}</span>
    </p>
  </div>
</template>

<style scoped>
.conn {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.conn__line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  padding: 6px 14px;
  border-radius: var(--r-md);
  background: var(--c-sage);
  font-size: var(--fs-sub);
  color: var(--c-ink);
}

.conn__line--offline,
.conn__line--problem {
  background: var(--c-tag-local-bg);
}

.conn__dot {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--c-mustard);
}

.conn__line--offline .conn__dot,
.conn__line--problem .conn__dot {
  background: var(--c-error);
}

.conn__text {
  flex: 1 1 220px;
}
</style>
