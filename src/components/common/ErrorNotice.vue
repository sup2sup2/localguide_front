<script setup>
import { computed } from 'vue'
import { messageOf } from '@/api/errors'
import BaseButton from './BaseButton.vue'

const props = defineProps({
  /** 직접 쓸 문구. 없으면 error에서 만든다 */
  message: { type: String, default: '' },
  /** ApiError 등. messageOf로 문구를 만든다 */
  error: { type: [Object, String], default: null },
  /** "다시 시도" 버튼을 보인다 */
  retry: { type: Boolean, default: false },
  retryLabel: { type: String, default: '다시 시도' },
  retrying: { type: Boolean, default: false },
})

defineEmits(['retry'])

const text = computed(() => props.message || messageOf(props.error))
</script>

<template>
  <div class="error-notice" role="alert">
    <svg class="error-notice__icon" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" stroke-width="1.6" />
      <path d="M10 5.5v5.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      <circle cx="10" cy="14" r="1.1" fill="currentColor" />
    </svg>
    <p class="error-notice__text">{{ text }}</p>
    <BaseButton
      v-if="retry"
      class="error-notice__retry"
      variant="secondary"
      size="sm"
      :loading="retrying"
      @click="$emit('retry')"
    >
      {{ retryLabel }}
    </BaseButton>
  </div>
</template>

<style scoped>
.error-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  padding: 14px 16px;
  border-radius: var(--r-md);
  background: var(--c-error-bg);
  color: var(--c-error);
}

.error-notice__icon {
  flex: 0 0 auto;
}

.error-notice__text {
  flex: 1 1 200px;
  color: var(--c-ink);
}

.error-notice__retry {
  margin-left: auto;
}
</style>
