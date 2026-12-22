<script setup>
// useAdminAction의 확인 창
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'

defineProps({
  /** useAdminAction()의 반환값 */
  action: { type: Object, required: true },
})
</script>

<template>
  <ConfirmDialog
    :open="action.open.value"
    :title="action.job.value?.title || ''"
    :confirm-label="action.job.value?.confirmLabel"
    :danger="action.job.value?.danger"
    :loading="action.busy.value"
    @update:open="action.setOpen"
    @confirm="action.run"
  >
    <p v-for="line in action.job.value?.lines" :key="line" class="line">{{ line }}</p>
  </ConfirmDialog>
</template>

<style scoped>
.line + .line {
  margin-top: 8px;
}
</style>
