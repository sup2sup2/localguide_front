<script setup>
import PageHeader from '@/components/common/PageHeader.vue'

defineProps({
  roomId: { type: String, required: true },
})
</script>

<template>
  <div class="container page">
    <PageHeader title="대화" description="준비 중입니다." />
  </div>
</template>
