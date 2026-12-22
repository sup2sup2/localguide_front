<script setup>
// 관광지 사진. 한 장씩 크게 보이고, 두 장부터 넘기는 버튼과 작은 사진 줄을 붙인다.
import { computed, nextTick, ref, watch } from 'vue'
import SpotPhoto from '@/components/contents/SpotPhoto.vue'

const props = defineProps({
  /** 사진 주소. http(s)가 아니면 뺀다 */
  photos: { type: Array, default: () => [] },
})

const failed = ref(new Set())
const urls = computed(() => props.photos.filter((url) => /^https?:\/\//i.test(url) && !failed.value.has(url)))
const at = ref(0)
const strip = ref(null)

watch(
  () => props.photos,
  () => {
    failed.value = new Set()
    at.value = 0
  },
)

async function show(index) {
  at.value = (index + urls.value.length) % urls.value.length
  await nextTick()
  // 페이지는 움직이지 않고 작은 사진 줄만 옮긴다
  const thumb = strip.value?.children[at.value]
  if (thumb) strip.value.scrollTo?.({ left: thumb.offsetLeft - (strip.value.clientWidth - thumb.offsetWidth) / 2 })
}

/** 볼 수 없는 사진은 목록에서 뺀다 */
function drop(url) {
  failed.value = new Set([...failed.value, url])
  if (at.value >= urls.value.length) at.value = 0
}
</script>

<template>
  <section v-if="urls.length" class="gallery" aria-label="사진">
    <div class="gallery__stage">
      <SpotPhoto :src="urls[at]" @fail="drop(urls[at])" />
      <template v-if="urls.length > 1">
        <button type="button" class="gallery__move gallery__move--prev" aria-label="앞 사진" @click="show(at - 1)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <button type="button" class="gallery__move gallery__move--next" aria-label="다음 사진" @click="show(at + 1)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </button>
        <p class="gallery__count" role="status">
          <span class="sr-only">사진 </span>{{ at + 1 }} / {{ urls.length }}
        </p>
      </template>
    </div>

    <ul v-if="urls.length > 1" ref="strip" class="gallery__strip">
      <li v-for="(url, i) in urls" :key="url">
        <button
          type="button"
          class="gallery__thumb"
          :aria-label="`${i + 1}번째 사진`"
          :aria-current="i === at ? 'true' : undefined"
          @click="show(i)"
        >
          <img :src="url" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="drop(url)" />
        </button>
      </li>
    </ul>
    <p class="gallery__source">사진: 한국관광공사</p>
  </section>
</template>

<style scoped>
.gallery__stage {
  position: relative;
}

.gallery__move {
  position: absolute;
  top: 50%;
  width: var(--tap);
  height: var(--tap);
  margin-top: calc(var(--tap) / -2);
  padding: 0;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: rgb(255 255 255 / 0.9);
  color: var(--c-ink);
  cursor: pointer;
}

.gallery__move:hover {
  background: var(--c-white);
}

.gallery__move--prev {
  left: 12px;
}

.gallery__move--next {
  right: 12px;
}

.gallery__move svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.gallery__count {
  position: absolute;
  right: 12px;
  bottom: 12px;
  padding: 2px 10px;
  border-radius: var(--r-pill);
  background: rgb(34 48 43 / 0.8);
  color: var(--c-white);
  font-size: var(--fs-small);
}

.gallery__strip {
  position: relative;
  margin: 8px 0 0;
  /* 눌렀을 때의 테두리가 잘리지 않게 한다 */
  padding: 4px;
  list-style: none;
  display: flex;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: thin;
}

.gallery__thumb {
  display: block;
  width: 84px;
  height: 60px;
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  overflow: hidden;
  background: var(--c-tint-1);
  opacity: 0.7;
  cursor: pointer;
}

.gallery__thumb:hover {
  opacity: 1;
}

.gallery__thumb[aria-current] {
  opacity: 1;
  box-shadow: 0 0 0 3px var(--c-pine);
}

.gallery__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.gallery__source {
  margin-top: 4px;
  color: var(--c-muted);
  font-size: var(--fs-small);
}
</style>
