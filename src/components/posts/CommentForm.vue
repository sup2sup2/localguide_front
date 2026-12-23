<script setup>
// 댓글·답글 입력. 보내기는 부모가 준 submit이 하고, 성공하면 입력을 비운다.
// 쓰는 중에 로그아웃되면 글을 남긴 채 보내기를 막고 안내한다. 글(v-model)은 부모가 가진다.
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { textLength } from '@/components/courses/courseModel'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import { useAuthStore } from '@/stores/auth'
import { COMMENT_MAX } from './postModel'

const props = defineProps({
  label: { type: String, required: true },
  submitLabel: { type: String, required: true },
  /** (content: string) => Promise. 실패하면 던진다 */
  submit: { type: Function, required: true },
  /** 취소 버튼을 보인다(답글) */
  cancelable: { type: Boolean, default: false },
  /** 나타날 때 입력칸으로 포커스를 옮긴다(답글) */
  focusOnMount: { type: Boolean, default: false },
})

defineEmits(['cancel'])

const auth = useAuthStore()
// 입력칸은 v-model 대신 :value와 @input으로 잇는다. v-model은 한글을 조합하는 동안 글자 수를 늦게 센다.
const content = defineModel({ type: String, required: true })

const uid = useId()
const ids = { field: `comment-${uid}`, hint: `comment-hint-${uid}`, problem: `comment-problem-${uid}` }
const maxText = COMMENT_MAX.toLocaleString('ko-KR')

const field = ref(null)
const submitButton = ref(null)
const submitted = ref(false)
const error = ref(null)
const sending = ref(false)
const length = computed(() => textLength(content.value.trim()))
// 한 번 보내 본 뒤에는 고칠 때마다 다시 검사한다
const problem = computed(() => {
  if (!submitted.value) return ''
  if (!length.value) return '내용을 입력해 주세요.'
  return length.value > COMMENT_MAX ? `${maxText}자까지 쓸 수 있어요.` : ''
})

// 로그아웃하거나 다시 로그인하면 앞의 오류를 치운다. 쓰던 글은 남긴다.
// 세션이 끝나며 실패한 요청의 오류는 토큰을 비운 뒤에 오므로, 바로(sync) 비워야 그 이유가 지워지지 않는다.
watch(
  () => auth.user?.userId,
  () => {
    error.value = null
  },
  { flush: 'sync' },
)

async function onSubmit() {
  if (sending.value || !auth.isLoggedIn) return
  error.value = null
  submitted.value = true
  if (problem.value) {
    field.value?.focus()
    return
  }
  sending.value = true
  try {
    await props.submit(content.value.trim())
    content.value = ''
    submitted.value = false
  } catch (e) {
    error.value = e
  } finally {
    sending.value = false
  }
  if (!error.value) return
  // 보내는 동안 버튼이 꺼져 포커스가 빠졌으면 돌려준다
  await nextTick()
  if (document.activeElement === document.body) submitButton.value?.$el.focus()
}

onMounted(() => {
  if (props.focusOnMount) field.value?.focus()
})
</script>

<template>
  <form class="comment-form" @submit.prevent="onSubmit">
    <label :for="ids.field" class="comment-form__label">{{ label }}</label>
    <textarea
      :id="ids.field"
      ref="field"
      :value="content"
      class="input comment-form__field"
      rows="3"
      :readonly="sending"
      :aria-invalid="problem ? 'true' : undefined"
      :aria-describedby="problem ? `${ids.problem} ${ids.hint}` : ids.hint"
      @input="content = $event.target.value"
    ></textarea>
    <p v-if="problem" :id="ids.problem" class="comment-form__problem" role="alert">{{ problem }}</p>
    <SignedOutNotice v-if="!auth.isLoggedIn" :error="error" />
    <ErrorNotice v-else-if="error" :error="error" :message="error.notice" />
    <div class="comment-form__foot">
      <p :id="ids.hint" class="comment-form__hint">{{ length.toLocaleString('ko-KR') }}/{{ maxText }}자</p>
      <BaseButton v-if="cancelable" variant="ghost" size="sm" :disabled="sending" @click="$emit('cancel')">취소</BaseButton>
      <BaseButton ref="submitButton" type="submit" size="sm" :loading="sending" :disabled="!auth.isLoggedIn">{{ submitLabel }}</BaseButton>
    </div>
  </form>
</template>

<style scoped>
.comment-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.comment-form__label {
  font-weight: 700;
}

.comment-form__field {
  display: block;
  width: 100%;
  padding: 12px 14px;
  line-height: var(--lh-body);
  resize: vertical;
}

.comment-form__problem {
  font-size: var(--fs-sub);
  font-weight: 500;
  color: var(--c-error);
}

.comment-form__foot {
  display: flex;
  align-items: center;
  gap: 8px;
}

.comment-form__hint {
  margin-right: auto;
  font-size: var(--fs-small);
  color: var(--c-muted);
}
</style>
