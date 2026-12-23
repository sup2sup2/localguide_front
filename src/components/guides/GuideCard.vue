<script setup>
// 투어 목록 카드. 제목 링크를 카드 전체로 넓혀 어디를 눌러도 상세로 간다.
// 사진이 있으면 오른쪽 위에 첫 사진을 두고, 누르면 카드를 사진으로 채워 넘겨 본다.
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { useBlobUrl } from '@/components/chat/useBlobUrl'
import GuidePhotoViewer from './GuidePhotoViewer.vue'
import GuideStatusTag from './GuideStatusTag.vue'
import { formatFee, formatMeeting } from './guideModel'
import { createPhotoZoom } from './photoZoom'
import { useNearViewport } from './useNearViewport'

const props = defineProps({
  /** RecruitItem */
  item: { type: Object, required: true },
})

const to = computed(() => `/guides/${encodeURIComponent(props.item.recruitId)}`)
const images = computed(() => props.item.images || [])
const photoButton = ref(null)
// blob으로 받아 loading="lazy"를 쓸 수 없으므로 화면에 가까워진 카드만 받는다
const near = useNearViewport(photoButton)
const { url: firstUrl } = useBlobUrl(() => (near.value && images.value[0]?.fileId) || null)

const viewing = ref(false)
const zoom = createPhotoZoom(() => photoButton.value)
onBeforeUnmount(zoom.stop)
/** 여닫기 시작할 때의 스크롤 위치 */
let startedAt = 0

function openPhotos() {
  startedAt = window.scrollY
  viewing.value = true
}

async function closePhotos() {
  startedAt = window.scrollY
  viewing.value = false
  await nextTick()
  photoButton.value?.focus({ preventScroll: true })
}

/**
 * 카드가 화면에 걸쳐 있으면 다 보이는 데까지만 스크롤한다. 여닫는 움직임과 겹치지 않게 끝난 뒤에 하고,
 * 그사이 사용자가 스크롤했으면 하지 않는다.
 */
