<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getTourSpot } from '@/api/tourSpots'
import { contentTypeName } from '@/utils/contentTypes'
import { naverLinks, naverQuery } from '@/utils/naver'
import { stripHtml, toParagraphs } from '@/utils/text'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import SpotGallery from '@/components/contents/SpotGallery.vue'
import SpotIntro from '@/components/contents/SpotIntro.vue'
import SpotNearby from '@/components/contents/SpotNearby.vue'
import SpotRecommend from '@/components/contents/SpotRecommend.vue'
import SpotTaste from '@/components/contents/SpotTaste.vue'
import SpotUsage from '@/components/contents/SpotUsage.vue'
import { isSpotOpened, rememberOpenedSpot } from '@/components/contents/openedSpots'
import { useSpotGuide } from '@/components/contents/useSpotGuide'
import MapView from '@/components/map/MapView.vue'
import { isValidLatLng } from '@/components/map/geo'
import { useLoader } from '@/components/mypage/useLoader'
import { useAuthStore } from '@/stores/auth'

const props = defineProps({
  spotId: { type: String, required: true },
})

const router = useRouter()
const auth = useAuthStore()

// 응답이 어느 장소의 것인지 함께 보관한다(주소의 spotId가 바뀌는 경우)
const loader = useLoader(async () => {
  const id = props.spotId
  return { id, spot: await getTourSpot(id) }
})

const spot = computed(() => {
  const d = loader.data.value
  return d && d.id === props.spotId ? d.spot : null
})
const error = computed(() => loader.error.value)
// 없는 장소(404)와 형식이 틀린 주소(400)는 "찾는 장소가 없어요"로 안내한다
const notFound = computed(() => {
  const e = error.value
  if (!e) return false
  return e.code === 'PLACE_NOT_FOUND' || e.code === 'NOT_FOUND' || e.status === 404 || e.code === 'INVALID_REQUEST'
})

watch(() => props.spotId, () => loader.load(), { immediate: true })

const meta = computed(() => {
  const s = spot.value
  if (!s) return ''
  return [contentTypeName(s.contentTypeId), s.regionName].filter(Boolean).join(', ')
})

const paragraphs = computed(() => toParagraphs(spot.value?.overview))

// 처음에는 사진, 소개글, 이용 정보를 보이고, 회원이 "AI로 한눈에 보기"를 누르면 소개글을 정리하고 근처 장소를 더한다.
// 한 번 정리해서 본 장소는 다시 들어와도 펼친 채로 보인다.
// 요약할 소개글이 없는 장소는 누를 것이 없으므로 회원에게 바로 정리한 화면을 보인다.
const summarized = ref(false)
/** 버튼을 누르고 AI 답을 기다리는 중. 답이 올 때까지 보던 화면을 그대로 둔다 */
const waiting = ref(false)
/** 정리한 화면을 위에서부터 차례로 펼칠지. 버튼을 눌러 받은 답일 때만 펼친다 */
const revealing = ref(false)
watch(
  [() => props.spotId, () => auth.user?.userId],
  ([spotId, userId]) => {
    summarized.value = isSpotOpened(userId, spotId)
    waiting.value = false
    revealing.value = false
  },
  { immediate: true },
)
const organized = computed(
  () => auth.isLoggedIn && ((summarized.value && !waiting.value) || !paragraphs.value.length),
)
const {
  guide,
  loading: guideLoading,
  error: guideError,
  retry: retryGuide,
} = useSpotGuide(
  () => props.spotId,
  () => auth.isLoggedIn && summarized.value && paragraphs.value.length > 0,
)

// 정리하지 못한 장소는 기억하지 않는다. 기억하면 들어올 때마다 AI를 다시 부른다.
watch(guide, (g) => {
  if (g) rememberOpenedSpot(auth.user.userId, props.spotId)
})

watch([guide, guideError], ([g, e]) => {
  if (!waiting.value || (!g && !e)) return
  waiting.value = false
  revealing.value = !!g
})

const titleEl = ref(null)
function summarize() {
  if (waiting.value) return
  summarized.value = true
  waiting.value = true
  // 맨 위부터 바뀌므로 제목으로 올린다
  titleEl.value?.focus()
}

const naver = computed(() => {
  const query = naverQuery(stripHtml(spot.value?.title), spot.value?.regionName)
  return query ? naverLinks(query) : null
})

const marker = computed(() => {
  const s = spot.value
  if (!s || !isValidLatLng(s.mapy, s.mapx)) return null
  return { lat: s.mapy, lng: s.mapx, title: s.title }
})
const markers = computed(() => (marker.value ? [marker.value] : []))

