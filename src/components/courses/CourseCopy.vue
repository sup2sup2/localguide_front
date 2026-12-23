<script setup>
// "내 코스로 복사" 버튼과 그 결과 안내. 남의 코스에만 둔다. 상태는 화면의 useCourseCopy가 갖는다.
import { computed, nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import SaveFeedback from '@/components/posts/SaveFeedback.vue'
import { useAuthStore } from '@/stores/auth'

const props = defineProps({
  /** useCourseCopy()의 결과 */
  copy: { type: Object, required: true },
  variant: { type: String, default: 'primary' },
  block: { type: Boolean, default: false },
})

const auth = useAuthStore()
const route = useRoute()
const button = ref(null)
const loginTo = computed(() => ({ path: '/login', query: { redirect: route.fullPath } }))
const busy = computed(() => props.copy.busy.value)
const error = computed(() => props.copy.error.value)
const message = computed(() => props.copy.message.value)
const question = computed(() => props.copy.question.value)
const pathOf = (id) => `/courses/${encodeURIComponent(id)}`

async function onCopy() {
  await props.copy.copy()
  if (!error.value) return
  // 하는 동안 버튼이 꺼져 포커스가 빠졌으면 돌려준다
  await nextTick()
  const el = document.activeElement
  if (!el || el === document.body) button.value?.$el?.focus?.()
}
</script>

<template>
  <div class="copy">
    <BaseButton v-if="auth.isLoggedIn" ref="button" :variant="variant" :block="block" :loading="busy" @click="onCopy">
      {{ busy ? '복사하는 중' : '내 코스로 복사' }}
    </BaseButton>
    <BaseButton v-else :variant="variant" :block="block" :to="loginTo">
      내 코스로 복사<span class="sr-only">(로그인하면 할 수 있어요)</span>
    </BaseButton>
    <ErrorNotice v-if="error && auth.isLoggedIn" class="copy__notice" :error="error" :message="message" />
    <SignedOutNotice
      v-else-if="error"
      class="copy__notice"
      :error="error"
      message="로그아웃돼 복사하지 못했어요. 로그인한 뒤 다시 눌러 주세요."
      view-only
    />
    <SaveFeedback
      v-if="question"
      name="코스"
      found-hint="앞에서 복사한 코스가 맞으면 새로 만들지 않고 이 코스를 열어요."
      :question="question"
      :path-of="pathOf"
      :return-to="button"
    />
  </div>
</template>

<style scoped>
.copy__notice {
  margin-top: 12px;
}
</style>
