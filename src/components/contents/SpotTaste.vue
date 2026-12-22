<script setup>
// 추천도: 이 장소가 내 취향에 맞는지와 그 이유
import { computed } from 'vue'
import { describeTaste } from '@/components/contents/tasteModel'

const props = defineProps({
  /** SpotTaste. 서버가 계산하지 못했으면 null */
  taste: { type: Object, default: null },
})

const view = computed(() => describeTaste(props.taste))
</script>

<template>
  <section v-if="view" class="taste" aria-labelledby="taste-title">
    <h2 id="taste-title" class="taste__title">나에게 맞는 곳일까요?</h2>
    <p class="taste__level">
      <span class="taste__steps" aria-hidden="true">
        <span v-for="n in 3" :key="n" :class="['taste__step', { 'taste__step--on': n <= view.steps }]"></span>
      </span>
      <strong>{{ view.label }}</strong>
    </p>
    <p class="taste__reason">{{ view.reason }}</p>
    <p v-if="view.known" class="taste__source">내가 저장한 코스와 좋아요를 누른 현지인 노트로 계산했어요.</p>
  </section>
</template>

<style scoped>
.taste {
  padding: 18px 20px;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-lg);
  word-break: keep-all;
}

.taste__title {
  color: var(--c-muted);
  font-family: var(--font-body);
  font-size: var(--fs-sub);
  font-weight: 700;
}

.taste__level {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--c-pine-dark);
  font-size: 20px;
  line-height: 1.4;
}

.taste__steps {
  display: inline-flex;
  gap: 4px;
}

.taste__step {
  width: 22px;
  height: 8px;
  border-radius: var(--r-pill);
  background: var(--c-line);
}

.taste__step--on {
  background: var(--c-mustard);
}

.taste__reason {
  margin-top: 6px;
}

.taste__source {
  margin-top: 6px;
  color: var(--c-muted);
  font-size: var(--fs-small);
}
</style>
