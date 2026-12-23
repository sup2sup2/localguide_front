<script setup>
// 코스 상세(공개 라우트). 백엔드는 작성자(또는 공개 글에 연결된 코스)만 보여 주고, 아니면 404 NOT_FOUND다.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { deleteCourse, getCourse } from '@/api/courses'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime, formatDistance, formatDuration } from '@/utils/format'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import CourseCopy from '@/components/courses/CourseCopy.vue'
import CourseStopList from '@/components/courses/CourseStopList.vue'
import { MY_COURSES_PATH, buildMarkers, courseLegs, sortedStops, toPoint, travelModeLabel } from '@/components/courses/courseModel'
import { takeCopied, useCourseCopy } from '@/components/courses/useCourseCopy'
import MapView from '@/components/map/MapView.vue'
import { toLatLngs } from '@/components/map/geo'

const props = defineProps({
  courseId: { type: String, required: true },
})

const router = useRouter()
const auth = useAuthStore()

/** 보는 사람. 로그인 확인 전에는 null이고, 확인이 끝나면 회원 ID나 빈 문자열이다. */
const viewer = computed(() => (auth.ready ? auth.user?.userId || '' : null))

const course = ref(null)
const loading = ref(true) // 로그인 확인을 기다리는 동안에도 불러오는 중으로 보인다
const error = ref(null)
let seq = 0

// ---- 남의 코스를 내 코스로 복사 ----
const copy = useCourseCopy(() => props.courseId)
/** 방금 복사해 만든 코스인지. 이 화면에 들어왔을 때만 알린다 */
const copied = ref(false)
watch(
  () => props.courseId,
  (id) => {
    copied.value = takeCopied(id)
  },
  { immediate: true },
)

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

watch(notFound, (nf) => {
  if (nf) document.title = '볼 수 없는 코스예요 | Masil'
})

// ---- 삭제 ----
const confirmOpen = ref(false)
const deleting = ref(false)
const deleteError = ref(null)

// 비공개 코스와 수정·삭제는 만든 사람에게만 보이므로, 로그아웃하거나 다른 코스로 옮기면 바로 치우고 다시 읽는다.
// 세션이 끝나며 실패한 요청의 오류는 토큰을 비운 뒤에 오므로, 바로(sync) 비워야 그 이유가 지워지지 않는다.
watch(
  [() => props.courseId, viewer],
  () => {
    seq += 1
    if (course.value) document.title = '코스 보기 | Masil' // 비공개 코스의 이름을 남기지 않는다
    course.value = null
    deleteError.value = null
    confirmOpen.value = false
  },
  { flush: 'sync' },
)
// 새로고침 직후에는 로그인 확인(refresh)이 끝나야 작성자로 조회된다.
auth.init()
watch(
  [() => props.courseId, viewer],
  () => {
    if (viewer.value !== null) load()
  },
  { immediate: true },
)

/** 이 화면을 떠났거나 떠나는 중인지. 늦게 온 삭제 응답이 다른 화면에서 마이페이지로 데려가지 않게 한다 */
let left = false
onBeforeRouteLeave(() => {
  left = true
})
onBeforeUnmount(() => {
  left = true
  seq += 1 // 늦게 온 코스가 옮겨 간 화면의 탭 제목을 바꾸지 않게 한다
})

/** 로그인이 풀려 볼 수 없게 됐으면 그 이유 */
const blockedReason = computed(() => {
  if (auth.isLoggedIn) return null
  return deleteError.value || (auth.signedOutError ? 'ACCOUNT_SWITCHED' : null)
})

function askDelete() {
  deleteError.value = null
  confirmOpen.value = true
}

async function onDelete() {
  if (deleting.value) return
  deleting.value = true
  left = false // 나가려다 다음 화면을 받지 못해 남았을 수 있다
  const id = props.courseId
  const by = viewer.value
  try {
    try {
      await deleteCourse(id)
    } catch (e) {
      if (e?.status !== 404) throw e // 없으면 이미 지워진 것이다(응답을 놓쳤거나 다른 창에서 지움)
    }
    if (id !== props.courseId) return
    confirmOpen.value = false
    if (!left && viewer.value === by) {
      router.replace(MY_COURSES_PATH)
      return
    }
    // 나가지 못하고 남거나 그사이 로그아웃해도 지운 코스를 보이지 않는다. 다시 읽던 것이 되살리지 않게 함께 버린다
    seq += 1
    loading.value = false
    course.value = null
    error.value = new ApiError(404, 'NOT_FOUND')
  } catch (e) {
    if (id !== props.courseId) return
    if (viewer.value !== by && e?.status !== 401) return // 앞 회원의 오류다. 401은 로그인이 풀린 이유라 남긴다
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
        <ErrorNotice v-if="blockedReason" class="blocked__reason" :error="blockedReason" />
        <p class="blocked__desc">
          지워졌거나, 만든 사람만 볼 수 있는 코스예요.
          <template v-if="!auth.isLoggedIn">내가 만든 코스라면 로그인한 뒤 다시 열어 주세요.</template>
        </p>
        <div class="blocked__actions">
          <BaseButton v-if="!auth.isLoggedIn" :to="loginTo">로그인하기</BaseButton>
          <BaseButton v-else :to="MY_COURSES_PATH" variant="secondary">내 코스 목록</BaseButton>
        </div>
      </section>
    </div>

    <div v-else-if="error" class="container page">
      <ErrorNotice :error="error" retry :retrying="loading" @retry="load" />
      <BaseButton v-if="auth.isLoggedIn" class="detail__leave" :to="MY_COURSES_PATH" variant="secondary">내 코스 목록</BaseButton>
      <BaseButton v-else class="detail__leave" to="/courses" variant="secondary">마실 코스 보기</BaseButton>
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
          <CourseCopy v-if="!course.editable" class="detail__copy" :copy="copy" />
          <p v-else-if="copied" class="detail__copied" role="status">
            내 코스로 복사했어요. 출발 시각은 다음 정시로 넣었어요. 출발 시각과 장소는 "수정"에서 바꿀 수 있고, 이 코스는
            마이페이지의 <RouterLink :to="MY_COURSES_PATH">내 코스</RouterLink>에서 다시 찾을 수 있어요.
          </p>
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
.detail__leave {
  margin-top: 24px;
}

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

.detail__copy {
  margin-top: 20px;
}

.detail__copied {
  margin-top: 20px;
  padding: 12px 16px;
  border-radius: var(--r-md);
  background: var(--c-white);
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

.blocked__reason {
  margin-top: 12px;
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
