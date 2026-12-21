<script setup>
// 소셜 로그인 버튼. 색은 각 제공자의 공식 가이드를 따른다.
// - 카카오: 바탕 #FEE500, 글자 rgba(0,0,0,0.85)
// - Google: 흰 바탕, 회색 테두리
import { computed } from 'vue'

const props = defineProps({
  /** 'kakao' | 'google' */
  provider: { type: String, required: true, validator: (v) => ['kakao', 'google'].includes(v) },
  /** 이동 중. 중복 클릭을 막는다 */
  busy: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})

defineEmits(['select'])

const LABELS = {
  kakao: '카카오로 계속하기',
  google: 'Google로 계속하기',
}

const label = computed(() => LABELS[props.provider])
</script>

<template>
  <button
    type="button"
    :class="['provider-btn', `provider-btn--${provider}`]"
    :disabled="disabled || busy"
    :aria-busy="busy ? 'true' : undefined"
    @click="$emit('select', provider)"
  >
    <svg v-if="provider === 'kakao'" class="provider-btn__logo" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#000000"
        d="M12 3C6.48 3 2 6.48 2 10.8c0 2.78 1.86 5.22 4.66 6.6l-.95 3.48c-.08.3.26.54.52.37l4.13-2.73c.54.06 1.08.09 1.64.09 5.52 0 10-3.48 10-7.8S17.52 3 12 3z"
      />
    </svg>
    <svg v-else class="provider-btn__logo" width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
    <span class="provider-btn__label">{{ label }}</span>
    <span v-if="busy" class="provider-btn__spinner" aria-hidden="true"></span>
  </button>
</template>

<style scoped>
.provider-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  padding: 0 20px;
  border: 1px solid transparent;
  border-radius: var(--r-md);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
  transition: filter var(--t-fast), background-color var(--t-fast);
}

.provider-btn__logo {
  flex: 0 0 auto;
}

.provider-btn--kakao {
  background: #fee500;
  color: rgba(0, 0, 0, 0.85);
}
.provider-btn--kakao:hover:not(:disabled) {
  filter: brightness(0.96);
}

.provider-btn--google {
  background: var(--c-white);
  border-color: #747775;
  color: #1f1f1f;
}
.provider-btn--google:hover:not(:disabled) {
  background: #f6f8f6;
}

.provider-btn:disabled {
  cursor: progress;
  opacity: 0.7;
}

.provider-btn__spinner {
  width: 16px;
  height: 16px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: provider-spin 0.8s linear infinite;
}

@keyframes provider-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
