<script setup>
// 모집 글 목록 카드. 제목 링크를 카드 전체로 넓혀 어디를 눌러도 상세로 간다.
import { computed } from 'vue'
import GuideStatusTag from './GuideStatusTag.vue'
import { formatFee, formatMeeting } from './guideModel'

const props = defineProps({
  /** RecruitItem */
  item: { type: Object, required: true },
})

const to = computed(() => `/guides/${encodeURIComponent(props.item.recruitId)}`)
</script>

<template>
  <article class="guide-card">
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
    <p class="guide-card__by">{{ item.nickname }} 가이드</p>
  </article>
</template>

<style scoped>
.guide-card {
  position: relative;
  height: 100%;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-lg);
  transition: border-color var(--t-fast);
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
</style>
