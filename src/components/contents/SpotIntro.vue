<script setup>
// 관광공사 소개글 원문. AI가 정리한 소개가 있으면 그 자리에 즐길 거리를 보여 준다.
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import { useAuthStore } from '@/stores/auth'

defineProps({
  /** TourSpotGuide. 없으면 null */
  guide: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  /** AI 소개를 받지 못한 오류 */
  error: { type: Object, default: null },
  /** 관광공사 소개글 문단 */
  paragraphs: { type: Array, default: () => [] },
  /** 관광공사에서 소개를 받지 못했는지 */
  unavailable: { type: Boolean, default: false },
})
defineEmits(['retry'])

const auth = useAuthStore()
const route = useRoute()
const loginTo = computed(() => ({ path: '/login', query: { redirect: route.fullPath } }))
</script>

<template>
  <section class="intro" aria-labelledby="intro-title" :aria-busy="loading ? 'true' : undefined">
    <div class="intro__head">
      <h2 id="intro-title" class="intro__title">{{ guide ? '즐길 거리' : '소개' }}</h2>
      <slot name="action" />
    </div>

    <LoadingBlock v-if="loading" :lines="5" label="소개를 정리하는 중" />

    <ul v-else-if="guide" class="intro__points">
      <li v-for="(point, i) in guide.highlights" :key="i">
        <strong class="intro__point-title">{{ point.title }}</strong>
        <span>{{ point.description }}</span>
      </li>
    </ul>

    <p v-else-if="!paragraphs.length" class="intro__note">
      {{ unavailable ? '소개를 불러오지 못했어요. 잠시 뒤 다시 들어와 보세요.' : '아직 등록된 소개가 없어요.' }}
    </p>

    <template v-else>
      <ErrorNotice v-if="error" class="intro__error" :error="error" retry @retry="$emit('retry')" />
      <div class="intro__text">
        <p v-for="(para, i) in paragraphs" :key="i">{{ para }}</p>
      </div>
      <p v-if="auth.ready && !auth.isLoggedIn" class="intro__login-note">
        <RouterLink :to="loginTo" class="intro__login">로그인</RouterLink>하면 AI가 정리한 소개를 한눈에 볼 수 있어요.
      </p>
    </template>
  </section>
</template>

<style scoped>
.intro__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.intro__error {
  margin-top: 14px;
}

.intro__title {
  font-size: 26px;
}

.intro__note {
  margin-top: 10px;
  color: var(--c-muted);
}

.intro__points {
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.intro__points li {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 18px 20px;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-lg);
  word-break: keep-all;
}

/* 홀수 개면 마지막 카드가 한 줄을 채운다 */
.intro__points li:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}

.intro__point-title {
  color: var(--c-pine);
  font-size: 17px;
  line-height: 1.4;
}

.intro__text {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 68ch;
}

.intro__login-note {
  margin-top: 16px;
  color: var(--c-muted);
  font-size: var(--fs-small);
}

.intro__login {
  padding-block: 10px;
}

@media (max-width: 640px) {
  .intro__points {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
