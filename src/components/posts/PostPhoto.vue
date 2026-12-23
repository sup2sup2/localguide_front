<script setup>
// 업로드한 사진 한 장. 다운로드에 Bearer가 필요할 수 있어 blob으로 받아 보여 준다. 크기는 부모가 정한다.
import { computed, ref, watch } from 'vue'
import BaseButton from '@/components/common/BaseButton.vue'
import { useBlobUrl } from '@/components/chat/useBlobUrl'

const props = defineProps({
  fileId: { type: String, required: true },
  alt: { type: String, required: true },
  /** 누르면 새 탭에서 원본을 본다 */
  zoom: { type: Boolean, default: true },
})

const { url, loading, error, reload } = useBlobUrl(() => props.fileId)
// 지워졌거나 볼 권한이 없으면(404) 다시 받아도 같으므로 버튼을 두지 않는다
const unavailable = computed(() => error.value?.status === 404)

/** 세로로 길거나 옆으로 긴 사진이라 틀에 맞추며 많이 잘렸는지 */
const cropped = ref(false)
watch(url, () => (cropped.value = false))

function onLoad({ target: image }) {
  const photo = image.naturalWidth / image.naturalHeight
  const frame = image.clientWidth / image.clientHeight || 4 / 3 // 숨겨진 채 받으면 크기가 0이다
  cropped.value = Math.min(photo / frame, frame / photo) < 0.8 // 보이는 부분이 80%보다 적다
}
</script>

<template>
  <div class="photo">
    <a v-if="url && zoom" class="photo__link" :href="url" target="_blank" rel="noopener">
      <img class="photo__img" :src="url" :alt="alt" @load="onLoad" />
      <template v-if="cropped">
        <span class="photo__whole">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M8.5 1.5h4v4M5.5 12.5h-4v-4M12.5 1.5L8 6M1.5 12.5L6 8" />
          </svg>
          사진 전체 보기
        </span>
        <span class="sr-only">(새 탭)</span>
      </template>
      <span v-else class="sr-only">(새 탭에서 크게 보기)</span>
    </a>
    <img v-else-if="url" class="photo__img" :src="url" :alt="alt" />
    <span v-else-if="loading" class="sr-only">사진 불러오는 중</span>
    <div v-else-if="error" class="photo__error">
      <p>{{ unavailable ? '볼 수 없는 사진이에요.' : '사진을 불러오지 못했어요.' }}</p>
      <BaseButton v-if="!unavailable" variant="secondary" size="sm" @click="reload">다시 불러오기</BaseButton>
    </div>
  </div>
</template>

<style scoped>
.photo {
  position: relative;
}

.photo__link {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
}

/* 부모가 모서리를 자르므로(overflow: hidden) 포커스 링은 안쪽에 그린다 */
.photo__link:focus-visible {
  outline-offset: -3px;
  box-shadow: none;
}

.photo__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.photo__whole {
  position: absolute;
  right: 12px;
  bottom: 12px;
  padding: 3px 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: var(--r-pill);
  background: rgb(34 48 43 / 0.8);
  color: var(--c-white);
  font-size: var(--fs-small);
}

.photo__whole svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.photo__error {
  height: 100%;
  padding: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
  font-size: var(--fs-sub);
}
</style>
