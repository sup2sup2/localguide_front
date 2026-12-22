<script setup>
// 투어 카드를 가득 채우는 사진 보기. 이전·다음으로 넘기고, 돌아가기나 Esc로 투어 정보로 돌아간다.
// 부모 카드가 position: relative여야 하고, <Transition name="viewer">로 감싸면 작은 사진 자리에서 펼쳐지고 그 자리로 돌아간다.
import { computed, onMounted, ref } from 'vue'
import GuidePhoto from './GuidePhoto.vue'

const props = defineProps({
  /** [{ fileId }] 한 장 이상 */
  images: { type: Array, required: true },
  /** 대체 문구에 쓸 투어 제목 */
  title: { type: String, required: true },
  /** 카드가 이미 받아 둔 첫 사진의 주소 */
  firstUrl: { type: String, default: '' },
})

const emit = defineEmits(['close'])

const backButton = ref(null)
const at = ref(0)
/** 한 번 본 사진은 남겨 두어 다시 넘겨도 새로 받지 않는다 */
const seen = ref(new Set([0]))
const total = computed(() => props.images.length)

onMounted(() => backButton.value?.focus())

function go(delta) {
  if (total.value < 2) return
  at.value = (at.value + delta + total.value) % total.value
  seen.value = new Set(seen.value).add(at.value)
}
</script>

<template>
  <div
    class="viewer"
    role="group"
    :aria-label="`${title} 사진`"
    @keydown.esc.stop="emit('close')"
    @keydown.left.prevent="go(-1)"
    @keydown.right.prevent="go(1)"
  >
    <template v-for="(image, i) in images" :key="image.fileId">
      <GuidePhoto
        v-if="seen.has(i)"
        v-show="i === at"
        class="viewer__photo"
        :file-id="image.fileId"
        :loaded-url="i === 0 ? firstUrl : ''"
        :alt="total > 1 ? `${title} 사진 ${i + 1}` : `${title} 사진`"
      />
    </template>

    <button ref="backButton" type="button" class="viewer__back" @click="emit('close')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5M11 5l-7 7 7 7" /></svg>
      돌아가기
    </button>
    <template v-if="total > 1">
      <button type="button" class="viewer__move viewer__move--prev" aria-label="이전 사진" @click="go(-1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <button type="button" class="viewer__move viewer__move--next" aria-label="다음 사진" @click="go(1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
      </button>
      <p class="viewer__count" role="status"><span class="sr-only">사진 </span>{{ at + 1 }} / {{ total }}</p>
    </template>
  </div>
</template>

<style scoped>
.viewer {
  /* 카드 오른쪽 위에 있는 작은 사진(GuideCard의 guide-card__photo)의 크기 */
  --thumb: 96px;
  position: absolute;
  inset: 0;
  z-index: 2;
  border-radius: calc(var(--r-lg) - 1px);
  overflow: hidden;
  background: var(--c-tint-local);
}

/* 오른쪽 위 작은 사진에서 카드 전체로 펼쳐지고, 돌아갈 때는 그 자리로 줄어든다 */
.viewer-enter-active {
  animation: viewer-open 0.28s ease-out;
}

.viewer-leave-active {
  pointer-events: none;
  animation: viewer-open 0.28s ease-out reverse forwards;
}

@keyframes viewer-open {
  from {
    clip-path: inset(20px 20px calc(100% - 20px - var(--thumb)) calc(100% - 20px - var(--thumb)) round var(--r-md));
  }
  to {
    clip-path: inset(0 round var(--r-lg));
  }
}

@media (max-width: 640px) {
  .viewer {
    --thumb: 88px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .viewer-enter-active,
  .viewer-leave-active {
    animation: none;
  }
}

.viewer__photo {
  position: absolute;
  inset: 0;
}

.viewer__back,
.viewer__move {
  position: absolute;
  min-height: var(--tap);
  border: 0;
  background: rgb(255 255 255 / 0.92);
  color: var(--c-ink);
  cursor: pointer;
}

.viewer__back:hover,
.viewer__move:hover {
  background: var(--c-white);
}

.viewer__back {
  top: 12px;
  left: 12px;
  padding: 0 16px 0 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: var(--r-pill);
  font-weight: 700;
}

.viewer__move {
  top: 50%;
  width: var(--tap);
  margin-top: calc(var(--tap) / -2);
  padding: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
}

.viewer__move--prev {
  left: 12px;
}

.viewer__move--next {
  right: 12px;
}

.viewer svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.viewer__count {
  position: absolute;
  right: 12px;
  bottom: 12px;
  padding: 2px 10px;
  border-radius: var(--r-pill);
  background: rgb(34 48 43 / 0.8);
  color: var(--c-white);
  font-size: var(--fs-small);
  font-variant-numeric: tabular-nums;
}
</style>
