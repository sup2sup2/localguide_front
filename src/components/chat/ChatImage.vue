<script setup>
import { nextTick, ref, watch } from 'vue'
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

/** 사진이 제 크기로 그려졌는지. 그 전에는 불러오는 자리와 같은 크기로 둔다 */
const shown = ref(false)
watch(url, () => {
  shown.value = false
})

async function onLoad() {
  shown.value = true
  await nextTick() // 대화방이 바뀐 높이로 맨 아래를 맞추게 한다
  emit('load')
}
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
      <img
        class="chat-image__img"
        :class="{ 'chat-image__img--pending': !shown }"
        :src="url"
        :alt="file.originalName || '보낸 사진'"
        @load="onLoad"
      />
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
/* 비율로만 줄이면 말풍선 폭이 원본 사진 폭으로 잡히므로 최대 폭은 여기에 둔다 */
.chat-image {
  max-width: 260px;
}

.chat-image__link {
  display: block;
  border-radius: var(--r-md);
  overflow: hidden;
}

.chat-image__img {
  display: block;
  max-width: 100%;
  max-height: 260px;
  min-height: var(--tap); /* 아주 긴 가로 사진도 누를 수 있게 한다. 넘치는 양옆은 잘리고, 누르면 전체가 보인다 */
  object-fit: cover;
  background: var(--c-sage);
}

/* 가로 사진(4:3)이 가장 크게 보일 때의 크기. 불러오는 동안과 실패했을 때도 같아야 대화가 덜 밀린다 */
.chat-image__box,
.chat-image__img--pending {
  width: 260px;
  max-width: 100%;
  aspect-ratio: 4 / 3;
}

.chat-image__box {
  border: 1px solid var(--c-line);
  border-radius: var(--r-md);
  background: var(--c-white);
}

.chat-image__box--error {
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
