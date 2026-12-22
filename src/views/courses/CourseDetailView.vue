<script setup>
// 코스 상세(공개 라우트). 백엔드는 작성자(또는 공개 글에 연결된 코스)만 보여 주고, 아니면 404 NOT_FOUND다.
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { deleteCourse, getCourse } from '@/api/courses'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime, formatDistance, formatDuration } from '@/utils/format'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import CourseStopList from '@/components/courses/CourseStopList.vue'
import { buildMarkers, courseLegs, sortedStops, toPoint, travelModeLabel } from '@/components/courses/courseModel'
import MapView from '@/components/map/MapView.vue'
import { toLatLngs } from '@/components/map/geo'

const props = defineProps({
  courseId: { type: String, required: true },
})

const router = useRouter()
const auth = useAuthStore()

const course = ref(null)
const loading = ref(false)
const error = ref(null)
let seq = 0

// 400은 /courses/abc처럼 코스 번호가 아닌 주소다
const notFound = computed(() => ['NOT_FOUND', 'FORBIDDEN'].includes(error.value?.code) || error.value?.status === 400)
const loginTo = computed(() => ({ path: '/login', query: { redirect: `/courses/${encodeURIComponent(props.courseId)}` } }))

const stops = computed(() => (course.value ? sortedStops(course.value) : []))
const departure = computed(() => (course.value?.departure ? toPoint(course.value.departure) : null))
const arrival = computed(() => (course.value?.arrival ? toPoint(course.value.arrival) : null))
const legs = computed(() => (course.value ? courseLegs(course.value) : null))
const markers = computed(() =>
  course.value ? buildMarkers({ departure: departure.value, arrival: arrival.value, stops: stops.value }) : [],
)
const polyline = computed(() =>
  Array.isArray(course.value?.routePolyline) && course.value.routePolyline.length
    ? toLatLngs(course.value.routePolyline)
    : [],
)

const facts = computed(() => {
  const c = course.value
  if (!c) return []
  const list = []
  const mode = travelModeLabel(c.travelMode)
  if (mode) list.push({ term: '이동 수단', value: mode })
  const d = formatDistance(c.totalDistanceM)
  if (d) list.push({ term: '총 거리', value: d })
  const t = formatDuration(c.totalDurationSec)
  if (t) list.push({ term: '예상 시간', value: `약 ${t}` })
  list.push({ term: '경유지', value: stops.value.length ? `${stops.value.length}곳` : '없음' })
  const at = formatDateTime(c.departureTime)
  if (at) list.push({ term: '출발 시각', value: at })
  return list
})

async function load() {
  const id = ++seq
  loading.value = true
  error.value = null
  try {
    // 새로고침 직후에는 로그인 확인(refresh)이 끝나야 작성자로 조회된다.
    await auth.init()
    const data = await getCourse(props.courseId)
    if (id !== seq) return
    course.value = data
    if (data?.title) document.title = `${data.title} | Masil`
  } catch (e) {
    if (id !== seq) return
    course.value = null
    error.value = e
  } finally {
    if (id === seq) loading.value = false
  }
}

watch(() => props.courseId, load, { immediate: true })

// ---- 삭제 ----
const confirmOpen = ref(false)
const deleting = ref(false)
const deleteError = ref(null)

function askDelete() {
  deleteError.value = null
  confirmOpen.value = true
}

