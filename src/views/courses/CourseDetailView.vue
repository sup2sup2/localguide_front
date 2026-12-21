<script setup>
import PageHeader from '@/components/common/PageHeader.vue'

defineProps({
  courseId: { type: String, required: true },
})
</script>

<template>
  <div class="container page">
    <PageHeader title="코스 보기" description="준비 중입니다." />
  </div>
</template>
