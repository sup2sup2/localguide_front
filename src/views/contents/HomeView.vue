<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getContents } from '@/api/contents'
import { getMyCourses } from '@/api/users'
import { useAuthStore } from '@/stores/auth'
import { CONTENT_TYPE_OPTIONS, SOURCE_OPTIONS } from '@/utils/contentTypes'
import BaseButton from '@/components/common/BaseButton.vue'
import ChipGroup from '@/components/common/ChipGroup.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import ContentCard from '@/components/contents/ContentCard.vue'
import SearchForm from '@/components/contents/SearchForm.vue'
import { toExploreQuery } from '@/components/contents/exploreQuery'
import { consumeWithdrawalNotice } from '@/components/mypage/withdrawalNotice'
import { travelTimeText } from '@/components/courses/courseModel'
import { useLoader } from '@/components/mypage/useLoader'

const router = useRouter()
const auth = useAuthStore()

// 탈퇴 완료 안내: 알림 영역(role=status)은 처음부터 두고, 보조기기가 영역을 등록한 뒤
// 잠시 있다가 내용을 채워야 바뀐 내용으로 읽힌다(마운트 직후 바로 채우면 놓치는 경우가 있다).
const NOTICE_DELAY_MS = 200
const withdrawn = ref(false)
let noticeTimer = null
const title = ref(null)

async function closeNotice() {
  withdrawn.value = false
  await nextTick()
  // 닫기 버튼이 사라져 잃은 포커스를 화면 제목으로 옮긴다
  title.value?.focus({ preventScroll: true })
}

// 동네 선택(히어로 폼)은 아래 "둘러보기" 구역의 지역 조건도 된다.
const sidoCode = ref('')
const sigunguCode = ref('')
const regionNames = ref({ sidoName: '', sigunguName: '' })

function setRegion({ sidoCode: s, sigunguCode: g }) {
  sidoCode.value = s || ''
  sigunguCode.value = s ? g || '' : ''
}

function onSearch({ keyword }) {
  router.push({
    path: '/explore',
    query: toExploreQuery({ sidoCode: sidoCode.value, sigunguCode: sigunguCode.value, keyword }),
  })
}

// 오른쪽 카드: 로그인했으면 가장 최근에 만든 내 코스, 아니면 코스 만들기 안내
const courses = useLoader(getMyCourses)
const latestCourse = computed(() => {
  if (!auth.isLoggedIn) return null
  const list = courses.data.value
  return Array.isArray(list) && list.length ? list[0] : null
})
const courseCardLoading = computed(() => !auth.ready || (auth.isLoggedIn && courses.loading.value && !courses.data.value))

// 출발·도착 중 있는 값만으로 문장을 만든다. 둘 다 없으면 빈 문자열(줄을 숨긴다).
function courseRoute(c) {
  const from = (c.departureName || '').trim()
  const to = (c.arrivalName || '').trim()
  if (from && to) return `${from}에서 ${to}까지`
  if (from) return `${from}에서 출발`
  if (to) return `${to}에 도착`
  return ''
}

function courseMeta(c) {
  const parts = []
  if (typeof c.stopCount === 'number') parts.push(c.stopCount > 0 ? `경유지 ${c.stopCount}곳` : '경유지 없음')
  const time = travelTimeText(c)
  if (time) parts.push(time)
  return parts.join(', ')
}

watch(
  () => auth.ready && auth.isLoggedIn,
  (loggedIn) => {
    if (loggedIn) courses.load()
    else courses.data.value = null
  },
  { immediate: true },
)

// 현지인 노트: 최신 3개. 없으면 구역을 숨긴다(불러오는 중에도 숨겨 자리가 생겼다 사라지지 않게 한다).
const notes = useLoader(() => getContents({ source: 'LOCAL', sort: 'latest' }))
const noteList = computed(() => (notes.data.value?.content || []).slice(0, 3))
const showNotes = computed(() => !!notes.error.value || noteList.value.length > 0)
const NOTE_TINTS = ['var(--c-tint-1)', 'var(--c-tint-2)', 'var(--c-tint-3)']

function noteMeta(n) {
  const parts = []
  if (n.regionName) parts.push(n.regionName)
  if (typeof n.likeCount === 'number') parts.push(`좋아요 ${n.likeCount.toLocaleString('ko-KR')}`)
  return parts.join(', ')
}

// 둘러보기: 동네 + 출처 + 유형, 12개
const source = ref('ALL')
const contentTypeId = ref(null)
const browseParams = computed(() => ({
  source: source.value === 'ALL' ? undefined : source.value,
  sidoCode: sidoCode.value || undefined,
  sigunguCode: (sidoCode.value && sigunguCode.value) || undefined,
  contentTypeId: contentTypeId.value ?? undefined,
  page: 1,
}))
const browse = useLoader(() => getContents(browseParams.value))
const browseList = computed(() => browse.data.value?.content || [])
const regionLabel = computed(() => regionNames.value.sigunguName || regionNames.value.sidoName || '전국')
const moreTo = computed(() => ({
  path: '/explore',
  query: toExploreQuery({
    source: source.value,
    sidoCode: sidoCode.value,
    sigunguCode: sigunguCode.value,
    contentTypeId: contentTypeId.value,
  }),
}))

