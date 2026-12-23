<script setup>
// 신청한 사람이 보는 참가비 상태와 결제 버튼. 금액은 서버가 정하고, 여기서는 결제창을 여는 데까지만 한다.
// 결제창에서 인증이 끝나면 토스가 결과 화면(PaymentResultView)으로 보내고, 거기서 승인을 요청한다.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { createPaymentOrder } from '@/api/payments'
import { useAuthStore } from '@/stores/auth'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import { feeStatus, formatWon } from './paymentModel'
import { closePaymentWindow, openPaymentWindow } from './tossWindow'

const props = defineProps({
  /** GuideRecruit. myApplication이 있어야 한다 */
  recruit: { type: Object, required: true },
  /** 보내다가 로그인이 풀린 이유를 알린다. 로그인이 풀리면 이 구역이 사라지고, 사라진 뒤의 emit은 버려지므로 함수로 받는다 */
  reportSignedOut: { type: Function, required: true },
})

/** 상태가 바뀌었을 수 있어 투어를 다시 읽어야 할 때 */
const emit = defineEmits(['change'])

const auth = useAuthStore()
const status = computed(() => feeStatus(props.recruit, props.recruit.myApplication))
const amount = computed(() => formatWon(props.recruit.feeAmount))
const text = computed(
  () =>
    ({
      MISSED: '참가비를 결제하지 않은 채 투어가 시작됐어요. 참가비는 가이드에게 문의해 주세요.',
      CONFIRMING: '결제 결과를 확인하고 있어요. 새로 결제하지 말고 잠시 뒤 다시 확인해 주세요.',
      PAID: `참가비 ${amount.value}을 결제했어요.`,
      SETTLED: `참가비 ${amount.value}을 결제했어요.`,
      REFUNDING: '낸 참가비를 환불하고 있어요.',
      REFUNDED: '낸 참가비를 모두 환불했어요.',
    })[status.value] || '',
)

const busy = ref(false)
const error = ref(null)
const notice = ref('')
let left = false

async function pay() {
  if (busy.value) return
  left = false // 나가려다 다음 화면을 받지 못해 남았을 수 있다
  busy.value = true
  error.value = null
  notice.value = ''
  try {
    const order = await createPaymentOrder(props.recruit.myApplication.applicationId)
    if (left) return
    const finished = await openPaymentWindow(order, props.recruit.recruitId)
    if (!finished) notice.value = '결제를 취소했어요. 결제된 금액은 없어요.'
  } catch (e) {
    error.value = e
    if (e?.status === 401 && !auth.isLoggedIn && !auth.signedOutHere) props.reportSignedOut(e)
    // 이미 결제했거나, 그사이 신청이나 투어가 취소됐으면 지금 상태를 다시 보여 준다
    if (e?.status === 409 || e?.status === 404) emit('change')
  } finally {
    busy.value = false
  }
}

// 휴대폰은 토스 화면으로 옮겨 간다. 뒤로 가기로 돌아오면 브라우저가 멈춰 둔 화면을 그대로 되살리므로 버튼을 다시 풀어 준다.
function onPageShow(event) {
  if (!event.persisted) return
  busy.value = false
  emit('change')
}

/** 결제창을 띄운 채 뒤로 가면 다른 화면 위에 남는다. 열리는 중이던 창도 열지 않게 한다 */
function leave() {
  left = true
  closePaymentWindow()
}

onBeforeRouteLeave(leave) // 다음 화면을 받는 동안에도 열리지 않게 한다
onMounted(() => window.addEventListener('pageshow', onPageShow))
onBeforeUnmount(() => {
  window.removeEventListener('pageshow', onPageShow)
  leave()
})
</script>

<template>
  <div v-if="status" class="fee">
    <template v-if="status === 'UNPAID'">
      <BaseButton block :loading="busy" @click="pay">참가비 {{ amount }} 결제하기</BaseButton>
      <p class="fee__hint">
        투어가 시작하기 전에 취소하면 모두 환불돼요. 지금은 테스트 결제라 실제로 돈이 나가지 않아요.
      </p>
    </template>
    <p v-else class="fee__text">{{ text }}</p>

    <p v-if="notice" class="fee__text" role="status">{{ notice }}</p>
    <ErrorNotice v-if="error" :error="error" />

    <BaseButton v-if="status === 'CONFIRMING'" variant="secondary" size="sm" @click="emit('change')">
      결제 상태 다시 확인
    </BaseButton>
    <RouterLink v-if="!['UNPAID', 'MISSED'].includes(status)" to="/me/payments" class="fee__link">결제 내역 보기</RouterLink>
  </div>
</template>

<style scoped>
.fee {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.fee__text {
  font-weight: 500;
}

.fee__hint {
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.fee__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  font-weight: 500;
}
</style>
