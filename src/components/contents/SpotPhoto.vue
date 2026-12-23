<script setup>
// 관광지 사진. 자르지 않고 전체를 보이고, 보이는 크기에 모자라면 더 큰 원본으로 바꿔 끼운다.
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  /** TourAPI firstImage. http(s) 주소가 아니면 아무것도 그리지 않는다 */
  src: { type: String, default: '' },
})
const emit = defineEmits([
  /** 사진을 받지 못했다 */
  'fail',
])

/** 사진을 받기 전의 틀 비율. 관광공사 사진은 대부분 3:2다 */
const DEFAULT_RATIO = 3 / 2
/** 세로 포스터는 정사각형 틀에, 옆으로 아주 긴 사진은 이 비율 틀에 담는다 */
const MIN_RATIO = 1
const MAX_RATIO = 2.4
/** 화면 배율은 여기까지만 센다. 그 위는 눈으로 구분하기 어려운데 받는 양만 늘어난다 */
const MAX_SCALE = 2

/** 지금 보이는 사진 주소. 볼 수 없으면 빈 문자열 */
const shown = ref('')
const ratio = ref(DEFAULT_RATIO)
const box = ref(null)
/** 원본은 사진마다 한 번만 찾는다 */
let searched = false
/** 원본이 필요해질 때까지 틀의 크기를 지켜본다(창을 넓히거나 접힌 화면을 펼 때) */
let observer = null

const frame = computed(() => ({ aspectRatio: String(Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio.value))) }))

watch(
  () => props.src,
  (src) => {
    shown.value = /^https?:\/\//i.test(src) ? src : ''
    ratio.value = DEFAULT_RATIO
    searched = false
    stopWatching()
  },
  { immediate: true },
)
onBeforeUnmount(stopWatching)

function stopWatching() {
  observer?.disconnect()
  observer = null
}

/** 받은 사진이 지금 보이는 크기보다 작은지. 세로 사진은 틀보다 좁게 보인다 */
function tooSmall(image) {
  const width = Math.min(box.value.clientWidth, box.value.clientHeight * ratio.value)
  return width * Math.min(window.devicePixelRatio || 1, MAX_SCALE) > image.naturalWidth
}

function loadOriginalIfNeeded(small) {
  if (searched || !box.value || !tooSmall(small)) return
  stopWatching()
  loadOriginal(small)
}

/**
 * TourAPI가 주는 사진(_image2_)은 관광공사가 폭 940px로 줄인 것이고, 같은 이름의 _image1_이 원본이다.
 * 문서에 있는 규칙이 아니고 원본이 없는 사진도 있으므로, 받아지고 더 클 때만 쓴다.
 */
function loadOriginal(small) {
  searched = true
  const url = small.currentSrc || small.src
  const original = url.replace(/_image2_(?=[^/]*$)/, '_image1_')
  if (original === url) return
  const from = props.src
  const image = new Image()
  image.referrerPolicy = 'no-referrer'
  image.onload = () => {
    if (props.src === from && image.naturalWidth > small.naturalWidth) shown.value = original
  }
  image.src = original
}

function onLoad(e) {
  const image = e.target
  if (image.naturalWidth > 0 && image.naturalHeight > 0) ratio.value = image.naturalWidth / image.naturalHeight
  if (searched) return
  stopWatching()
  if (typeof ResizeObserver === 'undefined') {
    loadOriginalIfNeeded(image)
    return
  }
  // 지켜보기 시작하면 바로 한 번 알려 준다. 그때는 새 비율이 틀에 반영되어 있다
  observer = new ResizeObserver(() => loadOriginalIfNeeded(image))
  observer.observe(box.value)
}

function onError() {
  // 원본을 바꿔 끼운 뒤에 실패하면 처음 사진으로 돌아간다
  if (shown.value !== props.src) {
    shown.value = props.src
    return
  }
  shown.value = ''
  emit('fail')
}
</script>

<template>
  <div v-if="shown" ref="box" class="photo" :style="frame" aria-hidden="true">
    <!-- 비율이 달라 남는 자리는 같은 사진을 흐리게 깔아 채운다 -->
    <img class="photo__back" :src="shown" alt="" decoding="async" referrerpolicy="no-referrer" />
    <img
      class="photo__img"
      :src="shown"
      alt=""
      decoding="async"
      referrerpolicy="no-referrer"
      @load="onLoad"
      @error="onError"
    />
  </div>
</template>

<style scoped>
.photo {
  position: relative;
  width: 100%;
  /* 낮은 화면에서는 사진과 그 아래 작은 사진 줄(약 76px)이 한눈에 보이게 줄인다 */
  max-height: min(560px, max(180px, 100vh - 92px));
  max-height: min(560px, max(180px, 100svh - 92px));
  border-radius: var(--r-lg);
  overflow: hidden;
  background: var(--c-tint-1);
}

.photo__img,
.photo__back {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.photo__img {
  object-fit: contain;
}

.photo__back {
  object-fit: cover;
  filter: blur(24px) brightness(0.92);
  transform: scale(1.12);
}
</style>
