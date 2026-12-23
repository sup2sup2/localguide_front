<script setup>
// 동네 투어 목록(공개). 조건은 URL 쿼리에 두고(뒤로 가기·새로고침에도 같은 결과) 화면은 쿼리에서 다시 읽는다.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getGuideRecruits } from '@/api/guideRecruits'
import BaseButton from '@/components/common/BaseButton.vue'
import ChipGroup from '@/components/common/ChipGroup.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import PaginationNav from '@/components/contents/PaginationNav.vue'
import RegionSelect from '@/components/contents/RegionSelect.vue'
import { sameQuery } from '@/components/contents/exploreQuery'
import { useHeldHeight } from '@/components/contents/useHeldHeight'
import { useScrollAfterPaging } from '@/components/contents/useScrollAfterPaging'
import GuideCard from '@/components/guides/GuideCard.vue'
import { PAGE_MAX, STATUS_OPTIONS, parseGuideQuery, toGuideParams, toGuideQuery } from '@/components/guides/guideModel'
import { useLoader } from '@/components/mypage/useLoader'

const route = useRoute()
const router = useRouter()
const ownPath = route.path

const state = computed(() => parseGuideQuery(route.query))
const key = computed(() => JSON.stringify(state.value))
const filtered = computed(() => !!(state.value.sidoCode || state.value.status))

// 응답이 어느 조건의 결과인지 함께 보관한다
const loader = useLoader(async ({ signal }) => {
  const id = key.value
  return { id, result: await getGuideRecruits(toGuideParams(state.value), { signal }) }
})
const result = computed(() => (loader.data.value?.id === key.value ? loader.data.value.result : null))
const items = computed(() => result.value?.content || [])
const totalPages = computed(() => Math.min(result.value?.totalPages || 0, PAGE_MAX))
const countText = computed(() => (result.value ? `투어 ${result.value.totalElements.toLocaleString('ko-KR')}개` : ''))

const heading = ref(null)
const resultsSection = ref(null)
const heldHeight = useHeldHeight(resultsSection, loader.loading)

/** 조건을 바꾼다. page를 주지 않으면 1쪽으로 돌린다. */
function update(patch, { replace = false } = {}) {
  const location = { path: ownPath, query: toGuideQuery({ ...state.value, page: 1, ...patch }) }
  return replace ? router.replace(location) : router.push(location)
}

async function reset() {
  await router.push(ownPath)
  await nextTick()
  // 누른 버튼이 사라져 잃은 포커스를 결과 제목으로 옮긴다
  heading.value?.focus({ preventScroll: true })
}

const scrollWhenLoaded = useScrollAfterPaging({
  loading: loader.loading,
  key,
  scroll: () => heading.value?.scrollIntoView?.({ block: 'start' }),
})

async function onPage(page) {
  scrollWhenLoaded(JSON.stringify({ ...state.value, page }))
  await update({ page })
  await nextTick()
  heading.value?.focus({ preventScroll: true })
}

watch(
  () => route.query,
  (query) => {
    if (route.path !== ownPath) return // 다른 화면으로 떠나는 중
    const canonical = toGuideQuery(state.value)
    if (sameQuery(canonical, query)) loader.load()
    else router.replace({ path: ownPath, query: canonical })
  },
  { immediate: true },
)

// 글이 줄어 없는 쪽을 보고 있으면 마지막 쪽으로 옮긴다
watch(result, (r) => {
  const last = Math.max(totalPages.value, 1)
  if (r && state.value.page > last) update({ page: last }, { replace: true })
})
</script>

<template>
  <div class="guides">
    <div class="guides__band">
      <div class="container guides__band-inner">
        <PageHeader title="동네 투어" description="동네를 잘 아는 현지인과 함께 걸어 보세요.">
          <template #actions>
            <BaseButton to="/guides/new" variant="secondary">투어 열기</BaseButton>
          </template>
        </PageHeader>
        <div class="guides__region" role="group" aria-label="지역">
          <RegionSelect
            :sido-code="state.sidoCode"
            :sigungu-code="state.sigunguCode"
            @change="update($event)"
            @invalid="update($event, { replace: true })"
          />
        </div>
      </div>
    </div>

    <div class="container guides__body">
      <ChipGroup label="모집 상태" :options="STATUS_OPTIONS" :model-value="state.status" @change="update({ status: $event })" />

      <section
        ref="resultsSection"
        class="guides__results"
        :style="heldHeight"
        aria-labelledby="guides-count"
        :aria-busy="loader.loading.value ? 'true' : undefined"
      >
        <h2 id="guides-count" ref="heading" class="guides__count" tabindex="-1">{{ countText || '투어' }}</h2>
        <p class="sr-only" role="status">{{ countText }}</p>

        <ErrorNotice
          v-if="loader.error.value"
          :error="loader.error.value"
          retry
          :retrying="loader.loading.value"
          @retry="loader.load"
        />
        <LoadingBlock v-else-if="!result" :lines="4" label="투어를 불러오는 중" />
        <EmptyState
          v-else-if="!items.length"
          :message="filtered ? '이 조건에 맞는 투어가 없어요.' : '아직 열린 투어가 없어요.'"
          :description="filtered ? '지역이나 모집 상태를 바꿔 보세요.' : '현지인 인증을 했다면 첫 투어를 열어 보세요.'"
          :action-label="filtered ? '조건 초기화' : ''"
          @action="reset"
        />
        <ul v-else class="guides__grid">
          <li v-for="item in items" :key="item.recruitId"><GuideCard :item="item" /></li>
        </ul>

        <PaginationNav
          v-if="result && !loader.error.value"
          class="guides__pager"
          label="투어 쪽 이동"
          :page="state.page"
          :total-pages="totalPages"
          :disabled="loader.loading.value"
          @change="onPage"
        />
      </section>
    </div>
  </div>
</template>

<style scoped>
.guides__band {
  background: var(--c-sage);
}

.guides__band-inner {
  padding-block: 40px;
}

.guides__region {
  margin-top: 22px;
  max-width: 480px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.guides__body {
  padding-block: 32px 72px;
}

.guides__results {
  margin-top: 28px;
}

.guides__count {
  margin-bottom: 16px;
  scroll-margin-top: 16px;
  font-family: var(--font-body);
  font-size: 17px;
}

.guides__grid {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  gap: 20px;
}

.guides__pager {
  margin-top: 40px;
}

@media (max-width: 640px) {
  .guides__band-inner {
    padding-block: 28px;
  }
  .guides__body {
    padding-block: 24px 48px;
  }
}
</style>
