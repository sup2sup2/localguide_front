<script setup>
// 투어에 연결한 코스. 지도와 방문 순서를 보여 준다.
import { computed } from 'vue'
import BaseButton from '@/components/common/BaseButton.vue'
import CourseStopList from '@/components/courses/CourseStopList.vue'
import { buildMarkers, courseLegs, sortedStops, toPoint, totalText } from '@/components/courses/courseModel'
import MapView from '@/components/map/MapView.vue'
import { toLatLngs } from '@/components/map/geo'

const props = defineProps({
  /** Course */
  course: { type: Object, required: true },
})

const view = computed(() => {
  const c = props.course
  const departure = c.departure ? toPoint(c.departure) : null
  const arrival = c.arrival ? toPoint(c.arrival) : null
  const stops = sortedStops(c)
  return {
    departure,
    arrival,
    stops,
    summary: totalText(c),
    legs: courseLegs(c),
    markers: buildMarkers({ departure, arrival, stops }),
    polyline: Array.isArray(c.routePolyline) ? toLatLngs(c.routePolyline) : [],
  }
})
</script>

<template>
  <section class="guide-course" aria-labelledby="guide-course-title">
    <h2 id="guide-course-title" class="guide-course__title">{{ course.travelMode === 'CAR' ? '함께 둘러볼 코스' : '함께 걸을 코스' }}</h2>
    <p class="guide-course__name">
      <strong>{{ course.title }}</strong>
      <span v-if="view.summary" class="muted">{{ view.summary }}</span>
    </p>
    <MapView class="guide-course__map" :markers="view.markers" :polyline="view.polyline" :height="320" label="코스 지도" />
    <CourseStopList
      class="guide-course__stops"
      :departure="view.departure"
      :arrival="view.arrival"
      :stops="view.stops"
      :legs="view.legs"
    />
    <BaseButton class="guide-course__more" variant="secondary" :to="`/courses/${encodeURIComponent(course.courseId)}`">
      코스 자세히 보기
    </BaseButton>
  </section>
</template>

<style scoped>
.guide-course__title {
  font-size: 22px;
}

.guide-course__name {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
}

.guide-course__map {
  margin-top: 14px;
}

.guide-course__stops {
  margin-top: 18px;
}

.guide-course__more {
  margin-top: 18px;
}
</style>
