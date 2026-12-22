<script setup>
// 작업 결과 안내. 알림 영역을 미리 두어야 나중에 넣은 문구를 보조기기가 읽는다.
import ErrorNotice from '@/components/common/ErrorNotice.vue'

defineProps({
  /** { tone: 'ok' | 'warn' | 'error', text } */
  notice: { type: Object, default: null },
})
</script>

<template>
  <div>
    <div role="status">
      <p v-if="notice && notice.tone !== 'error'" :class="['notice', `notice--${notice.tone}`]">{{ notice.text }}</p>
    </div>
    <ErrorNotice v-if="notice?.tone === 'error'" class="notice-error" :message="notice.text" />
  </div>
</template>

<style scoped>
.notice,
.notice-error {
  margin-top: 16px;
}

.notice {
  padding: 14px 16px;
  border-radius: var(--r-md);
  background: var(--c-sage);
}

.notice--warn {
  background: var(--c-tag-local-bg);
  color: var(--c-tag-local-fg);
}
</style>
