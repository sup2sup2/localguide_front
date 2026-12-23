<script setup>
// 마실 코스(/courses). 현지인이 쓴 산책 노트 목록이다. 내 코스 목록은 마이페이지에 있다.
import BaseButton from '@/components/common/BaseButton.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ExploreView from '@/views/contents/ExploreView.vue'
</script>

<template>
  <ExploreView notes-only>
    <template #head>
      <PageHeader
        title="마실 코스"
        description="현지인이 직접 걸어 보고 남긴 산책 노트를 동네, 유형, 검색어로 찾아보세요."
      >
        <template #actions>
          <BaseButton to="/posts/new" variant="secondary">노트 쓰기</BaseButton>
        </template>
      </PageHeader>
    </template>
  </ExploreView>
</template>
