<script setup>
// 추천 글(현지인 노트) 상세. 누구나 볼 수 있고, 숨김 글은 쓴 사람에게만 보인다(아니면 404).
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { deleteLocalPost, getLocalPost } from '@/api/localPosts'
import { useAuthStore } from '@/stores/auth'
import { contentTypeName, SOURCE_TAG } from '@/utils/contentTypes'
import { formatDate, formatDistance, formatDuration } from '@/utils/format'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import CourseStopList from '@/components/courses/CourseStopList.vue'
import { buildMarkers, courseLegs, sortedStops, toPoint } from '@/components/courses/courseModel'
import MapView from '@/components/map/MapView.vue'
import { isValidLatLng, toLatLngs } from '@/components/map/geo'
import { useLoader } from '@/components/mypage/useLoader'
import PostComments from '@/components/posts/PostComments.vue'
import PostGallery from '@/components/posts/PostGallery.vue'
import PostLikeButton from '@/components/posts/PostLikeButton.vue'

const props = defineProps({
  postId: { type: String, required: true },
})

const router = useRouter()
const auth = useAuthStore()
const listTo = { path: '/explore', query: { source: 'LOCAL' } }

/** 보는 사람. 로그인 확인 전에는 null이고, 확인이 끝나면 회원 ID나 빈 문자열이다. */
const viewer = computed(() => (auth.ready ? auth.user?.userId || '' : null))

// 응답이 어느 글의 것인지 함께 보관한다(주소의 postId가 바뀌는 경우)
const loader = useLoader(async () => {
  const id = props.postId
  return { id, post: await getLocalPost(id) }
})
const post = computed(() => (loader.data.value?.id === props.postId ? loader.data.value.post : null))
const error = computed(() => loader.error.value)
// 없는 글(404)과 형식이 틀린 주소(400)는 같은 안내를 보인다
const notFound = computed(() => !!error.value && (error.value.status === 404 || error.value.code === 'INVALID_REQUEST'))

// 쓴 사람인지, 좋아요를 눌렀는지는 보는 사람에 따라 다르므로 로그인·로그아웃하면 다시 읽는다.
auth.init()
watch(
  [() => props.postId, viewer],
  () => {
    if (viewer.value !== null) loader.load()
  },
  { immediate: true },
)

const meta = computed(() => {
  const p = post.value
  return p ? [contentTypeName(p.contentTypeId), p.regionName].filter(Boolean).join(', ') : ''
})

const placeMarkers = computed(() => {
  const place = post.value?.place
  if (!place || !isValidLatLng(place.lat, place.lng)) return []
  return [{ lat: place.lat, lng: place.lng, title: place.placeName }]
})

const course = computed(() => {
  const c = post.value?.course
  if (!c) return null
  const departure = c.departure ? toPoint(c.departure) : null
  const arrival = c.arrival ? toPoint(c.arrival) : null
  const stops = sortedStops(c)
  const duration = formatDuration(c.totalDurationSec)
  return {
    to: `/courses/${encodeURIComponent(c.courseId)}`,
    title: c.title,
    summary: [formatDistance(c.totalDistanceM), duration && `약 ${duration}`].filter(Boolean).join(', '),
    departure,
    arrival,
    stops,
    legs: courseLegs(c),
    markers: buildMarkers({ departure, arrival, stops }),
    polyline: Array.isArray(c.routePolyline) ? toLatLngs(c.routePolyline) : [],
  }
})

function onLikeChange(change) {
  Object.assign(post.value, change)
}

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
    await deleteLocalPost(props.postId)
    confirmOpen.value = false
    router.replace('/me')
  } catch (e) {
    deleteError.value = e
    confirmOpen.value = false
  } finally {
    deleting.value = false
  }
}

function goBack() {
  if (window.history.state?.back) router.back()
  else router.push(listTo)
}

// 탭 제목을 글 제목으로 맞춘다(라우터가 이동 때 넣는 기본 제목을 덮어쓴다)
watch(
  [post, notFound],
  ([p, nf]) => {
    if (p?.title) document.title = `${p.title} | Masil`
    else if (nf) document.title = '찾는 노트가 없어요 | Masil'
  },
  { immediate: true },
)
</script>

