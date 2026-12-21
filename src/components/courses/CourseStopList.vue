<script setup>
// 코스 순서 목록(6안 "오늘 걷기 좋은 코스"의 번호 경유지 목록).
// 출발 → 경유지 1..n → 도착. 번호는 실제 경유지에만 붙이고 출발·도착은 글자로 쓴다.
// 각 지점 아래에 직전 지점에서 온 구간(거리, 시간)을 보여 준다.
// 화면마다 덧붙일 내용(버튼, 오류)은 슬롯으로 받는다.
// 보조기기: list-style을 없앤 <ol>은 Safari VoiceOver가 목록으로 읽지 않아 role="list"를 붙인다.
// 목록 항목 번호(출발이 1번째)와 경유지 번호가 하나씩 어긋나므로, 원형 배지 대신
// "출발지", "1번째 경유지", "도착지" 같은 sr 문구로 각 항목의 뜻을 밝힌다.
//   #endpoint="{ kind }"  kind: 'departure' | 'arrival'
//   #stop="{ stop, index }"
import { legText } from './courseModel'

const props = defineProps({
  /** {name} 또는 null */
  departure: { type: Object, default: null },
  arrival: { type: Object, default: null },
  /** [{placeName, address, uid?}] 방문 순서 */
  stops: { type: Array, default: () => [] },
  /** 구간 목록(경유지 수 + 1). 없으면 구간을 보이지 않는다 */
  legs: { type: Array, default: null },
  departurePlaceholder: { type: String, default: '출발지를 아직 고르지 않았어요' },
  arrivalPlaceholder: { type: String, default: '도착지를 아직 고르지 않았어요' },
})

function leg(i) {
  return props.legs ? legText(props.legs[i]) : ''
}
</script>

<template>
  <ol class="stops" role="list">
    <li class="stop stop--start">
      <span class="stop__marker">
        <span class="stop__badge stop__badge--word" aria-hidden="true">출발</span>
        <span class="sr-only">출발지:</span>
      </span>
      <div class="stop__body">
        <p class="stop__name" :class="{ 'is-empty': !departure }">{{ departure ? departure.name : departurePlaceholder }}</p>
        <slot name="endpoint" kind="departure" />
      </div>
    </li>

    <li v-for="(s, i) in stops" :key="s.uid || `${i}-${s.externalPlaceId}`" class="stop">
      <span class="stop__marker">
        <span class="stop__badge" aria-hidden="true">{{ i + 1 }}</span>
        <span class="sr-only">{{ i + 1 }}번째 경유지:</span>
      </span>
      <div class="stop__body">
        <p class="stop__name">{{ s.placeName }}</p>
        <p v-if="s.address" class="stop__address">{{ s.address }}</p>
        <p v-if="leg(i)" class="stop__leg">직전 지점에서 {{ leg(i) }}</p>
        <slot name="stop" :stop="s" :index="i" />
      </div>
    </li>

    <li class="stop stop--end">
      <span class="stop__marker">
        <span class="stop__badge stop__badge--word stop__badge--end" aria-hidden="true">도착</span>
        <span class="sr-only">도착지:</span>
      </span>
      <div class="stop__body">
        <p class="stop__name" :class="{ 'is-empty': !arrival }">{{ arrival ? arrival.name : arrivalPlaceholder }}</p>
        <p v-if="leg(stops.length)" class="stop__leg">직전 지점에서 {{ leg(stops.length) }}</p>
        <slot name="endpoint" kind="arrival" />
      </div>
    </li>
  </ol>
</template>

<style scoped>
.stops {
  margin: 0;
  padding: 0;
  list-style: none;
}

.stop {
  /* 번호 열 폭. 배지(숫자 26px, 글자 약 36px)와 연결선이 모두 이 열의 가운데에 온다 */
  --marker-w: 40px;
  position: relative;
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding-bottom: 18px;
}

/* 지점 사이를 잇는 선 */
.stop:not(:last-child)::before {
  content: '';
  position: absolute;
  left: calc(var(--marker-w) / 2 - 1px);
  top: 30px;
  bottom: 2px;
  width: 2px;
  background: var(--c-line);
}

.stop:last-child {
  padding-bottom: 0;
}

.stop__marker {
  position: relative;
  flex: 0 0 var(--marker-w);
  display: flex;
  justify-content: center;
}

.stop__badge {
  min-width: 26px;
  height: 26px;
  padding: 0 6px;
  border-radius: 13px;
  background: var(--c-pine);
  color: var(--c-white);
  font-size: 13px;
  font-weight: 700;
  line-height: 26px;
  text-align: center;
}

.stop__badge--word {
  font-size: 12px;
}

.stop__badge--end {
  background: var(--c-mustard);
  color: var(--c-ink);
}

.stop__body {
  flex: 1 1 auto;
  min-width: 0;
  padding-top: 1px;
}

.stop__name {
  font-weight: 700;
}

.stop__name.is-empty {
  font-weight: 400;
  color: var(--c-muted);
}

.stop__address,
.stop__leg {
  font-size: var(--fs-small);
  color: var(--c-muted);
}
</style>
