<script setup>
import { computed } from 'vue'

const props = defineProps({
  /** primary: pine 채움, secondary: pine 테두리, ghost: 배경 없음 */
  variant: { type: String, default: 'primary', validator: (v) => ['primary', 'secondary', 'ghost', 'danger'].includes(v) },
  /** sm 44px, md 48px, lg 52px (모두 터치 대상 44px 이상) */
  size: { type: String, default: 'md', validator: (v) => ['sm', 'md', 'lg'].includes(v) },
  /** 주면 RouterLink로 그린다 */
  to: { type: [String, Object], default: null },
  type: { type: String, default: 'button' },
  loading: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  /** 부모 폭을 꽉 채운다 */
  block: { type: Boolean, default: false },
  /** 칩처럼 둥근 모양(원본의 "더 보기" 버튼) */
  pill: { type: Boolean, default: false },
})

const classes = computed(() => [
  'btn',
  `btn--${props.variant}`,
  `btn--${props.size}`,
  { 'btn--block': props.block, 'btn--pill': props.pill, 'is-loading': props.loading },
])
</script>

<template>
  <RouterLink v-if="to && !disabled" :to="to" :class="classes">
    <slot />
  </RouterLink>
  <button
    v-else
    :type="type"
    :class="classes"
    :disabled="disabled || loading"
    :aria-busy="loading ? 'true' : undefined"
  >
    <span v-if="loading" class="btn__spinner" aria-hidden="true"></span>
    <slot />
  </button>
</template>

<style scoped>
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1.5px solid transparent;
  border-radius: var(--r-md);
  font-weight: 700;
  line-height: 1.2;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color var(--t-fast), border-color var(--t-fast), color var(--t-fast);
}

.btn--sm {
  min-height: 44px;
  padding: 0 14px;
  font-size: 14px;
  border-radius: var(--r-sm);
}
.btn--md {
  min-height: 48px;
  padding: 0 20px;
}
.btn--lg {
  min-height: 52px;
  padding: 0 26px;
  font-size: 16px;
}

.btn--block {
  display: flex;
  width: 100%;
}

.btn--pill {
  border-radius: var(--r-pill);
}

.btn--primary {
  background: var(--c-pine);
  color: var(--c-white);
}
.btn--primary:hover:not(:disabled) {
  background: var(--c-pine-dark);
  color: var(--c-white);
}

.btn--secondary {
  background: var(--c-white);
  border-color: var(--c-pine);
  color: var(--c-pine);
}
.btn--secondary:hover:not(:disabled) {
  background: var(--c-sage);
  color: var(--c-pine-dark);
}

.btn--ghost {
  background: transparent;
  color: var(--c-ink);
}
.btn--ghost:hover:not(:disabled) {
  background: var(--c-sage);
  color: var(--c-pine-dark);
}

.btn--danger {
  background: var(--c-error);
  color: var(--c-white);
}
.btn--danger:hover:not(:disabled) {
  background: #8f1e18;
  color: var(--c-white);
}

.btn:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.btn.is-loading:disabled {
  cursor: progress;
  opacity: 0.8;
}

.btn__spinner {
  width: 16px;
  height: 16px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: btn-spin 0.8s linear infinite;
}

@keyframes btn-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
