<script setup>
import BaseButton from '@/components/common/BaseButton.vue'
</script>

<template>
  <div class="container page not-found">
    <p class="not-found__code" aria-hidden="true">404</p>
    <h1 class="not-found__title">찾는 길이 없어요</h1>
    <p class="not-found__desc">주소가 바뀌었거나 없는 페이지예요. 첫 화면에서 다시 둘러보세요.</p>
    <div class="not-found__action">
      <BaseButton to="/" size="lg">홈으로 가기</BaseButton>
    </div>
  </div>
</template>

<style scoped>
.not-found {
  text-align: center;
  padding-block: 72px 96px;
}

.not-found__code {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: 64px;
  line-height: 1;
  color: var(--c-field-border); /* 큰 글자 대비 3:1 이상 */
}

.not-found__title {
  margin-top: 16px;
}

.not-found__desc {
  margin: 12px auto 0;
  max-width: 420px;
  color: var(--c-muted);
}

.not-found__action {
  margin-top: 28px;
}
</style>
