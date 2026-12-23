<script setup>
// 대화 요약. 메시지가 외부 AI로 나가므로 안내를 먼저 보이고 "요약하기"를 눌러야 요청한다.
// 결과는 이 컴포넌트의 메모리에만 두고, 닫거나 방이 바뀌면 지운다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { getSummaryUsage, summarizeRoom } from '@/api/chat'
import { formatDateTime } from '@/utils/format'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import { createPressGuard } from '@/components/common/pressGuard'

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
/** 오늘 남은 횟수(SummaryUsage). 모르면 null이고 숫자를 보이지 않는다 */
const usage = ref(null)
/** 끝난 것을 보조기기에 알리는 문구 */
const doneText = ref('')

const isEmpty = computed(() => !!result.value && !result.value.summary)
const emptyText = computed(() =>
  result.value?.hasOlder ? '최근 메시지가 사진이나 파일뿐이라 요약할 글이 없어요.' : '요약할 대화가 없어요.',
)
const showIntro = computed(() => !loading.value && !error.value && !result.value)

const USER_LIMIT_TEXT = '오늘 요약을 모두 썼어요. 내일 다시 쓸 수 있어요.'
const SERVER_LIMIT_TEXT = '오늘은 요약을 쓴 사람이 많아 더 만들 수 없어요. 내일 다시 쓸 수 있어요.'
const BUSY_TEXT = '지금 다른 요약을 만들고 있어요. 잠시 뒤 다시 시도해 주세요.'

/** 새로 만들 수 없는 이유. BUSY는 곧 풀리므로 요청이 거절됐을 때만 알린다 */
const limitText = computed(() => {
  if (!usage.value) return ''
  if (usage.value.remaining <= 0) return USER_LIMIT_TEXT
  return usage.value.status === 'SERVER_LIMIT' ? SERVER_LIMIT_TEXT : ''
})
/** 요청이 횟수나 동시 실행 제한으로 거절됐는지 */
const refused = computed(() => error.value?.code === 'CHAT_SUMMARY_LIMITED')
/** 이유를 모르면 비워 두고, ErrorNotice가 여러 이유를 함께 적은 문구를 보인다 */
const errorText = computed(() => {
  if (!refused.value || !usage.value) return ''
  // 마지막 횟수로 만드는 중이면 끝난 뒤 그 요약을 볼 수 있다
  return usage.value.status === 'BUSY' ? BUSY_TEXT : limitText.value || BUSY_TEXT
})
/** 내일까지 다시 눌러도 소용없는 거절에는 "다시 시도"를 두지 않는다 */
const canRetry = computed(() => !refused.value || !errorText.value || errorText.value === BUSY_TEXT)

/** 버튼 위에 늘 보이는 남은 횟수 */
const usageText = computed(() => {
  if (loading.value) return ''
  const left = usage.value && !limitText.value ? `오늘 ${usage.value.remaining}번 더 요약할 수 있어요.` : limitText.value
  // 거절된 이유로 이미 보였으면 되풀이하지 않는다
  if (error.value) return errorText.value && errorText.value === limitText.value ? '' : left
  if (result.value?.reused) return `대화가 그대로라 앞서 만든 요약을 보여 드려요. 횟수는 줄지 않았어요. ${left}`.trim()
  if (!result.value && limitText.value) return `${left} 대화가 그대로면 앞서 만든 요약은 볼 수 있어요.`
  return left
})

// 닫기·방 이동·화면 이탈 때 1 늘린다. 늦게 온 응답을 버리는 데 쓴다.
let seq = 0
let controller = null
let usageController = null

/** 남은 횟수를 새로 받는다. 받지 못하면 모르는 것으로 둔다. 요약에는 영향을 주지 않는다 */
async function loadUsage() {
  forgetUsage()
  const ctrl = new AbortController()
  usageController = ctrl
  try {
    const data = await getSummaryUsage(props.roomId, { signal: ctrl.signal })
    if (usageController === ctrl) usage.value = data
  } catch {
    // 숫자 없이 보인다. 나간 방(404)인지는 요약을 요청할 때 알린다
  }
}

/** 받아 둔 횟수를 버리고, 오고 있는 응답도 쓰지 않는다 */
function forgetUsage() {
  usageController?.abort()
  usageController = null
  usage.value = null
}

function reset() {
  seq += 1
  controller?.abort()
  controller = null
  forgetUsage()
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
  forgetUsage()
  // 누른 버튼이 사라지므로 포커스를 남아 있는 닫기 버튼으로 옮긴다
  focusClose()
  try {
    const data = await summarizeRoom(props.roomId, { signal: ctrl.signal })
    if (mySeq !== seq) return
    result.value = data
    usage.value = data.usage ?? null
    loading.value = false
    doneText.value = isEmpty.value ? emptyText.value : '요약을 마쳤어요.'
    await nextTick()
    if (mySeq !== seq) return
    scrollToTop()
    contentEl.value?.focus({ preventScroll: true })
  } catch (e) {
    if (mySeq !== seq) return
    if (e?.code === 'CHAT_SUMMARY_LIMITED') {
      // 이유(내 횟수, 서버 전체, 만드는 중)는 남은 횟수를 봐야 안다
      await loadUsage()
      if (mySeq !== seq) return
    }
    loading.value = false
    if (e?.status === 404) emit('missing')
    else {
      error.value = e
      // 실패해도 횟수가 줄 수 있어 다시 받는다. 로그인이 끝났으면 받을 수 없다
      if (!refused.value && e?.status !== 401) loadUsage()
      await nextTick()
      if (mySeq === seq) scrollToTop() // 닫기 버튼까지 내려가 있으면 오류가 가려진다
    }
  }
}

