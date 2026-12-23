<script setup>
// 닉네임 보기와 바꾸기(인라인 편집).
// - 입력을 멈추면(디바운스) 형식을 검사하고 check-nickname으로 쓸 수 있는지 알려 준다.
// - 늦게 도착한 확인 응답은 순번으로 걸러 마지막 입력의 결과만 보여 준다.
// - 저장하면 응답으로 스토어의 내 정보를 바꾼다.
import { computed, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import { checkNickname, updateNickname } from '@/api/users'
import { messageOf } from '@/api/errors'
import { useAuthStore } from '@/stores/auth'
import BaseButton from '@/components/common/BaseButton.vue'
import { NICKNAME_RULE, isValidNickname, nicknameProblem } from './nickname'

const props = defineProps({
  /** 입력을 멈춘 뒤 확인까지 기다리는 시간(ms) */
  debounce: { type: Number, default: 400 },
})

const auth = useAuthStore()
const uid = useId()
const inputId = `nick-input-${uid}`
const ruleId = `nick-rule-${uid}`
const statusId = `nick-status-${uid}`
const errorId = `nick-error-${uid}`

const nickname = computed(() => auth.user?.nickname || '')
/** 자동 생성 닉네임(#1 접미사 등)처럼 지금 규칙에 맞지 않는 닉네임 */
const needsChange = computed(() => !!nickname.value && !isValidNickname(nickname.value))

const editing = ref(false)
const draft = ref('')
const fieldError = ref('')
/** idle | checking | available | taken | same */
const checkState = ref('idle')
const saving = ref(false)
const savedMessage = ref('')

const inputEl = ref(null)
const editButton = ref(null)

let timer = null
let checkSeq = 0

const value = computed(() => draft.value.trim())

const statusText = computed(() => {
  switch (checkState.value) {
    case 'checking':
      return '쓸 수 있는지 확인하고 있어요.'
    case 'available':
      return '쓸 수 있는 닉네임이에요.'
    case 'taken':
      return '이미 쓰고 있는 닉네임이에요. 다른 닉네임을 입력해 주세요.'
    case 'same':
      return '지금 쓰고 있는 닉네임이에요.'
    default:
      return ''
  }
})

const invalid = computed(() => !!fieldError.value || checkState.value === 'taken')

const describedBy = computed(() =>
  [ruleId, statusText.value ? statusId : null, fieldError.value ? errorId : null].filter(Boolean).join(' '),
)

function stopChecking() {
  clearTimeout(timer)
  timer = null
  checkSeq += 1
}

async function startEdit() {
  draft.value = needsChange.value ? '' : nickname.value
  fieldError.value = ''
  checkState.value = 'idle'
  savedMessage.value = ''
  editing.value = true
  await nextTick()
  inputEl.value?.focus()
}

async function closeEdit() {
  stopChecking()
  editing.value = false
  await nextTick()
  editButton.value?.$el?.focus?.()
}

function cancel() {
  if (saving.value) return
  closeEdit()
}

/** 한글을 조합하는 중의 Esc는 조합만 끝내므로 편집을 닫지 않는다 */
function onEsc(e) {
  if (e.isComposing || e.keyCode === 229) return
  e.preventDefault()
  cancel()
}

async function runCheck(v, seq) {
  const problem = nicknameProblem(v)
  if (problem) {
    if (seq === checkSeq) fieldError.value = problem
    return
  }
  if (v === nickname.value) {
    if (seq === checkSeq) checkState.value = 'same'
    return
  }
  checkState.value = 'checking'
  try {
    const res = await checkNickname(v)
    if (seq !== checkSeq) return // 그사이 입력이 바뀌었다
    checkState.value = res?.available ? 'available' : 'taken'
  } catch (e) {
    if (seq !== checkSeq) return
    checkState.value = 'idle'
    // 형식 오류만 알려 준다. 네트워크 오류 등은 저장할 때 서버가 다시 확인한다.
    if (e?.code === 'INVALID_NICKNAME') fieldError.value = messageOf(e)
  }
}

// v-model은 한글을 조합하는 동안 값을 늦게 받으므로 직접 읽는다. 늦으면 앞 글자까지만 확인을 요청한다.
function onInput(e) {
  draft.value = e.target.value
  stopChecking()
  fieldError.value = ''
  checkState.value = 'idle'
  const v = value.value
  if (!v) return
  const seq = checkSeq
  timer = setTimeout(() => runCheck(v, seq), props.debounce)
}

async function fail(message) {
  fieldError.value = message
  await nextTick()
  inputEl.value?.focus()
}

async function save() {
  if (saving.value) return
  const v = value.value
  const known = checkState.value
  stopChecking()
  fieldError.value = ''

  const problem = nicknameProblem(v)
  if (problem) {
    checkState.value = 'idle'
    await fail(problem)
    return
  }
  if (v === nickname.value) {
    await closeEdit()
    return
  }
  if (known === 'taken') {
    checkState.value = 'idle'
    await fail(messageOf('DUPLICATE_NICKNAME'))
    return
  }

  checkState.value = 'idle'
  saving.value = true
  try {
    const me = await updateNickname(v)
    if (auth.isLoggedIn) auth.user = { ...auth.user, ...me }
    saving.value = false
    await closeEdit()
    // 알림 영역이 먼저 화면에 생긴 뒤 글을 넣어야 보조기기가 읽는다
    savedMessage.value = `닉네임을 ${me?.nickname ?? v}(으)로 바꿨어요.`
  } catch (e) {
    saving.value = false
    await fail(messageOf(e))
  }
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="nick">
    <template v-if="!editing">
      <div class="nick__view">
        <span class="nick__value">{{ nickname || '닉네임 없음' }}</span>
        <BaseButton ref="editButton" variant="secondary" size="sm" @click="startEdit">닉네임 바꾸기</BaseButton>
      </div>
      <p v-if="needsChange" class="nick__hint">
        자동으로 만든 닉네임이라 기호가 들어 있어요. 쓰고 싶은 닉네임으로 바꿔 보세요.
      </p>
      <p class="nick__saved" role="status">{{ savedMessage }}</p>
    </template>

    <form v-else class="nick__form" novalidate @submit.prevent="save">
      <label :for="inputId" class="nick__label">새 닉네임</label>
      <input
        :id="inputId"
        ref="inputEl"
        :value="draft"
        class="input nick__input"
        type="text"
        autocomplete="off"
        spellcheck="false"
        :aria-describedby="describedBy"
        :aria-invalid="invalid ? 'true' : undefined"
        :readonly="saving"
        @input="onInput"
        @keydown.esc="onEsc"
      />
      <p :id="ruleId" class="nick__rule">{{ NICKNAME_RULE }}</p>
      <p :id="statusId" :class="['nick__status', `is-${checkState}`]" role="status">{{ statusText }}</p>
      <p v-if="fieldError" :id="errorId" class="nick__error" role="alert">{{ fieldError }}</p>
      <div class="nick__actions">
        <BaseButton type="submit" size="sm" :loading="saving">저장하기</BaseButton>
        <BaseButton variant="ghost" size="sm" :disabled="saving" @click="cancel">취소</BaseButton>
      </div>
    </form>
  </div>
</template>

<style scoped>
.nick__view {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
}

.nick__value {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: 24px;
  line-height: 1.35;
  min-width: 0;
}

.nick__hint {
  margin-top: 10px;
  padding: 10px 14px;
  border-radius: var(--r-sm);
  background: var(--c-tag-local-bg);
  color: var(--c-tag-local-fg);
  font-size: var(--fs-sub);
}

.nick__saved:empty {
  margin: 0;
}
.nick__saved {
  margin-top: 8px;
  font-size: var(--fs-sub);
  color: var(--c-pine);
}

.nick__label {
  display: block;
  font-weight: 700;
}

.nick__input {
  margin-top: 6px;
  width: 100%;
  max-width: 320px;
  font-size: 16px;
}
.nick__input[aria-invalid='true'] {
  border-color: var(--c-error);
}

.nick__rule {
  margin-top: 6px;
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.nick__status {
  margin-top: 4px;
  font-size: var(--fs-sub);
  min-height: 1em;
}
.nick__status:empty {
  margin-top: 0;
}
.nick__status.is-available {
  color: var(--c-pine);
  font-weight: 700;
}
.nick__status.is-taken {
  color: var(--c-error);
  font-weight: 700;
}
.nick__status.is-checking,
.nick__status.is-same {
  color: var(--c-muted);
}

.nick__error {
  margin-top: 4px;
  font-size: var(--fs-sub);
  font-weight: 700;
  color: var(--c-error);
}

.nick__actions {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
