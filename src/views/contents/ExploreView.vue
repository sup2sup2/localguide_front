<script setup>
// 둘러보기. 모든 조건은 URL 쿼리에 두고(뒤로 가기·새로고침에도 같은 결과), 화면은 쿼리에서 다시 읽는다.
// - 사용자가 조건을 바꾸면 push(쪽은 1로), 잘못된 쿼리를 바로잡을 때는 replace.
// - notesOnly면 현지인 노트만 보인다(마실 코스, views/courses/NoteListView.vue). 출처는 늘 같으므로 주소에 넣지 않는다.
// - 앞 요청은 취소하고 늦게 온 응답은 무시한다(useLoader: 마지막 요청만 반영).
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getContents } from '@/api/contents'
import { CONTENT_TYPE_OPTIONS, SOURCE_OPTIONS } from '@/utils/contentTypes'
import BaseButton from '@/components/common/BaseButton.vue'
import ChipGroup from '@/components/common/ChipGroup.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ContentCard from '@/components/contents/ContentCard.vue'
import PaginationNav from '@/components/contents/PaginationNav.vue'
import SearchForm from '@/components/contents/SearchForm.vue'
import {
  PAGE_MAX,
  SORT_OPTIONS,
  hasFilters,
  parseExploreQuery,
  sameQuery,
  toContentParams,
  toExploreQuery,
} from '@/components/contents/exploreQuery'
import { useHeldHeight } from '@/components/contents/useHeldHeight'
import { useScrollAfterPaging } from '@/components/contents/useScrollAfterPaging'
import { useLoader } from '@/components/mypage/useLoader'

// 조건을 초기화하라고 안내할 오류(조건 자체가 잘못됨)
const CONDITION_ERRORS = ['INVALID_PAGE_REQUEST', 'KEYWORD_TOO_LONG', 'INVALID_REQUEST']

const props = defineProps({
  /** 현지인 노트만 보일지 */
  notesOnly: { type: Boolean, default: false },
})

const route = useRoute()
const router = useRouter()
const ownPath = route.path

function readQuery(query) {
  const parsed = parseExploreQuery(query)
  return props.notesOnly ? { ...parsed, source: 'LOCAL' } : parsed
}

const withoutFixedSource = (s) => (props.notesOnly ? { ...s, source: 'ALL' } : s)
const toQuery = (s) => toExploreQuery(withoutFixedSource(s))

const state = computed(() => readQuery(route.query))
const filtered = computed(() => hasFilters(withoutFixedSource(state.value)))
const sortId = 'explore-sort'

// 응답이 어느 조건의 결과인지 함께 보관한다
const loader = useLoader(async ({ signal }) => {
  const key = JSON.stringify(toContentParams(state.value))
  const result = await getContents(toContentParams(state.value), { signal })
  return { key, result }
})

const currentKey = computed(() => JSON.stringify(toContentParams(state.value)))
const result = computed(() => {
  const d = loader.data.value
  return d && d.key === currentKey.value ? d.result : null
})
const items = computed(() => (Array.isArray(result.value?.content) ? result.value.content : []))
const totalElements = computed(() => (typeof result.value?.totalElements === 'number' ? result.value.totalElements : 0))
const totalPages = computed(() => (typeof result.value?.totalPages === 'number' ? result.value.totalPages : 0))
// 백엔드는 page를 1~1000만 받으므로 쪽 이동은 1000쪽까지만 보인다(결과 수 N곳은 실제 값 그대로)
const pagerTotal = computed(() => Math.min(totalPages.value, PAGE_MAX))
const pageLimitReached = computed(() => totalPages.value > PAGE_MAX && state.value.page >= PAGE_MAX)

const loading = computed(() => loader.loading.value)
const error = computed(() => loader.error.value)
const conditionError = computed(() => !!error.value && CONDITION_ERRORS.includes(error.value.code))

const countText = computed(() => (result.value ? `${totalElements.value.toLocaleString('ko-KR')}${props.notesOnly ? '개' : '곳'}` : ''))
const emptyText = computed(() => {
  if (!props.notesOnly) return '이 조건에 맞는 곳이 없어요.'
  return filtered.value ? '이 조건에 맞는 노트가 없어요.' : '아직 올라온 산책 노트가 없어요.'
})
const announce = ref('')

const resultsSection = ref(null)
const resultsHeading = ref(null)
const heldHeight = useHeldHeight(resultsSection, loader.loading)
const searchForm = ref(null)

/** 화면이 스스로 바로잡으려는 주소. 여기로 옮겨질 때는 검색어 칸에 쓰던 글자를 둔다 */
let correcting = ''

