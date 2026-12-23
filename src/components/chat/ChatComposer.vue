<script setup>
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { textLength } from '@/components/courses/courseModel'
import { CHAT_FILE_ACCEPT, MAX_MESSAGE_LENGTH } from './chatUtils'

// 메시지 입력창. Enter로 보내고 Shift+Enter로 줄을 바꾼다. 한글 조합 중 Enter는 무시한다.
const props = defineProps({
  modelValue: { type: String, default: '' },
  /** 읽기 전용 방(상대 탈퇴 등). 입력을 모두 막는다 */
  readOnly: { type: Boolean, default: false },
  /** 실시간 연결 상태. 연결되지 않았으면 보내기·첨부를 막는다(글은 계속 쓸 수 있다) */
  connection: { type: String, default: 'connected' },
  /** 연결 상태 말고 보낼 수 없는 이유(로그아웃, 방 구독 거부, 전달 확인 중). 연결 상태보다 먼저 보인다 */
  blockedReason: { type: String, default: '' },
  /** 보낸 메시지가 돌아오기를 기다리는 중 */
  sending: { type: Boolean, default: false },
  /** 올리는 중인 파일 {name, progress(0~1)} */
  upload: { type: Object, default: null },
})

const emit = defineEmits(['update:modelValue', 'submit', 'pick', 'cancel-upload'])

const uid = useId()
const inputId = `chat-input-${uid}`
const countId = `chat-count-${uid}`
const reasonId = `chat-reason-${uid}`

const textarea = ref(null)
const fileInput = ref(null)

// 양 끝 공백은 지우고 보내므로 글자 수도 지운 뒤에 센다. 서버처럼 이모지 하나를 한 자로 센다
const length = computed(() => textLength(props.modelValue.trim()))
const remaining = computed(() => MAX_MESSAGE_LENGTH - length.value)
const over = computed(() => remaining.value < 0)
const blank = computed(() => props.modelValue.trim().length === 0)

const reason = computed(() => {
  if (props.readOnly) return '대화가 끝난 방이라 메시지를 보낼 수 없어요.'
  if (props.blockedReason) return props.blockedReason
  if (props.connection === 'connected') return ''
  if (props.connection === 'connecting') return '연결하는 중이에요. 연결되면 보낼 수 있어요.'
  return '연결이 끊겨 지금은 보낼 수 없어요. 다시 연결되면 보낼 수 있어요.'
})

const busy = computed(() => props.sending || !!props.upload)
const canSend = computed(() => !reason.value && !busy.value && !blank.value && !over.value)
const canAttach = computed(() => !reason.value && !busy.value)
const uploadPercent = computed(() => Math.round(Math.min(1, Math.max(0, props.upload?.progress || 0)) * 100))

const describedBy = computed(() => [countId, reason.value ? reasonId : ''].filter(Boolean).join(' '))

function resize() {
  const el = textarea.value
  if (!el) return
  // 재는 동안 잠깐 줄어든 높이 때문에 위 대화 영역이 늘었다 줄면 보던 위치가 밀린다. 감싼 칸의 높이를 붙들어 둔다.
  const field = el.parentElement
  field.style.minHeight = `${field.offsetHeight}px`
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  field.style.minHeight = ''
}

function onInput(e) {
  emit('update:modelValue', e.target.value)
  resize()
}

onMounted(resize) // 남겨 둔 초안이 여러 줄일 수 있다

// 부모가 값을 비우거나(보낸 뒤) 되돌리면(실패) 높이를 맞춘다
watch(
  () => props.modelValue,
  () => nextTick(resize),
)

function submit() {
  if (canSend.value) emit('submit')
}

function onKeydown(e) {
  if (e.key !== 'Enter') return
  // 한글 등 IME 조합 중 Enter는 글자 확정이다. 보내지 않는다.
  if (e.isComposing || e.keyCode === 229) return
  if (e.shiftKey) return
  e.preventDefault()
  submit()
}

function openPicker() {
  if (canAttach.value) fileInput.value?.click()
}

// 보내기·첨부 버튼은 disabled 대신 aria-disabled로 막는다.
// 누른 버튼이 disabled가 되면 포커스가 body로 빠지기 때문이다(보낸 직후 입력창이 비면 보내기 버튼이 막힌다).
function onSendClick(e) {
  if (!canSend.value) e.preventDefault()
}

function onFileChange(e) {
  const file = e.target.files?.[0]
  // 같은 파일을 다시 고를 수 있게 비운다
  e.target.value = ''
  if (file) emit('pick', file)
}

defineExpose({ focus: () => textarea.value?.focus() })
</script>

