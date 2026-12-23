<script setup>
// 내 결제 내역(/me/payments). 회원 전용.
import { computed, onMounted } from 'vue'
import { getMyPayments } from '@/api/payments'
import { formatDateTime } from '@/utils/format'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import { useSignedOut } from '@/components/auth/useSignedOut'
import BaseButton from '@/components/common/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { useLoader } from '@/components/mypage/useLoader'
import FeeTag from '@/components/payments/FeeTag.vue'
import { formatWon, isInProgress, receiptHref } from '@/components/payments/paymentModel'

const loader = useLoader(getMyPayments)
const list = computed(() => (Array.isArray(loader.data.value) ? loader.data.value : []))
/** 확인 중이거나 환불 중인 결제가 있으면 상태가 곧 바뀐다 */
const changing = computed(() => list.value.some((p) => isInProgress(p.status)))

const { loggedIn, signedOut } = useSignedOut({ load: loader.load, clear: loader.reset })
onMounted(loader.load)
</script>

<template>
  <div class="container page" :aria-busy="loader.loading.value ? 'true' : undefined">
    <PageHeader title="결제 내역" description="투어에 낸 참가비예요. 테스트 결제라 실제로 나간 돈은 없어요.">
      <template #actions>
        <BaseButton to="/me" variant="secondary">마이페이지로</BaseButton>
      </template>
    </PageHeader>

    <SignedOutNotice
      v-if="signedOut"
      class="history"
      view-only
      message="로그아웃돼 결제 내역을 볼 수 없어요. 다른 탭에서 같은 계정으로 로그인했다면 다시 확인해 주세요."
    />
    <div v-else-if="loggedIn" class="history">
      <ErrorNotice
        v-if="loader.error.value"
        :error="loader.error.value"
        retry
        :retrying="loader.loading.value"
        @retry="loader.load"
      />
      <LoadingBlock v-else-if="!loader.data.value" :lines="4" label="결제 내역을 불러오는 중" />
      <EmptyState
        v-else-if="!list.length"
        message="아직 결제한 참가비가 없어요."
        description="참가비가 있는 투어는 가이드가 신청을 승인한 뒤에 결제해요."
        action-label="동네 투어 보기"
        action-to="/guides"
      />
      <template v-else>
        <div v-if="changing" class="history__changing">
          <p>확인 중이거나 환불 중인 결제가 있어요. 끝나기까지 몇 분 걸릴 수 있어요.</p>
          <BaseButton size="sm" variant="secondary" :loading="loader.loading.value" @click="loader.load">다시 확인</BaseButton>
        </div>
        <ul class="history__list">
          <li v-for="p in list" :key="p.paymentId" class="payment">
            <div class="payment__head">
              <h2 class="payment__title">
                <RouterLink v-if="p.recruitId" :to="`/guides/${encodeURIComponent(p.recruitId)}`">{{ p.orderName }}</RouterLink>
                <template v-else>{{ p.orderName }}</template>
              </h2>
              <p class="payment__amount">{{ formatWon(p.amount) }} <FeeTag :status="p.status" /></p>
            </div>
            <ul class="payment__meta">
              <li v-if="p.approvedAt">{{ formatDateTime(p.approvedAt) }} 결제<template v-if="p.method"> ({{ p.method }})</template></li>
              <li v-if="p.refundedAt">{{ formatDateTime(p.refundedAt) }} 환불</li>
              <li v-if="p.cancelReason">환불 이유: {{ p.cancelReason }}</li>
              <li v-if="!p.recruitId">지워진 투어예요.</li>
            </ul>
            <a
              v-if="receiptHref(p.receiptUrl)"
              :href="receiptHref(p.receiptUrl)"
              target="_blank"
              rel="noopener noreferrer"
              class="payment__receipt"
              :aria-label="`${p.orderName} 영수증 보기 (새 탭)`"
            >
              영수증 보기
            </a>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<style scoped>
.history {
  margin-top: 28px;
}

.history__changing {
  margin-bottom: 8px;
  padding: 12px 16px;
  border-radius: var(--r-md);
  background: var(--c-tint-4);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.history__list,
.payment__meta {
  margin: 0;
  padding: 0;
  list-style: none;
}

.payment {
  padding: 20px 0 14px;
  border-bottom: 1px solid var(--c-line);
}

.payment__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 20px;
}

.payment__title {
  min-width: 0;
  font-size: 19px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.payment__amount {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.payment__meta {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 2px 18px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.payment__receipt {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  font-size: var(--fs-sub);
  font-weight: 500;
}
</style>
