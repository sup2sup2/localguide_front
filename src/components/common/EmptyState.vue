<script setup>
import BaseButton from './BaseButton.vue'

defineProps({
  /** 무엇이 없는지 */
  message: { type: String, required: true },
  /** 어떻게 하면 되는지(선택) */
  description: { type: String, default: '' },
  /** 액션 버튼 문구(선택). to가 있으면 링크, 없으면 action 이벤트 */
  actionLabel: { type: String, default: '' },
  actionTo: { type: [String, Object], default: null },
})

defineEmits(['action'])
</script>

<template>
  <div class="empty-state">
    <p class="empty-state__message">{{ message }}</p>
    <p v-if="description" class="empty-state__desc">{{ description }}</p>
    <div v-if="actionLabel || $slots.action" class="empty-state__action">
      <slot name="action">
        <BaseButton variant="secondary" pill :to="actionTo" @click="$emit('action')">{{ actionLabel }}</BaseButton>
      </slot>
    </div>
  </div>
</template>

<style scoped>
.empty-state {
  padding: 40px 0;
  color: var(--c-muted);
}

.empty-state__message {
  color: var(--c-ink);
  font-weight: 500;
}

.empty-state__desc {
  margin-top: 4px;
  font-size: var(--fs-sub);
}

.empty-state__action {
  margin-top: 18px;
}
</style>
