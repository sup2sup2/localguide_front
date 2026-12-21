<script setup>
import PageHeader from '@/components/common/PageHeader.vue'

defineProps({
  spotId: { type: String, required: true },
})
</script>

<template>
  <div class="container page">
    <PageHeader title="관광지 정보" description="준비 중입니다." />
  </div>
</template>
