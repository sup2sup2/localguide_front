<script setup>
// 현지인 인증 상태 요약. 마이페이지 카드와 인증 화면 위쪽에서 함께 쓴다.
import { computed } from 'vue'
import { formatDate, seoulNow } from '@/utils/format'
import BaseButton from '@/components/common/BaseButton.vue'
import { daysLeft, regionNameOf, verificationState } from './verification'

const props = defineProps({
  /** GET /local-verifications/me 응답 */
  verification: { type: Object, default: null },
  /** 인증 화면으로 가는 버튼을 보일지 */
  showAction: { type: Boolean, default: true },
  /** 남은 날수 계산 기준 시각(테스트용) */
  now: { type: Date, default: null },
})

const state = computed(() => verificationState(props.verification))
const region = computed(() => regionNameOf(props.verification))
const until = computed(() => formatDate(props.verification?.expiresAt))
const left = computed(() => daysLeft(props.verification?.expiresAt, props.now ?? seoulNow()))
</script>

<template>
  <div :class="['vstatus', `vstatus--${state}`]">
    <template v-if="state === 'active'">
      <p class="vstatus__main">{{ region }} 현지인</p>
      <p class="vstatus__sub">
        {{ until }}까지 유지돼요. <strong>{{ left }}일</strong> 남았어요.
      </p>
      <div v-if="showAction" class="vstatus__action">
        <BaseButton variant="ghost" size="sm" to="/me/verification">다른 동네로 다시 인증하기</BaseButton>
      </div>
    </template>

    <template v-else-if="state === 'expired'">
      <p class="vstatus__main">{{ region }} 인증이 끝났어요</p>
      <p class="vstatus__sub">{{ until }}에 기간이 지났어요. 다시 인증하면 90일 동안 유지돼요.</p>
      <div v-if="showAction" class="vstatus__action">
        <BaseButton size="sm" to="/me/verification">인증하러 가기</BaseButton>
      </div>
    </template>

    <template v-else>
      <p class="vstatus__main">아직 동네를 인증하지 않았어요</p>
      <p class="vstatus__sub">지금 있는 동네를 인증하면 그 동네 현지인으로 표시돼요.</p>
      <div v-if="showAction" class="vstatus__action">
        <BaseButton size="sm" to="/me/verification">인증하러 가기</BaseButton>
      </div>
    </template>
  </div>
</template>

<style scoped>
.vstatus__main {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: 22px;
  line-height: 1.4;
}

.vstatus--active .vstatus__main {
  color: var(--c-pine);
}

.vstatus__sub {
  margin-top: 4px;
  color: var(--c-muted);
}

.vstatus__sub strong {
  color: var(--c-ink);
}

.vstatus__action {
  margin-top: 14px;
}

.vstatus--active .vstatus__action {
  margin-left: -14px;
}
</style>
