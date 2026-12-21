<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { downloadBlob } from '@/api/files'
import { messageOf } from '@/api/errors'
import { formatFileSize } from './chatUtils'

// 채팅 첨부 파일. 누르면 Bearer 요청으로 받아 원래 이름으로 저장한다.
const props = defineProps({
  /** {fileId, originalName, contentType, fileSize} */
  file: { type: Object, required: true },
  /** 내 말풍선 안(pine 바탕)인지 */
  mine: { type: Boolean, default: false },
})

const name = computed(() => props.file?.originalName || '첨부 파일')
const size = computed(() => formatFileSize(props.file?.fileSize))

const downloading = ref(false)
const error = ref('')
let pendingUrl = ''
let revokeTimer = null
let controller = null

function revokePending() {
  if (revokeTimer) clearTimeout(revokeTimer)
  revokeTimer = null
  if (pendingUrl) URL.revokeObjectURL(pendingUrl)
  pendingUrl = ''
}

async function download() {
  if (downloading.value || !props.file?.fileId) return
  downloading.value = true
  error.value = ''
  controller = new AbortController()
  try {
    const blob = await downloadBlob(props.file.fileId, { signal: controller.signal })
    revokePending()
    pendingUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = pendingUrl
    a.download = name.value
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
    // 브라우저가 저장을 시작할 시간을 둔 뒤 해제한다
    revokeTimer = setTimeout(revokePending, 1000)
  } catch (e) {
    if (e?.code !== 'CANCELED') error.value = messageOf(e)
  } finally {
    downloading.value = false
    controller = null
  }
}

onBeforeUnmount(() => {
  controller?.abort()
  revokePending()
})
</script>

<template>
  <div class="chat-file" :class="{ 'chat-file--mine': mine }">
    <button type="button" class="chat-file__button" :aria-busy="downloading ? 'true' : undefined" @click="download">
      <svg class="chat-file__icon" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <path d="M5 2.5h8l4.5 4.5v12.5H5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M13 2.5V7h4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
      </svg>
      <span class="chat-file__text">
        <span class="chat-file__name">{{ name }}</span>
        <span class="chat-file__size">{{ downloading ? '받는 중' : size }}</span>
      </span>
      <span class="sr-only">내려받기</span>
    </button>
    <p v-if="error" class="chat-file__error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.chat-file__button {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: var(--tap);
  max-width: 280px;
  padding: 8px 12px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-md);
  background: var(--c-white);
  color: var(--c-ink);
  text-align: left;
}

.chat-file__button:hover {
  border-color: var(--c-pine);
}

.chat-file--mine .chat-file__button {
  border-color: rgba(255, 255, 255, 0.4);
  background: var(--c-pine-dark);
  color: var(--c-white);
}

.chat-file__icon {
  flex: 0 0 auto;
}

.chat-file__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.chat-file__name {
  font-weight: 700;
  overflow-wrap: anywhere;
}

.chat-file__size {
  font-size: var(--fs-small);
  opacity: 0.85;
}

.chat-file__error {
  margin-top: 6px;
  font-size: var(--fs-small);
  color: var(--c-error);
}

.chat-file--mine .chat-file__error {
  color: var(--c-white);
}
</style>
