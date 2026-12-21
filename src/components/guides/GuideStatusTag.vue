<script setup>
import { computed } from 'vue'
import { RECRUIT_STATUS } from './guideModel'

const props = defineProps({
  /** OPEN | CLOSED | CANCELED */
  status: { type: String, required: true },
})

const label = computed(() => RECRUIT_STATUS[props.status] || '')
</script>

<template>
  <span :class="['tag', status === 'OPEN' ? 'guide-tag--open' : 'guide-tag--done']">{{ label }}</span>
</template>

<style scoped>
.guide-tag--open {
  background: var(--c-pine);
  color: var(--c-white);
}

.guide-tag--done {
  background: var(--c-line);
  color: var(--c-ink);
}
</style>
