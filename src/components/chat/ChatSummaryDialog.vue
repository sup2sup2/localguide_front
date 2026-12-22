<script setup>
// 대화 요약. 메시지가 외부 AI로 나가므로 안내를 먼저 보이고 "요약하기"를 눌러야 요청한다.
// 결과는 이 컴포넌트의 메모리에만 두고, 닫거나 방이 바뀌면 지운다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { summarizeRoom } from '@/api/chat'
import { formatDateTime } from '@/utils/format'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'

const props = defineProps({
  /** v-model:open */
  open: { type: Boolean, default: false },
  roomId: { type: String, required: true },
})

const emit = defineEmits([
  'update:open',
  'missing', // 나갔거나 없는 방(404)
])

const dialog = ref(null)
const contentEl = ref(null)
const closeButton = ref(null)
const uid = useId()
const titleId = `chat-summary-title-${uid}`
const introId = `chat-summary-intro-${uid}`
let returnFocusTo = null

const loading = ref(false)
const error = ref(null)
const result = ref(null)
/** 끝난 것을 보조기기에 알리는 문구 */
const doneText = ref('')

const isEmpty = computed(() => !!result.value && !result.value.summary)
const emptyText = computed(() =>
  result.value?.hasOlder ? '최근 메시지가 사진이나 파일뿐이라 요약할 글이 없어요.' : '요약할 대화가 없어요.',
)
const showIntro = computed(() => !loading.value && !error.value && !result.value)

// 닫기·방 이동·화면 이탈 때 1 늘린다. 늦게 온 응답을 버리는 데 쓴다.
let seq = 0
let controller = null

function reset() {
  seq += 1
  controller?.abort()
  controller = null
  loading.value = false
  error.value = null
  result.value = null
  doneText.value = ''
}

async function run() {
  if (loading.value || !props.open) return
  const mySeq = seq
  const ctrl = new AbortController()
  controller = ctrl
  loading.value = true
  error.value = null
  doneText.value = ''
  // 누른 버튼이 사라지므로 포커스를 남아 있는 닫기 버튼으로 옮긴다
  focusClose()
  try {
    const data = await summarizeRoom(props.roomId, { signal: ctrl.signal })
    if (mySeq !== seq) return
    result.value = data
    loading.value = false
    doneText.value = isEmpty.value ? emptyText.value : '요약을 마쳤어요.'
    await nextTick()
    if (mySeq !== seq) return
    if (contentEl.value) contentEl.value.scrollTop = 0
    contentEl.value?.focus()
  } catch (e) {
    if (mySeq !== seq) return
    loading.value = false
    if (e?.status === 404) emit('missing')
    else error.value = e
  }
}

// ----- 대화상자 (ConfirmDialog와 같은 방식) -----
function focusClose() {
  closeButton.value?.$el?.focus?.()
}

async function show() {
  const el = dialog.value
  if (!el || el.open) return
  returnFocusTo = document.activeElement
  if (typeof el.showModal === 'function') el.showModal()
  else el.setAttribute('open', '')
  await nextTick()
  // 실수로 보내지 않도록 처음 포커스는 닫기 버튼에 둔다
  focusClose()
}

function hide() {
  const el = dialog.value
  if (el?.open) {
    if (typeof el.close === 'function') el.close()
    else el.removeAttribute('open')
  }
  if (returnFocusTo && typeof returnFocusTo.focus === 'function' && document.contains(returnFocusTo)) {
    returnFocusTo.focus()
  }
  returnFocusTo = null
}

function close() {
  emit('update:open', false)
}

// 브라우저가 대화상자를 직접 닫았으면(Chrome에서 Esc를 연달아 누름) 부모 상태를 맞춘다
function onNativeClose() {
  if (props.open && !dialog.value?.open) close()
}

watch(
  () => props.open,
  (v) => {
    reset()
    if (v) show()
    else hide()
  },
)
watch(() => props.roomId, reset)

onMounted(() => {
  if (props.open) show()
})

onBeforeUnmount(() => {
  reset()
  if (dialog.value?.open) hide()
})
</script>