const courseLink = computed(() => ({ path: '/courses/new', query: { spotId: props.spotId } }))

function goBack() {
  if (typeof window !== 'undefined' && window.history.state?.back) router.back()
  else router.push('/explore')
}

// 탭 제목을 장소 이름으로 맞춘다(라우터가 이동 때 넣는 기본 제목을 덮어쓴다)
watch(
  [spot, notFound],
  ([s, nf]) => {
    if (s?.title) document.title = `${s.title} | Masil`
    else if (nf) document.title = '찾는 장소가 없어요 | Masil'
  },
  { immediate: true },
)
</script>

<template>
  <div class="container page place" :aria-busy="loader.loading.value ? 'true' : undefined">
    <template v-if="notFound">
      <div class="place__missing">
        <h1 class="place__title">찾는 장소가 없어요</h1>
        <p class="place__missing-desc">주소가 바뀌었거나 더 이상 보여 주지 않는 장소예요. 둘러보기에서 다시 골라 주세요.</p>
        <BaseButton class="place__missing-action" to="/explore">둘러보기로 가기</BaseButton>
      </div>
    </template>

    <template v-else-if="error">
      <h1 class="sr-only">관광지 정보</h1>
      <ErrorNotice :error="error" retry :retrying="loader.loading.value" @retry="loader.load" />
      <div class="place__actions place__actions--inline">
        <BaseButton variant="secondary" @click="goBack">목록으로</BaseButton>
      </div>
    </template>

    <template v-else-if="!spot">
      <h1 class="sr-only">관광지 정보</h1>
      <LoadingBlock :lines="5" label="관광지 정보를 불러오는 중" />
    </template>

    <article v-else :class="['place__article', { 'place--reveal': revealing }]" aria-labelledby="place-title">
      <header class="place__head">
        <h1 id="place-title" ref="titleEl" class="place__title" tabindex="-1">{{ spot.title }}</h1>
        <p v-if="meta" class="place__meta">{{ meta }}</p>
        <p v-if="guide" class="place__headline place__step" style="--step: 0">{{ guide.headline }}</p>
        <p v-else-if="guideLoading" class="place__headline place__headline--wait" aria-hidden="true">
          AI가 정리하는 중이에요
        </p>
        <SpotTaste v-if="guide" class="place__taste place__step" style="--step: 1" :taste="guide.taste" />
      </header>

      <div class="place__layout">
        <div class="place__main">
          <SpotGallery class="place__step" style="--step: 2" :photos="spot.photos" />
          <SpotUsage v-if="organized" class="place__section place__step" style="--step: 3" :spot="spot" />
          <SpotIntro
            class="place__section place__step"
            style="--step: 4"
            :guide="guide"
            :loading="guideLoading && !waiting"
            :error="guideError"
            :paragraphs="paragraphs"
            :unavailable="spot.overviewUnavailable"
            @retry="retryGuide"
          >
            <template v-if="auth.isLoggedIn && !organized" #action>
              <BaseButton size="sm" pill :loading="waiting" @click="summarize">AI로 한눈에 보기</BaseButton>
            </template>
          </SpotIntro>
          <SpotUsage v-if="!organized" class="place__section" :spot="spot" />
          <SpotNearby
            v-if="organized"
            class="place__section place__step"
            style="--step: 5"
            :spot-id="spot.spotId"
            :sights="spot.nearbySights"
            :foods="spot.nearbyFoods"
          />
          <SpotRecommend
            v-if="guide"
            class="place__section place__step"
            style="--step: 6"
            :people="guide.recommendedFor"
            :paragraphs="paragraphs"
          />
        </div>

        <aside class="place__side" aria-label="위치와 더 알아보기">
          <section v-if="marker" class="place__section" aria-labelledby="place-map-title">
            <h2 id="place-map-title" class="place__h2">위치</h2>
            <MapView class="place__map" :markers="markers" :height="260" :label="`${spot.title} 위치 지도`" />
          </section>

          <section v-if="naver" class="place__section" aria-labelledby="place-naver-title">
            <h2 id="place-naver-title" class="place__h2">더 알아보기</h2>
            <ul class="place__more">
              <li>
                <a :href="naver.blog" target="_blank" rel="noopener noreferrer" class="place__more-link">
                  <span class="place__more-name">블로그 후기</span>
                  <span class="place__more-desc">다녀온 사람들의 글과 사진</span>
                  <span class="sr-only"> (네이버, 새 창)</span>
                </a>
              </li>
              <li>
                <a :href="naver.search" target="_blank" rel="noopener noreferrer" class="place__more-link">
                  <span class="place__more-name">네이버 검색</span>
                  <span class="place__more-desc">영업시간, 홈페이지, 방문자 리뷰</span>
                  <span class="sr-only"> (새 창)</span>
                </a>
              </li>
            </ul>
          </section>

          <div class="place__actions">
            <BaseButton :to="courseLink" block>이 장소로 코스 만들기</BaseButton>
            <BaseButton variant="secondary" block @click="goBack">목록으로</BaseButton>
          </div>
        </aside>
      </div>
    </article>
  </div>