watch(browseParams, () => browse.load(), { deep: true })

onMounted(() => {
  if (consumeWithdrawalNotice()) {
    noticeTimer = setTimeout(() => {
      noticeTimer = null
      withdrawn.value = true
    }, NOTICE_DELAY_MS)
  }
  notes.load()
  browse.load()
})

onBeforeUnmount(() => {
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>

<template>
  <div class="home">
    <div class="container home__notice-wrap" role="status">
      <div v-if="withdrawn" class="home__notice">
        <p>탈퇴가 끝났어요. 그동안 Masil을 이용해 주셔서 고마워요.</p>
        <button type="button" class="home__notice-close" @click="closeNotice">
          <span class="sr-only">안내 닫기</span>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>

    <section class="hero" aria-labelledby="home-title">
      <div class="container hero__inner">
        <div class="hero__text">
          <h1 id="home-title" ref="title" class="hero__title" tabindex="-1">천천히 걸어야<br />보이는 동네가 있어요</h1>
          <p class="hero__desc">현지인이 직접 걸어 보고 남긴 산책 노트와 관광공사의 공식 정보를 함께 찾아보세요.</p>
          <SearchForm
            class="hero__form"
            :sido-code="sidoCode"
            :sigungu-code="sigunguCode"
            @region-change="setRegion"
            @region-invalid="setRegion"
            @region-names="regionNames = $event"
            @submit="onSearch"
          />
        </div>

        <article
          class="course-card"
          aria-labelledby="course-card-title"
          :aria-busy="courseCardLoading ? 'true' : undefined"
        >
          <template v-if="courseCardLoading">
            <h2 id="course-card-title" class="course-card__title">산책 코스</h2>
            <LoadingBlock :lines="3" label="코스를 불러오는 중" />
          </template>
          <template v-else-if="latestCourse">
            <h2 id="course-card-title" class="course-card__title">최근에 만든 내 코스</h2>
            <p class="course-card__name">
              <RouterLink :to="`/courses/${encodeURIComponent(latestCourse.courseId)}`">{{ latestCourse.title }}</RouterLink>
            </p>
            <p v-if="courseRoute(latestCourse)" class="course-card__route">{{ courseRoute(latestCourse) }}</p>
            <p v-if="courseMeta(latestCourse)" class="course-card__meta">{{ courseMeta(latestCourse) }}</p>
            <p class="course-card__foot">
              <RouterLink to="/courses">내 코스 모두 보기</RouterLink>
            </p>
          </template>
          <template v-else>
            <h2 id="course-card-title" class="course-card__title">나만의 산책 코스</h2>
            <p class="course-card__desc">
              가 보고 싶은 곳을 골라 순서대로 이으면, 도보나 자동차로 가는 길과 걸리는 시간을 계산해 드려요.
            </p>
            <BaseButton class="course-card__action" to="/courses/new">코스 만들기</BaseButton>
          </template>
        </article>
      </div>
    </section>

    <div class="container home__body">
      <section v-if="showNotes" class="notes" aria-labelledby="notes-title">
        <div class="section-head">
          <h2 id="notes-title" class="section-head__title">현지인이 쓴 산책 노트</h2>
          <RouterLink :to="{ path: '/explore', query: { source: 'LOCAL' } }" class="section-head__link">
            노트 모두 보기
          </RouterLink>
        </div>
        <ErrorNotice
          v-if="notes.error.value"
          class="notes__error"
          :error="notes.error.value"
          retry
          :retrying="notes.loading.value"
          @retry="notes.load"
        />
        <ul v-else class="notes__grid">
          <li v-for="(n, i) in noteList" :key="`${n.source}-${n.id}`">
            <article class="note">
              <div class="note__media" :style="{ background: NOTE_TINTS[i % NOTE_TINTS.length] }" aria-hidden="true"></div>
              <h3 class="note__title">
                <RouterLink :to="`/posts/${encodeURIComponent(n.id)}`" class="note__link">{{ n.title }}</RouterLink>
              </h3>
              <p v-if="noteMeta(n)" class="note__meta">{{ noteMeta(n) }}</p>
            </article>
          </li>
        </ul>
      </section>

      <section class="browse" aria-labelledby="browse-title">
        <div class="browse__head">
          <h2 id="browse-title" class="section-head__title">{{ regionLabel }} 둘러보기</h2>
          <ChipGroup v-model="source" mode="tabs" label="출처" :options="SOURCE_OPTIONS" controls="home-browse-results" />
        </div>
        <ChipGroup v-model="contentTypeId" class="browse__types" label="유형" :options="CONTENT_TYPE_OPTIONS" />

        <!-- 출처 탭은 패널을 바꾸지 않고 이 목록을 거르므로 tabpanel이 아닌 일반 영역으로 두고 aria-controls로만 잇는다 -->
        <div
          id="home-browse-results"
          class="browse__results"
          :aria-busy="browse.loading.value ? 'true' : undefined"
        >
          <ErrorNotice
            v-if="browse.error.value"
            :error="browse.error.value"
            retry
            :retrying="browse.loading.value"
            @retry="browse.load"
          />
          <LoadingBlock v-else-if="browse.loading.value" :lines="4" label="목록을 불러오는 중" />
          <EmptyState v-else-if="browse.data.value && browseList.length === 0" message="이 조건에 맞는 곳이 없어요. 유형을 전체로 바꿔 보세요." />
          <ul v-else-if="browseList.length" class="card-grid">
            <li v-for="item in browseList" :key="`${item.source}-${item.id}`">
              <ContentCard :item="item" />
            </li>
          </ul>
        </div>

        <div v-if="browseList.length && !browse.error.value" class="browse__more">
          <BaseButton variant="secondary" pill :to="moreTo">더 보기</BaseButton>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home__notice {
  margin-top: 12px;
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 8px 10px 16px;
  border-radius: var(--r-md);
  background: var(--c-tag-local-bg);
  color: var(--c-ink);
}

.home__notice p {
  flex: 1 1 auto;
}

.home__notice-close {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--tap);
  height: var(--tap);
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--c-ink);
}