<template>
  <div class="container page post" :aria-busy="loader.loading.value ? 'true' : undefined">
    <template v-if="notFound">
      <h1 class="post__title">찾는 노트가 없어요</h1>
      <p class="post__missing-desc">지워졌거나 더 이상 보여 주지 않는 글이에요. 둘러보기에서 다른 노트를 찾아보세요.</p>
      <BaseButton :to="listTo">현지인 노트 둘러보기</BaseButton>
    </template>

    <template v-else-if="error">
      <h1 class="sr-only">현지인 노트</h1>
      <ErrorNotice :error="error" retry :retrying="loader.loading.value" @retry="loader.load" />
    </template>

    <template v-else-if="!post">
      <h1 class="sr-only">현지인 노트</h1>
      <LoadingBlock :lines="5" label="노트를 불러오는 중" />
    </template>

    <template v-else>
      <p v-if="post.hidden" class="post__hidden">숨김 처리된 글이에요. 쓴 사람만 볼 수 있어요.</p>
      <header class="post__head">
        <div class="post__head-text">
          <p class="post__kind">
            <span class="tag tag--local">{{ SOURCE_TAG.LOCAL }}</span>
            <span class="muted">{{ meta }}</span>
          </p>
          <h1 class="post__title">{{ post.title }}</h1>
          <p class="post__byline">{{ post.nickname }}님이 {{ formatDate(post.createdAt) }}에 씀</p>
        </div>
        <div v-if="post.editable" class="post__owner">
          <BaseButton variant="secondary" :to="`/posts/${encodeURIComponent(post.postId)}/edit`">수정</BaseButton>
          <BaseButton variant="ghost" @click="askDelete">삭제</BaseButton>
        </div>
      </header>
      <ErrorNotice v-if="deleteError" class="post__delete-error" :error="deleteError" />

      <div class="post__layout">
        <article class="post__main" :aria-label="post.title">
          <PostGallery v-if="post.images?.length" class="post__gallery" :images="post.images" :title="post.title" />
          <p class="post__content">{{ post.content }}</p>
          <PostLikeButton
            class="post__like"
            :post-id="post.postId"
            :liked="post.liked"
            :like-count="post.likeCount"
            @change="onLikeChange"
          />
        </article>

        <aside class="post__side" :aria-label="course ? '연결한 코스' : '추천 장소'">
          <template v-if="course">
            <h2 class="post__h2">{{ course.title }}</h2>
            <p v-if="course.summary" class="muted">{{ course.summary }}</p>
            <MapView class="post__map" :markers="course.markers" :polyline="course.polyline" :height="280" label="코스 지도" />
            <CourseStopList
              class="post__stops"
              :departure="course.departure"
              :arrival="course.arrival"
              :stops="course.stops"
              :legs="course.legs"
            />
          </template>
          <template v-else-if="post.place">
            <h2 class="post__h2">{{ post.place.placeName }}</h2>
            <p v-if="post.place.address" class="muted">{{ post.place.address }}</p>
            <MapView
              v-if="placeMarkers.length"
              class="post__map"
              :markers="placeMarkers"
              :height="280"
              :label="`${post.place.placeName} 위치 지도`"
            />
          </template>
          <div class="post__side-actions">
            <BaseButton v-if="course" :to="course.to" block>코스 자세히 보기</BaseButton>
            <BaseButton variant="secondary" block @click="goBack">목록으로</BaseButton>
          </div>
        </aside>

        <PostComments :key="`${post.postId}-${viewer}`" class="post__comments" :post-id="post.postId" />
      </div>

      <ConfirmDialog
        v-model:open="confirmOpen"
        title="이 글을 지울까요?"
        message="사진, 댓글, 좋아요도 함께 지워지고 되돌릴 수 없어요."
        confirm-label="지우기"
        danger
        :loading="deleting"
        @confirm="onDelete"
      />
    </template>
  </div>
</template>

<style scoped>
.post__title {
  font-size: clamp(28px, 4vw, 40px);
  line-height: 1.3;
}

.post__missing-desc {
  margin: 10px 0 20px;
  color: var(--c-muted);
}

.post__hidden {
  margin-bottom: 20px;
  padding: 12px 16px;
  border-radius: var(--r-md);
  background: var(--c-tint-4);
  font-weight: 500;
}

.post__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px 20px;
}

.post__head-text {
  flex: 1 1 420px;
  min-width: 0;
}

.post__kind {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-bottom: 8px;
}

.post__byline {
  margin-top: 6px;
  color: var(--c-muted);
}

.post__owner {
  display: flex;
  gap: 8px;
}

.post__delete-error {
  margin-top: 16px;
}

/* 넓은 화면: 본문과 댓글은 왼쪽, 장소·코스는 오른쪽. 좁은 화면: 본문, 장소·코스, 댓글 순서 */
.post__layout {
  margin-top: 28px;
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  grid-template-rows: auto 1fr;
  gap: 40px;
  align-items: start;
}

.post__main,
.post__comments {
  grid-column: 1;
  min-width: 0;
}

.post__side {
  grid-column: 2;
  grid-row: 1 / span 2;
  min-width: 0;
  padding: 24px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-xl);
}

.post__gallery {
  margin-bottom: 24px;
}

.post__content {
  max-width: 68ch;
  font-size: 16px;
  line-height: 1.8;
  white-space: pre-line;
}

.post__like {
  margin-top: 28px;
}

.post__h2 {
  font-size: 22px;
}

.post__map {
  margin-top: 14px;
}

.post__stops {
  margin-top: 18px;
}

.post__side-actions {
  margin-top: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

@media (max-width: 900px) {
  .post__layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: none;
    gap: 32px;
  }
  .post__side {
    grid-column: 1;
    grid-row: auto;
  }
}

@media (max-width: 640px) {
  .post__side {
    padding: 18px;
  }
}
</style>