/** 화면이 스스로 주소를 바로잡는다(replace) */
async function correct(location) {
  const to = router.resolve(location).fullPath
  correcting = to
  const failure = await router.replace(location)
  // 취소됐거나 같은 주소면 아래의 watch가 지우지 못한다
  if (failure && correcting === to) correcting = ''
}

/**
 * 조건을 바꾼다. page를 주지 않으면 1쪽으로 돌린다.
 * 찾기를 누르지 않은 검색어는 적용되지 않으므로 칸을 되돌린다. 화면이 스스로 바로잡을 때(replace)는 쓰던 글자를 둔다.
 * @param {object} patch
 * @param {{replace?: boolean}} [opts]
 */
async function update(patch, { replace = false } = {}) {
  const next = { ...state.value, ...patch }
  if (!('page' in patch)) next.page = 1
  const location = { path: ownPath, query: toQuery(next) }
  if (replace) return correct(location)
  await router.push(location)
  searchForm.value?.fill(state.value.keyword)
}

async function reset() {
  await router.push({ path: ownPath })
  searchForm.value?.fill(state.value.keyword)
  await nextTick()
  // 누른 버튼이 사라져 잃은 포커스를 결과 제목으로 옮긴다
  resultsHeading.value?.focus({ preventScroll: true })
}

const regionOf = ({ sidoCode, sigunguCode }) => ({
  sidoCode: sidoCode || '',
  sigunguCode: sidoCode ? sigunguCode || '' : '',
})

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

const scrollWhenLoaded = useScrollAfterPaging({
  loading,
  key: currentKey,
  scroll: () =>
    resultsSection.value?.scrollIntoView?.({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }),
})

async function onPage(p) {
  scrollWhenLoaded(JSON.stringify(toContentParams({ ...state.value, page: p })))
  await update({ page: p })
  await nextTick()
  resultsHeading.value?.focus({ preventScroll: true })
}

// 쿼리가 바뀌면: 잘못된 값은 바로잡고(replace), 올바르면 불러온다.
// 뒤로·앞으로 가면 검색어가 같아도 찾기를 누르지 않은 글자가 남으므로 칸을 다시 맞춘다.
watch(
  () => route.query,
  (query) => {
    if (route.path !== ownPath) return // 다른 화면으로 떠나는 중
    if (route.fullPath !== correcting) searchForm.value?.fill(state.value.keyword)
    correcting = ''
    const canonical = toQuery(readQuery(query))
    if (!sameQuery(canonical, query)) {
      correct({ path: ownPath, query: canonical })
      return
    }
    announce.value = ''
    loader.load()
  },
  { immediate: true },
)

// 결과를 받은 뒤: 쪽 번호가 범위를 넘으면 마지막 쪽으로 보정하고, 결과 수를 알린다.
watch(result, (r) => {
  if (!r) return
  const page = state.value.page
  const lastPage = Math.min(r.totalPages, PAGE_MAX)
  if (lastPage >= 1 && page > lastPage) {
    update({ page: lastPage }, { replace: true })
    return
  }
  if (r.totalPages < 1 && page > 1) {
    update({ page: 1 }, { replace: true })
    return
  }
  const found = props.notesOnly ? `노트 ${countText.value}를 찾았어요.` : `${countText.value}을 찾았어요.`
  announce.value = totalElements.value > 0 ? found : emptyText.value
})
</script>

