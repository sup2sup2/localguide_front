<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getContents } from '@/api/contents'
import { CONTENT_TYPE_OPTIONS, SOURCE_OPTIONS } from '@/utils/contentTypes'
import BaseButton from '@/components/common/BaseButton.vue'
import ChipGroup from '@/components/common/ChipGroup.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import ContentCard from '@/components/contents/ContentCard.vue'
import SearchForm from '@/components/contents/SearchForm.vue'
import { DEFAULT_STATE, parseExploreQuery, toContentParams, toExploreQuery } from '@/components/contents/exploreQuery'
import { useHeldHeight } from '@/components/contents/useHeldHeight'
import { consumeWithdrawalNotice } from '@/components/mypage/withdrawalNotice'
import { useLoader } from '@/components/mypage/useLoader'

const route = useRoute()
const router = useRouter()
const ownPath = route.path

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

// 고른 조건(동네, 출처, 유형)은 뒤로 가기와 새로고침에도 남게 URL 쿼리에 둔다. 모르는 값은 무시한다.
// 동네 선택(히어로 폼)은 아래 "둘러보기" 구역의 지역 조건도 된다.
const state = computed(() => {
  const { source, sidoCode, sigunguCode, contentTypeId } = parseExploreQuery(route.query)
  return { source, sidoCode, sigunguCode, contentTypeId }
})
const regionNames = ref({ sidoName: '', sigunguName: '' })

/** 조건을 바꾼다. 고를 때마다 방문 기록이 늘지 않게 replace로 바꾼다. */
function update(patch) {
  const query = { ...route.query } // login=success처럼 조건이 아닌 값은 그대로 둔다
  for (const key of Object.keys(state.value)) delete query[key]
  router.replace({ path: ownPath, query: { ...query, ...toExploreQuery({ ...state.value, ...patch }) } })
}

function setRegion({ sidoCode, sigunguCode }) {
  update({ sidoCode, sigunguCode })
}

function onSearch({ keyword }) {
  router.push({
    path: '/explore',
    query: toExploreQuery({ sidoCode: state.value.sidoCode, sigunguCode: state.value.sigunguCode, keyword }),
  })
}

// 둘러보기: 동네 + 출처 + 유형, 12개
const browse = useLoader((options) => getContents(toContentParams({ ...DEFAULT_STATE, ...state.value }), options))
const browseBox = ref(null)
const heldHeight = useHeldHeight(browseBox, browse.loading)
const browseList = computed(() => browse.data.value?.content || [])
const regionLabel = computed(() => regionNames.value.sigunguName || regionNames.value.sidoName || '전국')
const moreTo = computed(() => ({ path: '/explore', query: toExploreQuery(state.value) }))
/** 결과가 없을 때, 지금 고른 조건 가운데 넓힐 수 있는 것만 알려 준다 */
const emptyMessage = computed(() => {
  const s = state.value
  const wider = [
    s.contentTypeId !== null && '유형을 전체로',
    s.source !== 'ALL' && '출처를 전체로',
    s.sidoCode && '지역을 전국으로',
  ].filter(Boolean)
  if (!wider.length) return '아직 보여 드릴 곳이 없어요.'
  return `이 조건에 맞는 곳이 없어요. ${wider.join(' 바꾸거나 ')} 바꿔 보세요.`
})

watch(
  () => JSON.stringify(state.value),
  () => {
    if (route.path === ownPath) browse.load() // 다른 화면으로 떠나는 중이면 부르지 않는다
  },
)

onMounted(() => {
  if (consumeWithdrawalNotice()) {
    noticeTimer = setTimeout(() => {
      noticeTimer = null
      withdrawn.value = true
    }, NOTICE_DELAY_MS)
  }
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
        </div>
        <SearchForm
          class="hero__form"
          :sido-code="state.sidoCode"
          :sigungu-code="state.sigunguCode"
          @region-change="setRegion"
          @region-invalid="setRegion"
          @region-names="regionNames = $event"
          @submit="onSearch"
        />
      </div>
    </section>

    <div class="container home__body">
      <section class="browse" aria-labelledby="browse-title">
        <div class="browse__head">
          <h2 id="browse-title" class="browse__title">{{ regionLabel }} 둘러보기</h2>
          <ChipGroup
            mode="tabs"
            label="출처"
            :options="SOURCE_OPTIONS"
            :model-value="state.source"
            controls="home-browse-results"
            @change="update({ source: $event })"
          />
        </div>
        <ChipGroup
          class="browse__types"
          label="유형"
          :options="CONTENT_TYPE_OPTIONS"
          :model-value="state.contentTypeId"
          @change="update({ contentTypeId: $event })"
        />

        <!-- 출처 탭은 패널을 바꾸지 않고 이 목록을 거르므로 tabpanel이 아닌 일반 영역으로 두고 aria-controls로만 잇는다 -->
        <div
          id="home-browse-results"
          ref="browseBox"
          class="browse__results"
          :style="heldHeight"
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
          <EmptyState v-else-if="browse.data.value && browseList.length === 0" :message="emptyMessage" />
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
  gap: 26px 40px;
  align-items: center;
}

.hero__text {
  flex: 1 1 460px;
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
  flex: 1 1 460px;
  min-width: 0;
}

/* 본문 (원본 main: 48px 32px 72px) */
.home__body {
  padding-block: 48px 72px;
}

.browse__title {
  font-size: clamp(24px, 3vw, 30px);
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

  .home__body {
    padding-block: 36px 56px;
  }
}
</style>
