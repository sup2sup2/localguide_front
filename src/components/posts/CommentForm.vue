<script setup>
// 댓글·답글 입력. 보내기는 부모가 준 submit이 하고, 성공하면 입력을 비운다.
import { computed, onMounted, ref, useId } from 'vue'
import { textLength } from '@/components/courses/courseModel'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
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

const uid = useId()
const ids = { field: `comment-${uid}`, hint: `comment-hint-${uid}`, problem: `comment-problem-${uid}` }
const maxText = COMMENT_MAX.toLocaleString('ko-KR')

const field = ref(null)
const content = ref('')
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

async function onSubmit() {
  if (sending.value) return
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
      v-model="content"
      class="input comment-form__field"
      rows="3"
      :readonly="sending"
      :aria-invalid="problem ? 'true' : undefined"
      :aria-describedby="problem ? `${ids.problem} ${ids.hint}` : ids.hint"
    ></textarea>
    <p v-if="problem" :id="ids.problem" class="comment-form__problem" role="alert">{{ problem }}</p>
    <ErrorNotice v-if="error" :error="error" />
    <div class="comment-form__foot">
      <p :id="ids.hint" class="comment-form__hint">{{ length.toLocaleString('ko-KR') }}/{{ maxText }}자</p>
      <BaseButton v-if="cancelable" variant="ghost" size="sm" :disabled="sending" @click="$emit('cancel')">취소</BaseButton>
      <BaseButton type="submit" size="sm" :loading="sending">{{ submitLabel }}</BaseButton>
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
