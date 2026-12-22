<script setup>
// 참가비 상태 태그
import { computed } from 'vue'
import { FEE_STATUS } from './paymentModel'

const props = defineProps({
  /** FEE_STATUS의 키 */
  status: { type: String, required: true },
})

const KINDS = { UNPAID: 'todo', CONFIRMING: 'todo', REFUNDING: 'todo', PAID: 'done', SETTLED: 'done' }
const kind = computed(() => KINDS[props.status] || 'over')
</script>

<template>
  <span :class="['tag', `fee-tag--${kind}`]">{{ FEE_STATUS[status] }}</span>
</template>

<style scoped>
.fee-tag--todo {
  background: var(--c-tint-4);
  color: var(--c-ink);
}

.fee-tag--done {
  background: var(--c-sage);
  color: var(--c-pine);
}

.fee-tag--over {
  background: var(--c-line);
  color: var(--c-ink);
}
</style>