async function onDelete() {
  if (deleting.value) return
  deleting.value = true
  try {
    await deleteCourse(props.courseId)
    confirmOpen.value = false
    router.replace('/courses')
  } catch (e) {
    deleteError.value = e
    confirmOpen.value = false
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="detail">
    <div v-if="loading && !course" class="container page" aria-busy="true">
      <LoadingBlock :lines="5" label="코스를 불러오는 중" />
    </div>

    <div v-else-if="error && notFound" class="container page">
      <section class="blocked" aria-labelledby="blocked-title">
        <h1 id="blocked-title" class="blocked__title">볼 수 없는 코스예요</h1>
        <p class="blocked__desc">
          지워졌거나, 만든 사람만 볼 수 있는 코스예요.
          <template v-if="!auth.isLoggedIn">내가 만든 코스라면 로그인한 뒤 다시 열어 주세요.</template>
        </p>
        <div class="blocked__actions">
          <BaseButton v-if="!auth.isLoggedIn" :to="loginTo">로그인하기</BaseButton>
          <BaseButton v-else to="/courses" variant="secondary">내 코스 목록</BaseButton>
        </div>
      </section>
    </div>

    <div v-else-if="error" class="container page">
      <ErrorNotice :error="error" retry :retrying="loading" @retry="load" />
    </div>

    <template v-else-if="course">
      <div class="detail__band">
        <div class="container detail__band-inner">
          <div class="detail__head">
            <h1 class="detail__title">{{ course.title }}</h1>
            <div v-if="course.editable" class="detail__actions">
              <BaseButton variant="secondary" :to="`/courses/${encodeURIComponent(course.courseId)}/edit`">수정</BaseButton>
              <BaseButton variant="ghost" @click="askDelete">삭제</BaseButton>
            </div>
          </div>
          <dl class="facts">
            <div v-for="f in facts" :key="f.term" class="facts__item">
              <dt>{{ f.term }}</dt>
              <dd>{{ f.value }}</dd>
            </div>
          </dl>
          <ErrorNotice v-if="deleteError" class="detail__error" :error="deleteError" />
        </div>
      </div>

      <div class="container detail__body">
        <!-- 지도 영역 이름은 MapView(role=region, label)가 붙인다 -->
        <div class="detail__map">
          <MapView :markers="markers" :polyline="polyline" :height="420" label="코스 지도" />
        </div>
        <section class="detail__route" aria-labelledby="route-title">
          <h2 id="route-title" class="detail__route-title">코스 순서</h2>
          <CourseStopList class="detail__stops" :departure="departure" :arrival="arrival" :stops="stops" :legs="legs" />
        </section>
      </div>

      <ConfirmDialog
        v-model:open="confirmOpen"
        title="이 코스를 지울까요?"
        :message="`'${course.title}' 코스를 지우면 되돌릴 수 없어요.`"
        confirm-label="지우기"
        danger
        :loading="deleting"
        @confirm="onDelete"
      />
    </template>
  </div>
</template>

<style scoped>
.detail__band {
  background: var(--c-sage);
}

.detail__band-inner {
  padding-block: 40px 36px;
}

.detail__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px 20px;
}

.detail__title {
  min-width: 0;
  font-size: clamp(26px, 3.4vw, 34px);
  line-height: 1.3;
}

.detail__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.facts {
  margin: 18px 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: 10px 28px;
}

.facts__item dt {
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.facts__item dd {
  margin: 0;
  font-weight: 700;
}

.detail__error {
  margin-top: 18px;
}

.detail__body {
  padding-block: 36px 72px;
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: 32px;
  align-items: start;
}

.detail__map {
  min-width: 0;
  border-radius: var(--r-xl);
  overflow: hidden;
}

.detail__route {
  min-width: 0;
  padding: 24px;
  border-radius: var(--r-xl);
  border: 1px solid var(--c-line);
}

.detail__route-title {
  font-size: 21px;
}

.detail__stops {
  margin-top: 16px;
}

.blocked {
  max-width: 560px;
}

.blocked__title {
  font-size: clamp(26px, 3.4vw, 34px);
}

.blocked__desc {
  margin-top: 10px;
  color: var(--c-muted);
}

.blocked__actions {
  margin-top: 22px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 900px) {
  .detail__body {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .detail__band-inner {
    padding-block: 28px 26px;
  }
  .detail__body {
    padding-block: 24px 48px;
    gap: 24px;
  }
  .detail__route {
    padding: 18px;
  }
}
</style>
