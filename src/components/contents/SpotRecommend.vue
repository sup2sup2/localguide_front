<script setup>
// 추천 대상. AI가 정리했다는 안내와 소개글 원문도 함께 둔다.
defineProps({
  /** 추천 대상 문구 */
  people: { type: Array, required: true },
  /** 관광공사 소개글 문단 */
  paragraphs: { type: Array, default: () => [] },
})
</script>

<template>
  <section aria-labelledby="recommend-title">
    <h2 id="recommend-title" class="recommend__title">이런 분께 추천해요</h2>
    <ul class="recommend__people">
      <li v-for="(who, i) in people" :key="i">{{ who }}</li>
    </ul>

    <p class="recommend__source">
      한 줄 소개, 즐길 거리, 추천 대상은 한국관광공사 자료를 AI가 정리했어요. 실제와 다를 수 있어요.
    </p>
    <details class="recommend__origin">
      <summary>소개글 원문 보기</summary>
      <div class="recommend__text">
        <p v-for="(para, i) in paragraphs" :key="i">{{ para }}</p>
      </div>
    </details>
  </section>
</template>

<style scoped>
.recommend__title {
  font-size: 26px;
}

.recommend__people {
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.recommend__people li {
  padding: 7px 14px;
  border-radius: var(--r-pill);
  background: var(--c-tag-local-bg);
  color: var(--c-tag-local-fg);
  font-size: var(--fs-sub);
  word-break: keep-all;
}

.recommend__source {
  margin-top: 20px;
  color: var(--c-muted);
  font-size: var(--fs-small);
}

.recommend__origin summary {
  width: fit-content;
  min-height: var(--tap);
  display: flex;
  align-items: center;
  color: var(--c-pine);
  font-size: var(--fs-sub);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.recommend__text {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 68ch;
}
</style>