<template>
  <form class="composer" @submit.prevent="submit">
    <!-- 바깥 상자는 늘 두어 막히는 순간 보조기기가 이유를 읽게 한다 -->
    <div class="composer__status" role="status">
      <p v-if="reason" :id="reasonId" class="composer__reason">{{ reason }}</p>
    </div>

    <div v-if="upload" class="composer__upload">
      <!-- 시작만 알린다. 진행률은 progress 요소가 따로 가진다(숫자가 바뀔 때마다 읽지 않게). -->
      <p class="composer__upload-text">
        <span class="composer__uploading" role="status">
          <span class="composer__upload-name" :title="upload.name">{{ upload.name }}</span> 올리는 중
        </span>
        <span class="composer__percent" aria-hidden="true">{{ uploadPercent }}%</span>
      </p>
      <progress class="composer__progress" max="100" :value="uploadPercent" aria-label="올리기 진행률"></progress>
      <button type="button" class="composer__cancel" @click="emit('cancel-upload')">올리기 취소</button>
    </div>

    <div class="composer__row">
      <button
        type="button"
        class="composer__attach"
        :aria-disabled="canAttach ? undefined : 'true'"
        aria-label="파일 첨부"
        :aria-describedby="reason ? reasonId : undefined"
        @click="openPicker"
      >
        <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
          <path
            d="M17.5 10.5l-6.8 6.8a4.2 4.2 0 01-6-6l7.4-7.4a2.8 2.8 0 014 4l-7.3 7.3a1.4 1.4 0 01-2-2l6.6-6.6"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <input
        ref="fileInput"
        class="composer__file"
        type="file"
        :accept="CHAT_FILE_ACCEPT"
        hidden
        tabindex="-1"
        @change="onFileChange"
      />

      <div class="composer__field">
        <label :for="inputId" class="sr-only">메시지</label>
        <textarea
          :id="inputId"
          ref="textarea"
          class="composer__input"
          rows="1"
          placeholder="메시지 입력"
          :value="modelValue"
          :disabled="readOnly"
          :aria-describedby="describedBy"
          :aria-invalid="over ? 'true' : undefined"
          @input="onInput"
          @keydown="onKeydown"
        ></textarea>
        <p :id="countId" class="composer__count" :class="{ 'is-over': over }">
          <template v-if="over">{{ MAX_MESSAGE_LENGTH }}자를 {{ -remaining }}자 넘었어요</template>
          <template v-else>남은 글자 {{ remaining }}</template>
        </p>
      </div>

      <button
        type="submit"
        class="composer__send"
        :aria-disabled="canSend ? undefined : 'true'"
        :aria-busy="sending ? 'true' : undefined"
        :aria-describedby="reason ? reasonId : undefined"
        @click="onSendClick"
      >
        {{ sending ? '보내는 중' : '보내기' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px calc(12px + var(--safe-bottom, 0px)); /* --safe-bottom은 화면을 덮을 때만 ChatRoomView가 정한다 */
  border-top: 1px solid var(--c-line);
  background: var(--c-white);
}

.composer__status:empty {
  display: none;
}

.composer__reason {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.composer__upload {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding: 8px 12px;
  border-radius: var(--r-md);
  background: var(--c-sage);
  font-size: var(--fs-sub);
}

.composer__upload-text {
  flex: 1 1 200px;
  display: flex;
  gap: 8px;
  min-width: 0;
}

/* 긴 이름이 여러 줄이 되면 대화가 가려진다 */
.composer__uploading {
  display: flex;
  gap: 4px;
  min-width: 0;
  white-space: nowrap;
}

.composer__upload-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.composer__percent {
  flex: 0 0 auto;
  font-weight: 700;
}

.composer__progress {
  flex: 1 1 120px;
  height: 8px;
  accent-color: var(--c-pine);
}

.composer__cancel {
  min-height: var(--tap);
  padding: 0 8px;
  border: 0;
  background: none;
  color: var(--c-pine);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.composer__row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.composer__attach {
  flex: 0 0 auto;
  width: 48px;
  height: 48px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-md);
  background: var(--c-white);
  color: var(--c-pine);
}

.composer__attach:hover:not([aria-disabled='true']) {
  background: var(--c-sage);
}

.composer__field {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.composer__input {
  width: 100%;
  min-height: 48px;
  /* 낮은 창에서는 대화와 글자 수 줄이 밀려나지 않게 두 줄 남짓까지 줄인다 */
  max-height: clamp(76px, calc(100dvh - 425px), 160px);
  padding: 11px 14px;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-md);
  background: var(--c-white);
  line-height: 1.5;
  resize: none;
}

.composer__input:disabled {
  background: var(--c-chip);
  color: var(--c-muted);
  cursor: not-allowed;
}

.composer__input[aria-invalid='true'] {
  border-color: var(--c-error);
}

.composer__count {
  align-self: flex-end;
  font-size: 12px;
  color: var(--c-muted);
}

.composer__count.is-over {
  color: var(--c-error);
  font-weight: 700;
}

.composer__send {
  flex: 0 0 auto;
  min-width: 72px;
  height: 48px;
  padding: 0 16px;
  border: 0;
  border-radius: var(--r-md);
  background: var(--c-pine);
  color: var(--c-white);
  font-weight: 700;
}

.composer__send:hover:not([aria-disabled='true']) {
  background: var(--c-pine-dark);
}

.composer__attach[aria-disabled='true'],
.composer__send[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.55;
}

/* 화면을 크게 확대한 폭. 입력칸이 한 줄을 다 쓰고 버튼은 그 아래에 둔다 */
@media (max-width: 280px) {
  .composer__row {
    flex-wrap: wrap;
    justify-content: space-between;
  }

  .composer__field {
    order: -1;
    flex-basis: 100%;
  }
}

/* 가로로 눕힌 휴대폰에 자판이 뜬 높이. ChatRoomView의 같은 조건과 함께 대화가 보일 자리를 남긴다 */
@media (max-height: 320px) {
  .composer {
    gap: 4px;
    padding-block: 4px calc(4px + var(--safe-bottom, 0px));
  }

  .composer__attach,
  .composer__send {
    height: var(--tap);
  }

  .composer__attach {
    width: var(--tap);
  }

  .composer__input {
    min-height: var(--tap);
    padding-block: 9px;
  }

  /* 보조기기는 aria-describedby로 계속 읽는다. 한도를 넘으면 다시 보인다 */
  .composer__count:not(.is-over) {
    display: none;
  }
}
</style>
