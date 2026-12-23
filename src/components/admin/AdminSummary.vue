<script setup>
// 요약 카드 4개. 카드마다 따로 불러와 하나가 실패해도 나머지는 보인다.
import { computed, onMounted } from 'vue'
import { getAdminUsers, getTourSyncLogs } from '@/api/admin'
import { getContents } from '@/api/contents'
import { messageOf } from '@/api/errors'
import { formatDateTime } from '@/utils/format'
import { useLoader } from '@/components/mypage/useLoader'
import { useAdminStore } from '@/stores/admin'
import { SYNC_STATUS_LABELS, formatCount, labelOf } from './adminModel'

const admin = useAdminStore()

// 처음에는 관리자인지 확인하며 막 받은 응답을 쓴다
const users = useLoader(
  async () => admin.takeCheckedUsers() ?? admin.guard(() => getAdminUsers({ page: 1, size: 1 })),
)
const verified = useLoader(() =>
  admin.guard(() => getAdminUsers({ verificationStatus: 'VERIFIED', page: 1, size: 1 })),
)
const spots = useLoader(() => getContents({ source: 'TOUR', page: 1 }))
const syncs = useLoader(() => admin.guard(() => getTourSyncLogs({ page: 1, size: 1 })))

const totalText = (loader, unit) => (loader.data.value ? `${formatCount(loader.data.value.totalElements)}${unit}` : '')
const lastSync = computed(() => syncs.data.value?.content?.[0] ?? null)

const cards = computed(() => [
  { label: '전체 회원', loader: users, value: totalText(users, '명') },
  { label: '유효한 현지인 인증', loader: verified, value: totalText(verified, '명') },
  { label: '관광지', loader: spots, value: totalText(spots, '곳') },
  {
    label: '최근 동기화',
    loader: syncs,
    value: syncs.data.value ? (lastSync.value ? labelOf(SYNC_STATUS_LABELS, lastSync.value.status) : '이력 없음') : '',
    sub: formatDateTime(lastSync.value?.startedAt),
  },
])

/** @param {{sync?: boolean}} [options] sync가 false면 최근 동기화는 빼고 불러온다 */
function load({ sync = true } = {}) {
  cards.value.forEach((c) => {
    if (sync || c.loader !== syncs) c.loader.load()
  })
}

onMounted(() => load())
defineExpose({ load })
</script>

<template>
  <section aria-label="요약">
    <ul class="cards" role="list">
      <li v-for="c in cards" :key="c.label" class="card" :aria-busy="c.loader.loading.value ? 'true' : undefined">
        <p class="card__label">{{ c.label }}</p>
        <template v-if="c.loader.error.value">
          <p class="card__error">{{ messageOf(c.loader.error.value) }}</p>
          <button
            type="button"
            class="card__retry"
            :aria-label="`${c.label} 다시 불러오기`"
            :disabled="c.loader.loading.value"
            @click="c.loader.load"
          >
            다시 시도
          </button>
        </template>
        <template v-else-if="c.value">
          <p class="card__value">{{ c.value }}</p>
          <p v-if="c.sub" class="card__sub">{{ c.sub }}</p>
        </template>
        <p v-else class="card__sub">불러오는 중</p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.cards {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
  gap: 12px;
}

.card {
  min-width: 0;
  min-height: 112px;
  padding: 16px 18px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-lg);
}

.card__label,
.card__sub,
.card__error {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.card__error {
  color: var(--c-error);
}

.card__value {
  font-family: var(--font-title);
  font-size: 26px;
  font-weight: 700;
  line-height: 1.4;
}

.card__retry {
  min-height: var(--tap);
  padding: 0;
  border: 0;
  background: none;
  color: var(--c-pine);
  font-weight: 700;
  text-decoration: underline;
}

@media (max-width: 640px) {
  .cards {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
