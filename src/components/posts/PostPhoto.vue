<script setup>
// 업로드한 사진 한 장. 다운로드에 Bearer가 필요할 수 있어 blob으로 받아 보여 준다. 크기는 부모가 정한다.
import { computed } from 'vue'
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
</script>

<template>
  <div class="photo">
    <a v-if="url && zoom" class="photo__link" :href="url" target="_blank" rel="noopener">
      <img class="photo__img" :src="url" :alt="alt" />
      <span class="sr-only">(새 탭에서 크게 보기)</span>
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
