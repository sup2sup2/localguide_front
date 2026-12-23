<script>
/** 다시 시도한 뒤 포커스를 옮겨 둔 곳({ area, el }). 또 실패해 같은 구역에 안내가 새로 생기면 버튼으로 돌려준다 */
let placed = null
</script>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { messageOf } from '@/api/errors'
import BaseButton from './BaseButton.vue'

const props = defineProps({
  /** 직접 쓸 문구. 없으면 error에서 만든다 */
  message: { type: String, default: '' },
  /** ApiError 등. messageOf로 문구를 만든다 */
  error: { type: [Object, String], default: null },
  /** "다시 시도" 버튼을 보인다 */
  retry: { type: Boolean, default: false },
  retryLabel: { type: String, default: '다시 시도' },
  retrying: { type: Boolean, default: false },
})

const emit = defineEmits(['retry'])

const text = computed(() => props.message || messageOf(props.error))

// 다시 시도를 누르면 버튼이 꺼지거나 안내가 사라져 포커스가 body로 빠진다.
// 스스로 포커스를 옮기는 화면이 먼저 하도록 한 박자 뒤에 보고, 빠져 있을 때만 옮긴다.
const AREA = 'section, dialog, main'
const root = ref(null)
/** 포커스가 있던 버튼을 눌렀을 때의 구역 */
let retriedIn = null

const button = () => root.value?.querySelector('.error-notice__retry')

function onRetry() {
  retriedIn = button() === document.activeElement ? root.value.closest(AREA) : null
  emit('retry')
}

function whenLost(move) {
  setTimeout(() => {
    const el = document.activeElement
    if (!el || el === document.body) move()
  })
}

/** 구역의 제목으로 옮긴다. 제목이 없으면 바깥 구역에서 찾고, 끝까지 없으면 본문으로 옮긴다 */
function focusHeading(from) {
  const area = from.isConnected ? from : document.getElementById('main')
  let el = area
  for (let a = area; a; a = a.parentElement?.closest(AREA)) {
    const heading = a.querySelector('h1, h2, h3')
    if (heading) {
      el = heading
      break
    }
  }
  if (!el) return
  if (!el.hasAttribute('tabindex')) el.tabIndex = -1
  el.focus({ preventScroll: true })
  placed = { area, el }
}

watch(
  () => props.retrying,
  async (retrying) => {
    if (retrying || !retriedIn) return
    await nextTick()
    if (!root.value) return // 안내가 사라졌으면 onUnmounted가 맡는다
    retriedIn = null
    whenLost(() => button()?.focus())
  },
)

onMounted(() => {
  if (!props.retry || !placed) return
  const { area, el } = placed
  if (document.activeElement !== el) placed = null
  else if (root.value.closest(AREA) === area) button()?.focus()
})

onUnmounted(() => {
  const area = retriedIn
  if (area) whenLost(() => focusHeading(area))
})
</script>

<template>
  <div ref="root" class="error-notice" role="alert">
    <svg class="error-notice__icon" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" stroke-width="1.6" />
      <path d="M10 5.5v5.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      <circle cx="10" cy="14" r="1.1" fill="currentColor" />
    </svg>
    <p class="error-notice__text">{{ text }}</p>
    <BaseButton
      v-if="retry"
      class="error-notice__retry"
      variant="secondary"
      size="sm"
      :loading="retrying"
      @click="onRetry"
    >
      {{ retryLabel }}
    </BaseButton>
  </div>
</template>

<style scoped>
.error-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  padding: 14px 16px;
  border-radius: var(--r-md);
  background: var(--c-error-bg);
  color: var(--c-error);
}

.error-notice__icon {
  flex: 0 0 auto;
}

.error-notice__text {
  flex: 1 1 200px;
  color: var(--c-ink);
}

.error-notice__retry {
  margin-left: auto;
}
</style>
