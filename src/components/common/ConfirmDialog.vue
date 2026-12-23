<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import BaseButton from './BaseButton.vue'
import { createPressGuard } from './pressGuard'

const props = defineProps({
  /** v-model:open */
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  message: { type: String, default: '' },
  confirmLabel: { type: String, default: '확인' },
  cancelLabel: { type: String, default: '취소' },
  /** 되돌릴 수 없는 작업(삭제, 탈퇴)이면 확인 버튼을 붉게 */
  danger: { type: Boolean, default: false },
  /** 확인 처리 중. 닫기와 버튼을 막는다 */
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['update:open', 'confirm', 'cancel'])

const dialog = ref(null)
const cancelButton = ref(null)
const uid = useId()
const titleId = `confirm-title-${uid}`
const descId = `confirm-desc-${uid}`
let returnFocusTo = null
// hide()가 el.close()를 불러 생기는 close 이벤트를 브라우저가 직접 닫은 경우와 구분한다
let closingByHide = false

const guard = createPressGuard()
/** 연 직후의 누름을 무시한다. 누르며 옮겨 간 포커스는 취소 버튼으로 되돌린다 */
function onClickCapture(e) {
  if (guard.block(e)) focusCancel()
}

function focusCancel() {
  cancelButton.value?.$el?.focus?.()
}

async function show() {
  const el = dialog.value
  if (!el || el.open) return
  returnFocusTo = document.activeElement
  if (typeof el.showModal === 'function') el.showModal()
  else el.setAttribute('open', '')
  guard.start()
  await nextTick()
  // 실수로 확인하지 않도록 처음 포커스는 취소 버튼에 둔다
  focusCancel()
}

function hide() {
  const el = dialog.value
  if (el?.open) {
    if (typeof el.close === 'function') {
      closingByHide = true
      el.close()
    } else {
      el.removeAttribute('open')
    }
  }
  if (returnFocusTo && typeof returnFocusTo.focus === 'function' && document.contains(returnFocusTo)) {
    returnFocusTo.focus()
  }
  returnFocusTo = null
}

function cancel() {
  if (props.loading) return
  emit('cancel')
  emit('update:open', false)
}

function confirm() {
  emit('confirm')
}

// Esc 키: 브라우저 기본 닫기 대신 cancel 흐름으로 처리한다
function onNativeCancel(e) {
  e.preventDefault()
  cancel()
}

// 브라우저가 대화상자를 직접 닫은 경우(예: Chrome에서 Esc를 연달아 누르면 cancel의 preventDefault를
// 무시하고 닫는다). 부모 상태(open)를 맞춰 다음에 다시 열 수 있게 한다.
// - 평소: cancel과 update:open(false)를 내보낸다.
// - loading 중: 이미 진행 중인 확인 작업은 되돌릴 수 없으므로 cancel은 내보내지 않고
//   update:open(false)만 내보낸다. 작업 결과 처리는 부모가 그대로 한다.
function onNativeClose() {
  if (closingByHide) {
    closingByHide = false
    return
  }
  if (!props.open) return // 부모가 이미 닫힌 상태로 알고 있다
  if (!props.loading) emit('cancel')
  emit('update:open', false)
}

// 바깥(배경) 클릭으로 닫기. 누른 곳과 뗀 곳이 다르면 click의 대상이 dialog가 되므로
// (예: 안의 글자를 끌어 고르다 밖에서 뗌) 둘 다 배경일 때만 닫는다.
let pressedOutside = false
let releasedOutside = false
function onMouseDown(e) {
  pressedOutside = e.target === dialog.value
  releasedOutside = false
}
function onMouseUp(e) {
  releasedOutside = e.target === dialog.value
}
function onBackdropClick(e) {
  if (e.target === dialog.value && pressedOutside && releasedOutside) cancel()
}

watch(
  () => props.open,
  (v) => (v ? show() : hide()),
)

onMounted(() => {
  if (props.open) show()
})

onBeforeUnmount(() => {
  if (dialog.value?.open) hide()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm-dialog"
    :aria-labelledby="titleId"
    :aria-describedby="message || $slots.default ? descId : undefined"
    @click.capture="onClickCapture"
    @cancel="onNativeCancel"
    @close="onNativeClose"
    @mousedown="onMouseDown"
    @mouseup="onMouseUp"
    @click="onBackdropClick"
  >
    <div class="confirm-dialog__body">
      <h2 :id="titleId" class="confirm-dialog__title">{{ title }}</h2>
      <div v-if="message || $slots.default" :id="descId" class="confirm-dialog__message">
        <slot>
          <p>{{ message }}</p>
        </slot>
      </div>
      <div class="confirm-dialog__actions">
        <BaseButton ref="cancelButton" variant="secondary" :disabled="loading" @click="cancel">
          {{ cancelLabel }}
        </BaseButton>
        <BaseButton :variant="danger ? 'danger' : 'primary'" :loading="loading" @click="confirm">
          {{ confirmLabel }}
        </BaseButton>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.confirm-dialog {
  width: min(440px, calc(100vw - 32px));
  padding: 0;
  border: 0;
  border-radius: var(--r-xl);
  background: var(--c-white);
  color: var(--c-ink);
}

.confirm-dialog::backdrop {
  background: rgba(34, 48, 43, 0.45);
}

.confirm-dialog__body {
  padding: 24px;
}

.confirm-dialog__title {
  font-size: 22px;
}

.confirm-dialog__message {
  margin-top: 10px;
  color: var(--c-muted);
}

.confirm-dialog__actions {
  margin-top: 24px;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
</style>
