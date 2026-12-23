<script setup>
// 화면 파일을 받지 못했다는 안내(router/viewLoad.js). 보던 화면이 있으면 그 위에 띄우고, 첫 화면이면 본문 자리를 채운다.
import { computed } from 'vue'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'

const props = defineProps({
  /** useViewLoad()의 결과 */
  load: { type: Object, required: true },
})

const failure = computed(() => props.load.failure.value)
const message = computed(() => {
  if (failure.value.unreachable) return '아직 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.'
  if (failure.value.blank) return '화면을 불러오지 못했어요. 다시 시도해 주세요.'
  return '화면을 불러오지 못했어요. 지금 화면은 그대로 두었어요.'
})

function close() {
  props.load.dismiss()
  // 누른 버튼이 사라지므로 포커스가 body로 빠지지 않게 본문으로 옮긴다
  document.getElementById('main')?.focus({ preventScroll: true })
}
</script>

<template>
  <div v-if="failure" :class="failure.blank ? 'container page view-load' : 'view-load view-load--over'">
    <h1 v-if="failure.blank" class="view-load__title">화면을 열지 못했어요</h1>
    <ErrorNotice :message="message" retry :retrying="load.retrying.value" @retry="load.retry" />
    <BaseButton v-if="!failure.blank" class="view-load__close" variant="ghost" size="sm" @click="close">닫기</BaseButton>
  </div>
</template>

<style scoped>
.view-load__title {
  margin-bottom: 20px;
}

/* 화면을 덮는 대화방(z-index 40)보다 위에 둔다 */
.view-load--over {
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  z-index: 60;
  width: min(560px, calc(100% - 32px));
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-md);
  background: var(--c-white);
  box-shadow: 0 6px 24px rgba(34, 48, 43, 0.22);
}

.view-load__close {
  align-self: flex-end;
}
</style>
