<script setup>
// 투어 카드를 가득 채우는 사진 보기. 이전·다음으로 넘기고, 돌아가기나 Esc로 투어 정보로 돌아간다.
// 부모 카드가 position: relative여야 한다. 작은 사진 자리에서 펼쳐지고 돌아가는 움직임은 photoZoom.js가 아래의 창, 사진, 버튼 칸을 움직여 만든다.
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

onMounted(() => {
  backButton.value?.focus({ preventScroll: true })
})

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
    <!-- 사진이 놓이는 자리. 카드가 길면 카드의 위쪽이다 -->
    <div class="viewer__stage" aria-hidden="true"></div>
    <div class="viewer__window">
      <div class="viewer__photos">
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
      </div>
    </div>

    <div class="viewer__controls">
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
  </div>
</template>

<style scoped>
.viewer {
  /* 사진이 놓이는 높이. 제목이 길어 카드가 화면보다 길어도 사진은 누른 자리 가까이에서 한눈에 보인다 */
  --stage: min(100%, 120cqi, 85vh);
  --stage: min(100%, 120cqi, 85svh);
  position: absolute;
  inset: 0;
  z-index: 2;
}

.viewer__window {
  position: absolute;
  inset: 0;
  border-radius: calc(var(--r-lg) - 1px);
  overflow: hidden;
  transform-origin: 0 0;
}

/* 사진과 흐린 배경을 한 번 그려 두고 움직인다. 바탕색을 창에 두면 모서리가 변할 때마다 창을 다시 그리므로 여기에 둔다 */
.viewer__photos {
  position: absolute;
  inset: 0;
  background: var(--c-tint-local);
  transform-origin: 0 0;
  will-change: transform;
}

/* 버튼 사이의 빈 곳은 아래 사진 칸(다시 불러오기)이 눌리게 한다 */
.viewer__controls {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.viewer__controls > button {
  pointer-events: auto;
}

.viewer__photo {
  position: absolute;
  inset: 0;
}

.viewer__stage {
  position: absolute;
  inset: 0 0 auto;
  height: var(--stage);
  scroll-margin-block: 12px;
}

.viewer__photo :deep(.tour-photo__img),
.viewer__photo :deep(.tour-photo__state) {
  height: var(--stage);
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
  top: calc(var(--stage) / 2);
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
  top: calc(var(--stage) - 12px);
  transform: translateY(-100%);
  padding: 2px 10px;
  border-radius: var(--r-pill);
  background: rgb(34 48 43 / 0.8);
  color: var(--c-white);
  font-size: var(--fs-small);
  font-variant-numeric: tabular-nums;
}
</style>
