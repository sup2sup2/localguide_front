<script setup>
// 내가 연 투어의 정산 내역(/me/settlements). 회원 전용. 실제로 송금하지 않는 모의 정산이다.
import { computed, onMounted } from 'vue'
import { getMySettlements } from '@/api/payments'
import { formatDate, formatDateTime } from '@/utils/format'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import { useSignedOut } from '@/components/auth/useSignedOut'
import BaseButton from '@/components/common/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { useLoader } from '@/components/mypage/useLoader'
import { SETTLEMENT_STATUS, formatWon, settlementTotals } from '@/components/payments/paymentModel'

const loader = useLoader(getMySettlements)
const list = computed(() => (Array.isArray(loader.data.value) ? loader.data.value : []))
const totals = computed(() => settlementTotals(list.value))

const { loggedIn, signedOut } = useSignedOut({ load: loader.load, clear: loader.reset })
onMounted(loader.load)
</script>

<template>
  <div class="container page" :aria-busy="loader.loading.value ? 'true' : undefined">
    <PageHeader
      title="정산 내역"
      description="참가비에서 수수료 10%를 뺀 금액을 투어가 시작하고 3일 뒤에 정산해요. 기록만 남기는 모의 정산이라 실제로 입금되지는 않아요."
    >
      <template #actions>
        <BaseButton to="/me" variant="secondary">마이페이지로</BaseButton>
      </template>
    </PageHeader>

    <SignedOutNotice
      v-if="signedOut"
      class="settlements"
      view-only
      message="로그아웃돼 정산 내역을 볼 수 없어요. 다른 탭에서 같은 계정으로 로그인했다면 다시 확인해 주세요."
    />
    <div v-else-if="loggedIn" class="settlements">
      <ErrorNotice
        v-if="loader.error.value"
        :error="loader.error.value"
        retry
        :retrying="loader.loading.value"
        @retry="loader.load"
      />
      <LoadingBlock v-else-if="!loader.data.value" :lines="4" label="정산 내역을 불러오는 중" />
      <EmptyState
        v-else-if="!list.length"
        message="아직 정산할 참가비가 없어요."
        description="참가비가 있는 투어를 열고, 승인한 참여자가 결제하면 여기에 나와요."
        action-label="투어 열기"
        action-to="/guides/new"
      />
      <template v-else>
        <dl class="totals">
          <div>
            <dt>정산 예정</dt>
            <dd>{{ formatWon(totals.SCHEDULED) }}</dd>
          </div>
          <div>
            <dt>정산 완료</dt>
            <dd>{{ formatWon(totals.COMPLETED) }}</dd>
          </div>
        </dl>
        <ul class="settlements__list">
          <li v-for="(s, i) in list" :key="i" class="settlement">
            <div class="settlement__head">
              <h2 class="settlement__title">
                <RouterLink v-if="s.recruitId" :to="`/guides/${encodeURIComponent(s.recruitId)}`">{{ s.title }}</RouterLink>
                <template v-else>{{ s.title }}</template>
              </h2>
              <p class="settlement__state">
                <span :class="['tag', s.status === 'COMPLETED' ? 'settlement__tag--done' : 'settlement__tag--due']">
                  {{ SETTLEMENT_STATUS[s.status] }}
                </span>
                <span v-if="s.settledAt" class="muted">{{ formatDateTime(s.settledAt) }}</span>
                <span v-else class="muted">{{ formatDate(s.settleDueAt) }}</span>
              </p>
            </div>
            <dl class="settlement__sums">
              <div>
                <dt>결제 인원</dt>
                <dd>{{ s.paymentCount }}명</dd>
              </div>
              <div>
                <dt>참가비 합계</dt>
                <dd>{{ formatWon(s.totalAmount) }}</dd>
              </div>
              <div>
                <dt>수수료</dt>
                <dd>{{ formatWon(s.platformFee) }}</dd>
              </div>
              <div>
                <dt>정산 금액</dt>
                <dd class="settlement__net">{{ formatWon(s.settlementAmount) }}</dd>
              </div>
            </dl>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<style scoped>
.settlements {
  margin-top: 28px;
}

.totals {
  margin: 0;
  padding: 20px 24px;
  border-radius: var(--r-lg);
  background: var(--c-sage);
  display: flex;
  flex-wrap: wrap;
  gap: 14px 56px;
}

.totals dd {
  margin: 0;
  font-size: 24px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.totals dt,
.settlement__sums dt {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.settlements__list {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.settlement {
  padding: 20px 0;
  border-bottom: 1px solid var(--c-line);
}

.settlement__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 20px;
}

.settlement__title {
  min-width: 0;
  font-size: 19px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.settlement__state {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-sub);
}

.settlement__tag--due {
  background: var(--c-tint-4);
  color: var(--c-ink);
}

.settlement__tag--done {
  background: var(--c-sage);
  color: var(--c-pine);
}

.settlement__sums {
  margin: 14px 0 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 10px 20px;
}

.settlement__sums dd {
  margin: 0;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.settlement__sums .settlement__net {
  font-weight: 700;
  color: var(--c-pine);
}
</style>
