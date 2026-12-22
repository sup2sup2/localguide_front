<script setup>
// 투어 사진 한 장. 자르지 않고 전체를 보이고, 남는 자리는 같은 사진을 흐리게 깔아 채운다. 크기는 부모가 정한다.
import { computed } from 'vue'
import { useBlobUrl } from '@/components/chat/useBlobUrl'
import BaseButton from '@/components/common/BaseButton.vue'

const props = defineProps({
  fileId: { type: String, required: true },
  alt: { type: String, required: true },
  /** 이미 받아 둔 사진 주소(blob:). 있으면 새로 받지 않는다 */
  loadedUrl: { type: String, default: '' },
})

const { url, loading, error, reload } = useBlobUrl(() => (props.loadedUrl ? null : props.fileId))
const shown = computed(() => props.loadedUrl || url.value)
// 지워졌거나 볼 권한이 없으면(404) 다시 받아도 같으므로 버튼을 두지 않는다
const unavailable = computed(() => error.value?.status === 404)
</script>

<template>
  <div class="tour-photo">
    <template v-if="shown">
      <img class="tour-photo__back" :src="shown" alt="" aria-hidden="true" />
      <img class="tour-photo__img" :src="shown" :alt="alt" />
    </template>
    <p v-else-if="loading" class="tour-photo__state">사진을 불러오는 중</p>
    <div v-else-if="error" class="tour-photo__state">
      <p>{{ unavailable ? '볼 수 없는 사진이에요.' : '사진을 불러오지 못했어요.' }}</p>
      <BaseButton v-if="!unavailable" variant="secondary" size="sm" @click="reload">다시 불러오기</BaseButton>
    </div>
  </div>
</template>

<style scoped>
.tour-photo {
  position: relative;
  overflow: hidden;
}

.tour-photo__img,
.tour-photo__back {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.tour-photo__img {
  object-fit: contain;
}

.tour-photo__back {
  object-fit: cover;
  filter: blur(24px) brightness(0.92);
  transform: scale(1.12);
}

.tour-photo__state {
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
