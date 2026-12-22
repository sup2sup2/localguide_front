<script setup>
// 투어 목록 카드. 제목 링크를 카드 전체로 넓혀 어디를 눌러도 상세로 간다.
// 사진이 있으면 오른쪽 위에 첫 사진을 두고, 누르면 카드를 사진으로 채워 넘겨 본다.
import { computed, nextTick, ref } from 'vue'
import { useBlobUrl } from '@/components/chat/useBlobUrl'
import GuidePhotoViewer from './GuidePhotoViewer.vue'
import GuideStatusTag from './GuideStatusTag.vue'
import { formatFee, formatMeeting } from './guideModel'

const props = defineProps({
  /** RecruitItem */
  item: { type: Object, required: true },
})

const to = computed(() => `/guides/${encodeURIComponent(props.item.recruitId)}`)
const images = computed(() => props.item.images || [])
const { url: firstUrl } = useBlobUrl(() => images.value[0]?.fileId || null)

const viewing = ref(false)
const photoButton = ref(null)

async function closePhotos() {
  viewing.value = false
  await nextTick()
  photoButton.value?.focus()
}
</script>

<template>
  <article class="guide-card">
    <!-- 사진이 카드를 덮는 동안에는 뒤에 가려진 링크로 갈 수 없게 한다 -->
    <div class="guide-card__info" :inert="viewing || undefined">
      <div class="guide-card__top">
        <div class="guide-card__text">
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
          @click="viewing = true"
        >
          <img v-if="firstUrl" class="guide-card__photo-img" :src="firstUrl" alt="" />
          <span :class="['guide-card__photo-count', { 'guide-card__photo-count--over': firstUrl }]">
            사진 {{ images.length }}
          </span>
        </button>
      </div>
      <p class="guide-card__by">{{ item.nickname }} 가이드</p>
    </div>
    <Transition name="viewer">
      <GuidePhotoViewer v-if="viewing" :images="images" :title="item.title" :first-url="firstUrl" @close="closePhotos" />
    </Transition>
  </article>
</template>

<style scoped>
.guide-card {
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

.guide-card__top {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.guide-card__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* 카드 전체로 넓힌 제목 링크보다 위에 있어야 눌린다 */
.guide-card__photo {
  position: relative;
  z-index: 1;
  flex: none;
  width: 96px;
  height: 96px;
  padding: 0;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: var(--r-md);
  overflow: hidden;
  background: var(--c-tint-local);
  color: var(--c-ink);
  cursor: pointer;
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
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--fs-sub);
}

.guide-card__facts > div {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr);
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

/* 휴대폰 폭에서 날짜와 시각이 한 줄에 들어가게 한다 */
@media (max-width: 640px) {
  .guide-card__photo {
    width: 88px;
    height: 88px;
  }
}
</style>
