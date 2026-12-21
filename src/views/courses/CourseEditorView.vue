<script setup>
import PageHeader from '@/components/common/PageHeader.vue'

defineProps({
  courseId: { type: String, default: null },
})
</script>

<template>
  <div class="container page">
    <PageHeader title="코스 만들기" description="준비 중입니다." />
  </div>
</template>