</template>

<style scoped>
.place__title {
  font-size: clamp(28px, 4vw, 40px);
  line-height: 1.3;
  letter-spacing: -0.5px;
}

.place__meta {
  margin-top: 6px;
  color: var(--c-muted);
}

/* 한 줄 소개 */
.place__headline {
  margin-top: 14px;
  font-family: var(--font-title);
  font-size: clamp(20px, 2.6vw, 26px);
  line-height: 1.45;
  color: var(--c-pine-dark);
  word-break: keep-all;
}

.place__headline--wait {
  color: var(--c-muted);
}

.place__taste {
  margin-top: 18px;
  max-width: 640px;
}

/* "AI로 한눈에 보기"를 누르면 구역이 위에서부터 차례로 내려오며 펼쳐진다 */
.place--reveal .place__step {
  animation: place-unroll 0.55s cubic-bezier(0.22, 0.8, 0.3, 1) backwards;
  animation-delay: calc(var(--step) * 130ms);
}

/* 구역 안의 줄과 카드도 하나씩 이어서 나온다 */
.place--reveal :deep(:is(.usage__row, .intro__points li, .nearby__item, .recommend__people li)) {
  --item: 7;
  animation: place-drop 0.45s cubic-bezier(0.22, 0.8, 0.3, 1) backwards;
  animation-delay: calc(var(--step) * 130ms + var(--item) * 55ms + 80ms);
}

.place--reveal :deep(:is(.usage__row, li):nth-child(1)) {
  --item: 0;
}
.place--reveal :deep(:is(.usage__row, li):nth-child(2)) {
  --item: 1;
}
.place--reveal :deep(:is(.usage__row, li):nth-child(3)) {
  --item: 2;
}
.place--reveal :deep(:is(.usage__row, li):nth-child(4)) {
  --item: 3;
}
.place--reveal :deep(:is(.usage__row, li):nth-child(5)) {
  --item: 4;
}
.place--reveal :deep(:is(.usage__row, li):nth-child(6)) {
  --item: 5;
}

@keyframes place-unroll {
  from {
    opacity: 0;
    transform: translateY(-28px);
    clip-path: inset(0 0 100% 0);
  }
  to {
    opacity: 1;
    transform: none;
    clip-path: inset(0);
  }
}

@keyframes place-drop {
  from {
    opacity: 0;
    transform: translateY(-14px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .place--reveal .place__step,
  .place--reveal :deep(:is(.usage__row, .intro__points li, .nearby__item, .recommend__people li)) {
    animation: none;
  }
}

.place__layout {
  margin-top: 28px;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 32px 40px;
}

.place__main {
  flex: 1 1 520px;
  min-width: 0;
}

.place__side {
  flex: 1 1 320px;
  min-width: 0;
}

/* 긴 본문을 읽는 동안 지도와 버튼이 따라온다. 낮은 화면에서는 아래쪽이 가려지므로 붙이지 않는다 */
@media (min-height: 700px) {
  .place__side {
    position: sticky;
    top: 24px;
  }
}

.place__section {
  margin-top: 28px;
}

/* 본문은 구역마다 내용이 달라 사이를 넓게 띄운다 */
.place__main > .place__section {
  margin-top: 56px;
}

/* 사진이 없으면 다음 내용이 맨 위에 온다 */
.place__layout .place__section:first-child {
  margin-top: 0;
}

.place__h2 {
  font-size: 22px;
}

.place__more {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px;
}

.place__more-link {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px 14px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-md);
  color: inherit;
  text-decoration: none;
}

.place__more-link:hover {
  background: var(--c-tint-1);
}

.place__more-name {
  font-weight: 700;
}

.place__more-desc {
  color: var(--c-muted);
  font-size: var(--fs-sub);
}

.place__map {
  margin-top: 10px;
}

.place__actions {
  margin-top: 28px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.place__actions--inline {
  flex-direction: row;
  margin-top: 16px;
}

.place__missing {
  padding-block: 24px;
}

.place__missing-desc {
  margin-top: 10px;
  color: var(--c-muted);
}

.place__missing-action {
  margin-top: 20px;
}
</style>
