<script setup>
import BaseButton from '@/components/common/BaseButton.vue'
import { useBlobUrl } from './useBlobUrl'

// 채팅 이미지 썸네일. 다운로드에 Bearer가 필요해서 blob으로 받아 보여 준다.
// 누르면 새 탭에서 크게 본다.
const props = defineProps({
  /** {fileId, originalName, contentType, fileSize} */
  file: { type: Object, required: true },
})

const emit = defineEmits(['load'])

const { url, loading, error, reload } = useBlobUrl(() => props.file?.fileId || null)
</script>

<template>
  <div class="chat-image">
    <a
      v-if="url"
      class="chat-image__link"
      :href="url"
      target="_blank"
      rel="noopener"
    >
      <img class="chat-image__img" :src="url" :alt="file.originalName || '보낸 사진'" @load="emit('load')" />
      <span class="sr-only">(새 탭에서 크게 보기)</span>
    </a>
    <div v-else-if="loading" class="chat-image__box">
      <span class="sr-only">사진 불러오는 중</span>
    </div>
    <div v-else-if="error" class="chat-image__box chat-image__box--error">
      <p>사진을 불러오지 못했어요.</p>
      <BaseButton class="chat-image__retry" variant="secondary" size="sm" @click="reload">다시 불러오기</BaseButton>
    </div>
  </div>
</template>

<style scoped>
.chat-image__link {
  display: block;
  border-radius: var(--r-md);
  overflow: hidden;
}

.chat-image__img {
  display: block;
  max-width: min(260px, 100%);
  max-height: 260px;
  object-fit: cover;
  background: var(--c-sage);
}

.chat-image__box {
  width: 200px;
  height: 150px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-md);
  background: var(--c-white);
}

.chat-image__box--error {
  height: auto;
  min-height: 96px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  font-size: var(--fs-sub);
  color: var(--c-ink);
}

.chat-image__retry {
  align-self: flex-start;
}
</style>