<template>
  <div class="explore">
    <div class="explore__band">
      <div class="container explore__band-inner">
        <PageHeader
          :title="notesOnly ? '마실 코스' : '둘러보기'"
          :description="
            notesOnly
              ? '현지인이 직접 걸어 보고 남긴 산책 노트를 동네, 유형, 검색어로 찾아보세요.'
              : '현지인 노트와 관광공사 정보를 동네, 유형, 검색어로 찾아보세요.'
          "
        >
          <template #actions>
            <BaseButton to="/posts/new" variant="secondary">노트 쓰기</BaseButton>
          </template>
        </PageHeader>
        <SearchForm
          ref="searchForm"
          class="explore__form"
          :sido-code="state.sidoCode"
          :sigungu-code="state.sigunguCode"
          :keyword="state.keyword"
          @region-change="update({ ...regionOf($event), keyword: $event.keyword })"
          @region-invalid="update(regionOf($event), { replace: true })"
          @submit="update({ keyword: $event.keyword })"
        />
      </div>
    </div>

    <div class="container explore__body">
      <div class="filters">
        <div class="filters__row">
          <ChipGroup
            v-if="notesOnly"
            class="filters__only-types"
            label="유형"
            :options="CONTENT_TYPE_OPTIONS"
            :model-value="state.contentTypeId"
            @change="update({ contentTypeId: $event })"
          />
          <ChipGroup
            v-else
            mode="tabs"
            label="출처"
            :options="SOURCE_OPTIONS"
            :model-value="state.source"
            controls="explore-results"
            @change="update({ source: $event })"
          />
          <div class="filters__sort">
            <label :for="sortId" class="sr-only">정렬</label>
            <select
              :id="sortId"
              class="input filters__select"
              :value="state.sort"
              @change="update({ sort: $event.target.value })"
            >
              <option v-for="o in SORT_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
          </div>
        </div>
        <ChipGroup
          v-if="!notesOnly"
          class="filters__types"
          label="유형"
          :options="CONTENT_TYPE_OPTIONS"
          :model-value="state.contentTypeId"
          @change="update({ contentTypeId: $event })"
        />
      </div>

      <section ref="resultsSection" class="results" :style="heldHeight" aria-labelledby="explore-results-title">
        <div class="results__head">
          <h2 id="explore-results-title" ref="resultsHeading" class="results__title" tabindex="-1">
            <template v-if="notesOnly">현지인이 쓴 산책 노트 {{ countText }}</template>
            <template v-else-if="countText"><span class="sr-only">검색 결과 </span>{{ countText }}</template>
            <template v-else>검색 결과</template>
          </h2>
          <BaseButton v-if="filtered" variant="ghost" size="sm" @click="reset">조건 초기화</BaseButton>
        </div>
        <p class="sr-only" role="status">{{ announce }}</p>

        <!-- 출처 탭은 패널을 바꾸지 않고 이 목록을 거르므로 tabpanel이 아닌 일반 영역으로 두고 aria-controls로만 잇는다 -->
        <div id="explore-results" class="results__body" :aria-busy="loading ? 'true' : undefined">
          <ErrorNotice
            v-if="error && conditionError"
            :error="error"
            retry
            retry-label="조건 초기화"
            @retry="reset"
          />
          <ErrorNotice v-else-if="error" :error="error" retry :retrying="loading" @retry="loader.load" />
          <LoadingBlock v-else-if="loading || !result" :lines="4" label="목록을 불러오는 중" />
          <EmptyState
            v-else-if="items.length === 0"
            :message="emptyText"
            :description="filtered ? '유형을 전체로 바꾸거나 조건을 초기화해 보세요.' : ''"
            :action-label="filtered ? '조건 초기화' : ''"
            @action="reset"
          />
          <ul v-else class="card-grid">
            <li v-for="item in items" :key="`${item.source}-${item.id}`">
              <ContentCard :item="item" />
            </li>
          </ul>
        </div>

        <PaginationNav
          v-if="result && !error && items.length"
          class="results__pager"
          label="결과 쪽 이동"
          :page="state.page"
          :total-pages="pagerTotal"
          :disabled="loading"
          @change="onPage"
        />
        <p v-if="result && !error && items.length && pageLimitReached" class="results__limit">
          {{ PAGE_MAX.toLocaleString('ko-KR') }}쪽까지만 볼 수 있어요. 지역, 유형, 검색어로 조건을 좁혀 보세요.
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.explore__band {
  background: var(--c-sage);
}

.explore__band-inner {
  padding-block: 40px;
}

.explore__form {
  margin-top: 22px;
}

.explore__body {
  padding-block: 32px 72px;
}

.filters__row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.filters__select {
  min-width: 120px;
  font-weight: 500;
  /* 공통 .input 테두리(--c-line-strong)는 흰 바탕 대비 1.5:1이라, 입력칸 경계가 보이도록 3:1 이상(3.79:1)으로 */
  border-color: var(--c-field-border);
}

/* 정렬을 유형 칩과 한 줄에 놓는다. 좁으면 정렬이 다음 줄로 내려간다 */
.filters__only-types {
  flex: 1 1 0;
  min-width: min(100%, 560px);
}

.filters__types {
  margin-top: 14px;
}

.results {
  margin-top: 32px;
  scroll-margin-top: 16px;
}

.results__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 12px;
}

.results__title {
  font-family: var(--font-body);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0;
}

.results__title:focus {
  outline: none;
  box-shadow: none;
}

.results__title:focus-visible {
  outline: 3px solid var(--c-mustard);
  outline-offset: var(--focus-inner);
  box-shadow: 0 0 0 var(--focus-inner) var(--c-pine);
}

.results__body {
  margin-top: 16px;
}

.card-grid {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr));
  gap: 26px 20px;
}

.results__pager {
  margin-top: 40px;
}

.results__limit {
  margin-top: 14px;
  text-align: center;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

@media (max-width: 640px) {
  .explore__band-inner {
    padding-block: 28px;
  }

  .explore__body {
    padding-block: 24px 48px;
  }
}
</style>