function reveal(target) {
  if (!target || window.scrollY !== startedAt) return
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView?.({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
}
</script>

<template>
  <article class="guide-card">
    <!-- 사진이 카드를 덮는 동안에는 뒤에 가려진 링크로 갈 수 없게 한다 -->
    <div class="guide-card__info" :inert="viewing || undefined">
      <div :class="['guide-card__text', { 'guide-card__text--photo': images.length }]">
        <p class="guide-card__kind">
          <GuideStatusTag :status="item.status" />
          <span class="muted">{{ item.regionName }}</span>
        </p>
        <h3 class="guide-card__title">
          <RouterLink :to="to" class="guide-card__link">{{ item.title }}</RouterLink>
        </h3>
        <dl class="guide-card__facts">
          <div>
            <dt>일시</dt>
            <dd>{{ formatMeeting(item.meetingAt) }}</dd>
          </div>
          <div>
            <dt>장소</dt>
            <dd>{{ item.meetingPlace }}</dd>
          </div>
          <div>
            <dt>인원</dt>
            <dd>{{ item.approvedCount }}/{{ item.maxParticipants }}명</dd>
          </div>
          <div>
            <dt>참가비</dt>
            <dd>{{ formatFee(item.feeAmount) }}</dd>
          </div>
        </dl>
      </div>
      <button
        v-if="images.length"
        ref="photoButton"
        type="button"
        class="guide-card__photo"
        :aria-label="`${item.title} 사진 ${images.length}장 보기`"
        @click="openPhotos"
      >
        <img v-if="firstUrl" class="guide-card__photo-img" :src="firstUrl" alt="" />
        <span :class="['guide-card__photo-count', { 'guide-card__photo-count--over': firstUrl }]">
          사진 {{ images.length }}장
        </span>
      </button>
      <p class="guide-card__by">{{ item.nickname }} 가이드</p>
    </div>
    <Transition
      :css="false"
      @enter="zoom.enter"
      @after-enter="reveal($event.querySelector('.viewer__stage'))"
      @leave="zoom.leave"
      @after-leave="reveal(photoButton)"
    >
      <GuidePhotoViewer v-if="viewing" :images="images" :title="item.title" :first-url="firstUrl" @close="closePhotos" />
    </Transition>
  </article>
</template>

<style scoped>
.guide-card {
  /* 오른쪽 위 작은 사진의 크기. 사진 보기(GuidePhotoViewer)도 이 자리에서 펼쳐진다 */
  --thumb: 96px;
  container-type: inline-size; /* 열 수에 따라 카드 폭이 달라 화면 폭이 아니라 카드 폭으로 배치를 고른다 */
  position: relative;
  height: 100%;
  border: 1px solid var(--c-line);
  border-radius: var(--r-lg);
  transition: border-color var(--t-fast);
}

.guide-card__info {
  height: 100%;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* 사진 자리를 비워 두어 글이 사진을 돌아 흐르게 한다. 긴 제목은 사진 아래부터 카드 폭을 다 쓴다 */
.guide-card__text--photo::before {
  content: '';
  float: right;
  width: calc(var(--thumb) + 14px);
  height: calc(var(--thumb) + 6px);
}

/* 카드 전체로 넓힌 제목 링크보다 위에 있어야 눌린다 */
.guide-card__photo {
  position: absolute;
  top: 20px;
  right: 20px;
  z-index: 1;
  width: var(--thumb);
  height: var(--thumb);
  padding: 0;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: var(--r-md);
  overflow: hidden;
  background: var(--c-tint-local);
  color: var(--c-ink);
  cursor: pointer;
  scroll-margin-block: 12px;
}

.guide-card__photo-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform var(--t-fast);
}

.guide-card__photo:hover .guide-card__photo-img {
  transform: scale(1.05);
}

.guide-card__photo-count {
  font-size: var(--fs-small);
}

.guide-card__photo-count--over {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 0 8px;
  border-radius: var(--r-pill);
  background: rgb(34 48 43 / 0.8);
  color: var(--c-white);
}

.guide-card:hover {
  border-color: var(--c-pine);
}

.guide-card__kind {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: var(--fs-small);
}

.guide-card__title {
  margin-top: 10px;
  font-size: 19px;
  line-height: 1.4;
}

.guide-card__link {
  color: var(--c-ink);
  text-decoration: none;
}

/* 제목 링크를 카드 전체로 넓히고, 포커스 링도 카드 전체에 그린다 */
.guide-card__link::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--r-lg);
}

.guide-card__link:focus-visible {
  outline: none;
  box-shadow: none;
}

.guide-card__link:focus-visible::after {
  outline: 3px solid var(--c-mustard);
  outline-offset: var(--focus-inner);
  box-shadow: 0 0 0 var(--focus-inner) var(--c-pine);
}

.guide-card__facts {
  margin: 10px 0 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--fs-sub);
}

.guide-card__facts > div {
  display: grid;
  grid-template-columns: 3.43em minmax(0, 1fr); /* 14px에서 48px. 글자만 키워도 "참가비"가 꺾이지 않게 글자에 맞춘다 */
  gap: 8px;
}

.guide-card__facts dt {
  color: var(--c-muted);
}

.guide-card__facts dd {
  margin: 0;
}

.guide-card__by {
  margin-top: auto;
  padding-top: 4px;
  font-size: var(--fs-small);
  color: var(--c-muted);
}

@media (max-width: 640px) {
  .guide-card {
    --thumb: 88px;
  }
}

/* 사진 옆에 날짜와 시각이 한 줄로 들어가지 않는 폭(약 345px)에서는 정보를 사진 아래로 내린다 */
@container (max-width: 23em) {
  .guide-card__facts {
    clear: both;
  }
}

/* 화면을 크게 확대하면 사진 옆에 제목이 들어갈 자리도 없다. 사진을 맨 위에 넓게 둔다 */
@container (max-width: 17em) {
  .guide-card__info {
    padding: 14px;
  }

  .guide-card__text--photo::before {
    content: none;
  }

  .guide-card__photo {
    position: relative;
    inset: auto;
    order: -1;
    flex: none;
    width: 100%;
  }
}
</style>