<template>
  <!-- 결과를 실수로 잃지 않도록 바깥을 눌러도 닫지 않는다(요약은 하루 횟수가 정해져 있다) -->
  <dialog
    ref="dialog"
    class="summary-dialog"
    :aria-labelledby="titleId"
    :aria-describedby="showIntro ? introId : undefined"
    @cancel.prevent="close"
    @close="onNativeClose"
  >
    <div class="summary-dialog__body">
      <h2 :id="titleId" class="summary-dialog__title">대화 요약</h2>

      <div
        v-show="!loading"
        ref="contentEl"
        class="summary-dialog__content"
        role="region"
        :aria-labelledby="titleId"
        tabindex="0"
      >
        <div v-if="showIntro" :id="introId" class="summary-intro">
          <p>최근 메시지를 최대 300개까지 AI가 읽고 요약해요.</p>
          <ul class="summary-list">
            <li>메시지 내용이 SSAFY GMS를 거쳐 외부 AI 서비스(Google Gemini)로 전송돼요.</li>
            <li>닉네임은 가려서 보내지만, 메시지에 적힌 이름이나 전화번호 등은 그대로 전송돼요.</li>
            <li>사진과 파일의 내용은 보내지 않아요.</li>
            <li>하루 10번까지 요약할 수 있어요.</li>
          </ul>
        </div>

        <ErrorNotice v-if="error" class="summary-dialog__error" :error="error" retry @retry="run" />

        <template v-if="result && !loading">
          <p v-if="isEmpty" class="summary-empty">{{ emptyText }}</p>
          <div v-else class="summary-result">
            <p class="summary-result__text">{{ result.summary }}</p>
            <section v-if="result.decisions?.length">
              <h3 class="summary-result__heading">정해진 것</h3>
              <ul class="summary-list">
                <li v-for="(t, i) in result.decisions" :key="i">{{ t }}</li>
              </ul>
            </section>
            <section v-if="result.openQuestions?.length">
              <h3 class="summary-result__heading">아직 답이 없는 질문</h3>
              <ul class="summary-list">
                <li v-for="(t, i) in result.openQuestions" :key="i">{{ t }}</li>
              </ul>
            </section>
            <div class="summary-result__notes">
              <p>메시지 {{ result.messageCount }}개를 요약했어요.</p>
              <p v-if="result.hasOlder">대화가 길어 최근 메시지만 요약했어요. 그 전 대화는 들어 있지 않아요.</p>
              <p v-if="formatDateTime(result.createdAt)">만든 시각 {{ formatDateTime(result.createdAt) }}</p>
              <p>AI가 만들어 틀릴 수 있어요. 중요한 내용은 대화에서 확인해 주세요.</p>
            </div>
          </div>
        </template>
      </div>

      <!-- 진행과 완료는 늘 있는 아래 알림 영역 하나로 알린다. 도는 원은 눈으로만 본다 -->
      <div v-if="loading" aria-hidden="true">
        <LoadingBlock variant="spinner" />
      </div>
      <p class="summary-dialog__status" :class="{ 'sr-only': !loading }" role="status">
        {{ loading ? '대화를 요약하고 있어요. 1분 가까이 걸릴 수 있어요.' : doneText }}
      </p>

      <div class="summary-dialog__actions">
        <BaseButton ref="closeButton" variant="secondary" @click="close">닫기</BaseButton>
        <BaseButton v-if="showIntro" @click="run">요약하기</BaseButton>
        <BaseButton v-else-if="result && !loading && !error" @click="run">다시 요약하기</BaseButton>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.summary-dialog {
  width: min(520px, calc(100vw - 32px));
  max-width: none;
  max-height: none;
  padding: 0;
  border: 0;
  border-radius: var(--r-xl);
  background: var(--c-white);
  color: var(--c-ink);
}

.summary-dialog::backdrop {
  background: rgba(34, 48, 43, 0.45);
}

/* 긴 결과는 제목과 버튼을 남기고 가운데만 스크롤한다 */
.summary-dialog__body {
  position: relative;
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 32px);
  padding: 24px;
}

.summary-dialog__title {
  flex: 0 0 auto;
  font-size: 22px;
}

.summary-dialog__content {
  flex: 0 1 auto;
  min-height: 0;
  margin-top: 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-wrap: anywhere;
}

.summary-dialog__content:focus-visible {
  outline-offset: -3px;
}

.summary-intro,
.summary-empty,
.summary-dialog__status {
  color: var(--c-muted);
}

.summary-dialog__status {
  text-align: center;
}

.summary-list {
  margin: 8px 0 0;
  padding-left: 20px;
}

.summary-list li + li {
  margin-top: 4px;
}

.summary-dialog__error + .summary-result {
  margin-top: 16px;
}

.summary-result__text {
  white-space: pre-line;
}

.summary-result__heading {
  margin-top: 18px;
  font-size: 17px;
}

.summary-result__notes {
  margin-top: 18px;
  padding-top: 12px;
  border-top: 1px solid var(--c-line);
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.summary-dialog__actions {
  flex: 0 0 auto;
  margin-top: 24px;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
</style>