// ----- 대화상자 (ConfirmDialog와 같은 방식) -----
const guard = createPressGuard()
// 요청을 시작하거나 마치면 버튼과 창 높이가 바뀐다. 누르려던 버튼 자리에 다른 버튼이 올 수 있어 다시 센다
watch(loading, guard.start)

/** 연 직후와 버튼 자리가 바뀐 직후의 누름을 무시한다. 누르며 옮겨 간 포커스는 닫기 버튼으로 되돌린다 */
function onClickCapture(e) {
  if (guard.block(e)) focusClose()
}

/** 보통은 가운데 칸이, 화면이 낮거나 글자가 크면 창 전체도 스크롤된다 */
function scrollToTop() {
  const el = contentEl.value
  if (el) el.scrollTop = el.parentElement.scrollTop = 0
}

function focusClose() {
  closeButton.value?.$el?.focus?.()
}

async function show() {
  const el = dialog.value
  if (!el || el.open) return
  returnFocusTo = document.activeElement
  if (typeof el.showModal === 'function') el.showModal()
  else el.setAttribute('open', '')
  loadUsage()
  guard.start()
  await nextTick()
  // 실수로 보내지 않도록 처음 포커스는 닫기 버튼에 둔다
  focusClose()
  scrollToTop() // 낮은 화면이나 큰 글자에서 포커스를 따라 내려가 외부 전송 안내를 지나치지 않게 한다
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
    @click.capture="onClickCapture"
    @cancel.prevent="close"
    @close="onNativeClose"
  >
    <div class="summary-dialog__body">
      <h2 :id="titleId" class="summary-dialog__title">대화 요약</h2>

      <div
        v-show="!loading"
        ref="contentEl"
        class="summary-dialog__content"
        :class="{ 'summary-dialog__content--short': !showIntro && (!result || isEmpty) }"
        role="region"
        :aria-labelledby="titleId"
        tabindex="0"
      >
        <div v-if="showIntro" :id="introId" class="summary-intro">
          <p>최근 메시지를 최대 300개까지 AI가 읽고 요약해요.</p>
          <ul class="summary-list">
            <li>메시지 내용이 외부 AI 서비스로 전송돼요.</li>
            <li>닉네임은 가려서 보내지만, 메시지에 적힌 이름이나 전화번호 등은 그대로 전송돼요.</li>
            <li>사진과 파일의 내용은 보내지 않아요.</li>
            <li>하루 {{ usage?.dailyLimit ?? 10 }}번까지 요약할 수 있어요. 대화가 그대로면 앞서 만든 요약을 보여 주고 횟수는 줄지 않아요.</li>
          </ul>
        </div>

        <ErrorNotice
          v-if="error"
          class="summary-dialog__error"
          :error="error"
          :message="errorText"
          :retry="canRetry"
          @retry="run"
        />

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
      <!-- 창을 연 뒤에 오거나 요약한 뒤에 바뀌므로 보조기기에도 알린다 -->
      <p class="summary-dialog__usage" :class="{ 'sr-only': loading }" role="status">{{ usageText }}</p>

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

/* 긴 결과는 제목과 버튼을 남기고 가운데만 스크롤한다. 글자를 키워 가운데 자리가 모자라면 창 전체도 스크롤한다 */
.summary-dialog__body {
  position: relative;
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 32px);
  padding: 24px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.summary-dialog__title {
  flex: 0 0 auto;
  font-size: 22px;
}

.summary-dialog__content {
  flex: 0 1 auto;
  min-height: 8em; /* 횟수 줄과 버튼에 밀려 사라지지 않게 남기는 자리. 안내와 결과는 늘 이보다 길다 */
  margin-top: 10px;
  overflow-y: auto;
  overflow-wrap: anywhere;
}

/* 오류나 빈 대화 안내만 있을 때. 짧으므로 줄이지도 늘리지도 않는다 */
.summary-dialog__content--short {
  flex-shrink: 0;
  min-height: 0;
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

/* 한 줄 자리를 비워 둬, 횟수가 늦게 와도 누르려던 버튼이 밀리지 않게 한다 */
.summary-dialog__usage {
  flex: 0 0 auto;
  min-height: 1lh;
  margin-top: 16px;
  font-weight: 600;
  overflow-wrap: anywhere;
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
  margin-top: 16px;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

/* 크게 확대했거나 가로로 눕힌 낮은 화면. 가운데만 따로 스크롤하면 보이는 자리가 좁아 창 전체만 스크롤한다 */
@media (max-height: 500px) {
  .summary-dialog__content {
    flex-shrink: 0;
  }
}
</style>
