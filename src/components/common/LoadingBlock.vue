<script setup>
// 로딩 표시. 자신은 role="status"(암묵적 aria-live="polite") 알림 영역으로 "불러오는 중"만 알린다.
// aria-busy는 여기 두지 않는다. 알림 영역에 aria-busy="true"가 있으면 보조기기가 안내를 미룬다.
// 내용이 채워질 영역을 바쁨으로 표시하려면 그 영역에 직접 둔다.
//   예) <section :aria-busy="loading ? 'true' : undefined"> <LoadingBlock v-if="loading" /> ... </section>
defineProps({
  /** skeleton: 회색 줄/카드 자리, spinner: 가운데 도는 원 */
  variant: { type: String, default: 'skeleton', validator: (v) => ['skeleton', 'spinner'].includes(v) },
  /** skeleton 줄 수 */
  lines: { type: Number, default: 3 },
  /** 보조기기에 읽힐 문구 */
  label: { type: String, default: '불러오는 중' },
})
</script>

<template>
  <div class="loading-block" :class="`loading-block--${variant}`" role="status">
    <span class="sr-only">{{ label }}</span>
    <template v-if="variant === 'skeleton'">
      <span
        v-for="n in lines"
        :key="n"
        class="loading-block__line"
        :style="{ width: n === lines && lines > 1 ? '60%' : '100%' }"
        aria-hidden="true"
      ></span>
    </template>
    <span v-else class="loading-block__spinner" aria-hidden="true"></span>
  </div>
</template>

<style scoped>
.loading-block--skeleton {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 8px 0;
}

.loading-block__line {
  display: block;
  height: 14px;
  border-radius: 7px;
  background: linear-gradient(90deg, var(--c-sage) 0%, var(--c-line) 50%, var(--c-sage) 100%);
  background-size: 200% 100%;
  animation: loading-shimmer 1.4s ease-in-out infinite;
}

.loading-block--spinner {
  display: flex;
  justify-content: center;
  padding: 32px 0;
}

.loading-block__spinner {
  width: 32px;
  height: 32px;
  border: 3px solid var(--c-line);
  border-top-color: var(--c-pine);
  border-radius: 50%;
  animation: loading-spin 0.9s linear infinite;
}

@keyframes loading-shimmer {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: -100% 0;
  }
}

@keyframes loading-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