.home__notice-close:hover {
  background: rgba(34, 48, 43, 0.08);
}

/* 히어로 (원본: sage, 52px 32px, 40px 간격) */
.hero {
  background: var(--c-sage);
}

.hero__inner {
  padding-block: 52px;
  display: flex;
  flex-wrap: wrap;
  gap: 40px;
  align-items: center;
}

.hero__text {
  flex: 1 1 500px;
  min-width: 0;
}

.hero__title {
  font-size: clamp(32px, 5.2vw, 50px);
  line-height: 1.3;
  letter-spacing: -1px;
}

.hero__desc {
  margin-top: 16px;
  max-width: 460px;
  font-size: 17px;
  color: var(--c-muted);
}

.hero__form {
  margin-top: 26px;
}

.course-card {
  flex: 1 1 380px;
  min-width: 0;
  padding: 24px;
  border-radius: var(--r-xl);
  background: var(--c-white);
}

.course-card__title {
  font-size: 23px;
}

.course-card__name {
  margin-top: 6px;
  font-size: 18px;
  font-weight: 700;
}

.course-card__name a {
  color: var(--c-ink);
  text-decoration: none;
}

.course-card__name a:hover {
  color: var(--c-pine);
  text-decoration: underline;
}

.course-card__route,
.course-card__meta {
  margin-top: 2px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.course-card__route {
  margin-top: 8px;
}

.course-card__foot {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--c-line);
  font-size: var(--fs-sub);
  font-weight: 500;
}

.course-card__foot a {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
}

.course-card__desc {
  margin-top: 8px;
  color: var(--c-muted);
}

.course-card__action {
  margin-top: 18px;
}

/* 본문 (원본 main: 48px 32px 72px) */
.home__body {
  padding-block: 48px 72px;
}

.section-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 4px 12px;
}

.section-head__title {
  font-size: clamp(24px, 3vw, 30px);
}

.section-head__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  font-weight: 500;
}

.notes__error {
  margin-top: 20px;
}

.notes__grid {
  margin: 20px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr));
  gap: 28px;
}

.note {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.note__media {
  aspect-ratio: 3 / 2;
  border-radius: var(--r-lg);
}

.note__title {
  font-size: 21px;
  line-height: 1.4;
}

.note__link {
  color: var(--c-ink);
  text-decoration: none;
}

/* 제목 링크를 카드 전체로 넓힌다. 포커스 링도 카드 전체에 그린다 */
.note__link::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--r-lg);
}

.note:hover .note__link {
  color: var(--c-pine);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.note__link:focus-visible {
  outline: none;
  box-shadow: none;
}
.note__link:focus-visible::after {
  outline: 3px solid var(--c-mustard);
  outline-offset: var(--focus-inner);
  box-shadow: 0 0 0 var(--focus-inner) var(--c-pine);
}

.note__meta {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

/* 노트 구역이 숨겨지면 둘러보기가 맨 위로 온다 */
.browse {
  margin-top: 60px;
}

.browse:first-child {
  margin-top: 0;
}

.browse__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
}

.browse__types {
  margin-top: 14px;
}

.browse__results {
  margin-top: 22px;
}

.card-grid {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr));
  gap: 26px 20px;
}

.browse__more {
  margin-top: 36px;
  text-align: center;
}

@media (max-width: 640px) {
  .hero__inner {
    padding-block: 36px;
    gap: 28px;
  }

  .course-card {
    padding: 20px;
  }

  .home__body {
    padding-block: 36px 56px;
  }
}
</style>
