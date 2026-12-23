<script setup>
import { onBeforeUpdate } from 'vue'

const props = defineProps({
  /** 선택된 값 */
  modelValue: { type: [String, Number, Boolean], default: null },
  /** [{ value, label }] */
  options: { type: Array, required: true },
  /** 보조기기용 묶음 이름. 예: "출처", "유형" */
  label: { type: String, required: true },
  /**
   * tabs: role=tablist + role=tab + aria-selected, 화살표 키 이동 (원본의 출처 탭, 둥근 테두리)
   * chips: role=group + aria-pressed (원본의 유형 칩, 각진 회색 칩)
   */
  mode: { type: String, default: 'chips', validator: (v) => ['tabs', 'chips'].includes(v) },
  /** tabs 모드에서 탭이 제어하는 영역 id (aria-controls) */
  controls: { type: String, default: null },
})

const emit = defineEmits(['update:modelValue', 'change'])

// v-for의 ref 배열은 순서가 보장되지 않으므로 함수 ref로 옵션 인덱스별로 저장한다.
let buttons = []
function setButton(el, index) {
  if (el) buttons[index] = el
}
onBeforeUpdate(() => {
  buttons = []
})

function select(value) {
  if (value === props.modelValue) return
  emit('update:modelValue', value)
  emit('change', value)
}

function onKeydown(e, index) {
  if (props.mode !== 'tabs') return
  const last = props.options.length - 1
  let next = null
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = index === last ? 0 : index + 1
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = index === 0 ? last : index - 1
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = last
  if (next === null) return
  e.preventDefault()
  select(props.options[next].value)
  buttons[next]?.focus()
}

function isOn(opt) {
  return opt.value === props.modelValue
}

function tabIndexOf(opt, index) {
  if (props.mode !== 'tabs') return undefined
  const anySelected = props.options.some(isOn)
  return isOn(opt) || (!anySelected && index === 0) ? 0 : -1
}
</script>

<template>
  <div
    :class="['chip-group', `chip-group--${mode}`]"
    :role="mode === 'tabs' ? 'tablist' : 'group'"
    :aria-label="label"
  >
    <button
      v-for="(opt, i) in options"
      :key="String(opt.value)"
      :ref="(el) => setButton(el, i)"
      type="button"
      :class="['chip', { 'is-on': isOn(opt) }]"
      :role="mode === 'tabs' ? 'tab' : undefined"
      :aria-selected="mode === 'tabs' ? String(isOn(opt)) : undefined"
      :aria-pressed="mode === 'chips' ? String(isOn(opt)) : undefined"
      :aria-controls="mode === 'tabs' && controls ? controls : undefined"
      :tabindex="tabIndexOf(opt, i)"
      @click="select(opt.value)"
      @keydown="onKeydown($event, i)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>

<style scoped>
.chip-group {
  display: flex;
  flex-wrap: wrap;
}

.chip {
  min-height: 44px;
  font-size: 14px;
  line-height: 1.2;
  transition: background-color var(--t-fast), color var(--t-fast), border-color var(--t-fast);
}

/* 출처 탭: 둥근 테두리 */
.chip-group--tabs {
  gap: 6px;
}
.chip-group--tabs .chip {
  padding: 0 16px;
  border-radius: 22px;
  border: 1px solid var(--c-field-border); /* 흰 바탕 3.79:1, sage 3.37:1 (비글자 대비 3:1) */
  background: var(--c-white);
  color: var(--c-ink);
  font-weight: 500;
}
.chip-group--tabs .chip:hover {
  border-color: var(--c-pine);
}
.chip-group--tabs .chip.is-on {
  background: var(--c-pine);
  border-color: var(--c-pine);
  color: var(--c-white);
}

/* 유형 칩: 회색 바탕, 선택은 ink */
.chip-group--chips {
  gap: 8px;
}
.chip-group--chips .chip {
  padding: 0 13px;
  border: 1px solid var(--c-field-border); /* 바탕끼리는 1.1:1이라 고르는 버튼의 경계가 보이지 않는다 */
  border-radius: var(--r-sm);
  background: var(--c-chip);
  color: var(--c-ink);
  font-weight: 400;
}
.chip-group--chips .chip:hover {
  background: var(--c-line);
}
.chip-group--chips .chip.is-on {
  background: var(--c-ink);
  border-color: var(--c-ink);
  color: var(--c-white);
  font-weight: 700;
}
</style>
