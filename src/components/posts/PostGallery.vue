<script setup>
// 추천 글과 투어 사진 슬라이드. 한 장씩 크게 보여 주고 이전·다음으로 넘긴다.
// 사진은 볼 때 받는다. 한 번 본 사진은 남겨 두어 다시 넘겨도 새로 받지 않는다.
import { computed, ref, watch } from 'vue'
import PostPhoto from './PostPhoto.vue'

const props = defineProps({
  /** [{ fileId }] */
  images: { type: Array, required: true },
  /** 대체 문구에 쓸 글이나 투어 제목 */
  title: { type: String, required: true },
})

const index = ref(0)
const seen = ref(new Set([0]))
const total = computed(() => props.images.length)

watch(
  () => props.images.map((i) => i.fileId).join(),
  () => {
    index.value = 0
    seen.value = new Set([0])
  },
)

function go(delta) {
  index.value = (index.value + delta + total.value) % total.value
  seen.value = new Set(seen.value).add(index.value)
}
</script>

<template>
  <div class="gallery" role="group" aria-label="사진">
    <div class="gallery__stage">
      <template v-for="(image, i) in images" :key="image.fileId">
        <PostPhoto
          v-if="seen.has(i)"
          v-show="i === index"
          class="gallery__photo"
          :file-id="image.fileId"
          :alt="total > 1 ? `${title} 사진 ${i + 1}` : `${title} 사진`"
        />
      </template>
    </div>
    <div v-if="total > 1" class="gallery__nav">
      <button type="button" class="gallery__button" @click="go(-1)">
        <span class="sr-only">이전 사진</span>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M12.5 4l-6 6 6 6"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <p class="gallery__count" role="status">
        <span class="sr-only">{{ total }}장 중 {{ index + 1 }}번째 사진</span>
        <span aria-hidden="true">{{ index + 1 }} / {{ total }}</span>
      </p>
      <button type="button" class="gallery__button" @click="go(1)">
        <span class="sr-only">다음 사진</span>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M7.5 4l6 6-6 6"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.gallery__stage {
  aspect-ratio: 4 / 3;
  max-height: 520px;
  width: 100%;
  border-radius: var(--r-lg);
  overflow: hidden;
  background: var(--c-tint-local);
}

.gallery__photo {
  width: 100%;
  height: 100%;
}

/* 가로로 눕힌 휴대폰처럼 낮은 화면에서는 사진과 넘기는 버튼(약 64px)이 한눈에 보이게 줄인다.
   높이만 줄이면 위아래가 더 잘리므로 비율을 지켜 폭도 줄인다 */
@media (max-height: 600px) {
  .gallery__stage {
    width: min(100%, calc(max(180px, 100vh - 80px) * 4 / 3));
    width: min(100%, calc(max(180px, 100svh - 80px) * 4 / 3));
    margin-inline: auto;
  }
}

.gallery__nav {
  margin-top: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
}

.gallery__button {
  width: var(--tap);
  height: var(--tap);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--c-line-strong);
  border-radius: 50%;
  background: var(--c-white);
  color: var(--c-pine);
}

.gallery__button:hover {
  background: var(--c-sage);
}

.gallery__count {
  min-width: 4em;
  text-align: center;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
</style>
