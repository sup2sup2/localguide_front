<script setup>
// 내 산책 코스 목록(회원 전용). 공개 코스 목록 API가 없어 내 코스만 보여 준다.
import { computed, onMounted } from 'vue'
import { getMyCourses } from '@/api/users'
import { formatDate } from '@/utils/format'
import BaseButton from '@/components/common/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { travelTimeText } from '@/components/courses/courseModel'
import { useLoader } from '@/components/mypage/useLoader'

const courses = useLoader(getMyCourses)
const list = computed(() => (Array.isArray(courses.data.value) ? courses.data.value : []))
const loaded = computed(() => courses.data.value !== null)

function meta(c) {
  const parts = []
  if (typeof c.stopCount === 'number') parts.push(c.stopCount > 0 ? `경유지 ${c.stopCount}곳` : '경유지 없음')
  const time = travelTimeText(c)
  if (time) parts.push(time)
  const made = formatDate(c.createdAt)
  if (made) parts.push(`${made}에 만듦`)
  return parts.join(', ')
}

onMounted(courses.load)
</script>

<template>
  <div class="container page">
    <PageHeader title="내 산책 코스" description="내가 만든 코스만 보여요. 코스를 눌러 지도와 순서를 확인하세요.">
      <template #actions>
        <BaseButton to="/courses/new">새 코스 만들기</BaseButton>
      </template>
    </PageHeader>

    <section class="list" aria-label="내 코스 목록" :aria-busy="courses.loading.value ? 'true' : undefined">
      <ErrorNotice
        v-if="courses.error.value"
        :error="courses.error.value"
        retry
        :retrying="courses.loading.value"
        @retry="courses.load"
      />
      <LoadingBlock v-else-if="courses.loading.value || !loaded" :lines="4" label="내 코스를 불러오는 중" />
      <EmptyState
        v-else-if="!list.length"
        message="아직 만든 산책 코스가 없어요."
        description="출발지와 도착지를 고르고 들를 곳을 이어 첫 코스를 만들어 보세요."
      >
        <template #action>
          <BaseButton to="/courses/new">새 코스 만들기</BaseButton>
        </template>
      </EmptyState>
      <ul v-else class="cards">
        <li v-for="c in list" :key="c.courseId">
          <RouterLink :to="`/courses/${encodeURIComponent(c.courseId)}`" class="card">
            <strong class="card__title">{{ c.title }}</strong>
            <span class="card__route">
              {{ c.departureName }}<span class="sr-only">에서</span>
              <span aria-hidden="true">→</span>
              {{ c.arrivalName }}<span class="sr-only">까지</span>
            </span>
            <span v-if="meta(c)" class="card__meta">{{ meta(c) }}</span>
          </RouterLink>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.list {
  margin-top: 32px;
}

.cards {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
  gap: 16px;
}

.card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  height: 100%;
  padding: 22px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-xl);
  color: var(--c-ink);
  text-decoration: none;
  transition: border-color var(--t-fast), background-color var(--t-fast);
}
.card:hover {
  border-color: var(--c-pine);
  background: var(--c-sage);
  color: var(--c-ink);
}

.card__title {
  font-family: var(--font-title);
  font-size: 20px;
  line-height: 1.4;
}

.card__route {
  font-weight: 500;
}

.card__meta {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

@media (max-width: 640px) {
  .list {
    margin-top: 24px;
  }
  .card {
    padding: 18px;
  }
}
</style>
