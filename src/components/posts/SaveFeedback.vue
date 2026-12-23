<script setup>
// 노트·투어·코스 저장 구역의 안내: 저장 오류, 로그아웃, 결과를 모르는 등록을 다시 보낼 때의 질문(usePhotoSave.js).
import { computed, watch } from 'vue'
import { formatDateTime } from '@/utils/format'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import { useAuthStore } from '@/stores/auth'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  /** 저장하는 것의 이름: 노트, 투어, 코스 */
  name: { type: String, required: true },
  error: { type: Object, default: null },
  /** error 대신 보일 문구 */
  message: { type: String, default: '' },
  /** 내용이 같은 것을 하나 찾았을 때, 그것이 맞으면 어떻게 되는지. 없으면 지금 쓴 내용을 저장한다고 알린다 */
  foundHint: { type: String, default: '' },
  /** usePhotoSave의 question */
  question: { type: Object, default: null },
  /** (id: string) => 상세 주소 */
  pathOf: { type: Function, required: true },
  /** 질문을 닫은 뒤 포커스를 돌려줄 버튼(BaseButton) */
  returnTo: { type: Object, default: null },
})

const auth = useAuthStore()
const signedOut = computed(() => !auth.isLoggedIn && !auth.signedOutHere)

const found = computed(() => props.question?.found || [])
const title = computed(() => {
  if (!found.value.length) return '다시 보낼까요?'
  return found.value.length === 1 ? `앞에서 보낸 ${props.name}인가요?` : `같은 ${props.name}가 여러 개 있어요`
})
const confirmLabel = computed(() => {
  if (!found.value.length) return '다시 보내기'
  return found.value.length === 1 ? `네, 이 ${props.name}예요` : '새로 올리기'
})

// 저장하는 동안 버튼이 꺼져 있어 창이 돌려줄 포커스가 없다
watch(
  () => props.question,
  (now, before) => {
    if (!before || now) return
    setTimeout(() => {
      const el = document.activeElement
      if (!el || el === document.body) props.returnTo?.$el?.focus?.()
    })
  },
)
</script>

<template>
  <SignedOutNotice
    v-if="signedOut"
    v-bind="$attrs"
    :error="error"
    message="로그아웃돼 지금은 저장할 수 없어요. 다른 탭에서 같은 계정으로 로그인한 뒤 다시 확인하면 이어서 저장할 수 있어요."
  />
  <ErrorNotice v-else-if="error" v-bind="$attrs" :error="error" :message="message" />
  <ConfirmDialog
    :open="!!question"
    :title="title"
    :confirm-label="confirmLabel"
    @cancel="question?.answer(null)"
    @confirm="question?.answer(found.length === 1 ? 'use' : 'new')"
  >
    <p v-if="!found.length">
      아직 저장된 {{ name }}가 보이지 않아요. 앞에서 보낸 것이 늦게 저장될 수 있어, 다시 보내면 같은 {{ name }}가 두 개가 될 수
      있어요.
    </p>
    <template v-else>
      <p v-if="found.length === 1">
        내용이 같은 {{ name }}가 이미 있어요.
        {{ foundHint || `앞에서 보낸 ${name}가 맞으면 지금 쓴 내용을 여기에 저장해요.` }}
      </p>
      <p v-else>내용이 같은 {{ name }}가 있어 어느 것이 앞에서 보낸 것인지 알 수 없어요. 새로 올리기 전에 확인해 주세요.</p>
      <ul class="found" role="list">
        <li v-for="f in found" :key="f.id">
          <RouterLink :to="pathOf(f.id)" target="_blank">{{ f.title }}</RouterLink>
          <span class="found__time">{{ formatDateTime(f.createdAt) }}에 올림, 새 탭에서 열려요</span>
        </li>
      </ul>
      <BaseButton v-if="found.length === 1" variant="ghost" size="sm" @click="question?.answer('new')">
        아니요, 새로 올리기
      </BaseButton>
    </template>
  </ConfirmDialog>
</template>

<style scoped>
.found {
  margin: 12px 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  list-style: none;
}

.found a {
  overflow-wrap: anywhere;
}

.found__time {
  display: block;
  font-size: var(--fs-small);
  color: var(--c-muted);
}
</style>
