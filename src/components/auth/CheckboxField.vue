<script setup>
// 글자와 함께 누르는 체크박스 한 줄(터치 대상 44px). 가입 동의와 회원 탈퇴 확인에서 쓴다.
import { ref, watchEffect } from 'vue'

const props = defineProps({
  /** v-model */
  modelValue: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  /** 일부만 고른 상태("모두 동의"처럼) */
  indeterminate: { type: Boolean, default: false },
  /** 글자를 굵게 */
  strong: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue'])

const input = ref(null)

watchEffect(() => {
  if (input.value) input.value.indeterminate = props.indeterminate
})

function onChange(e) {
  emit('update:modelValue', e.target.checked)
}
</script>

<template>
  <label :class="['check-field', { 'check-field--strong': strong, 'is-disabled': disabled }]">
    <input ref="input" type="checkbox" :checked="modelValue" :disabled="disabled" @change="onChange" />
    <span><slot /></span>
  </label>
</template>

<style scoped>
.check-field {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: var(--tap);
  cursor: pointer;
}

.check-field input {
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  margin: 0;
  accent-color: var(--c-pine);
}

.check-field--strong {
  font-weight: 700;
}

.check-field.is-disabled {
  cursor: not-allowed;
}
</style>
