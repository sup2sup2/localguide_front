<script setup>
// 결제창이 끝나고 토스가 돌려보내는 화면(/guides/:recruitId/payment/success, fail). 회원 전용.
// - success는 카드 인증만 끝난 상태다. 여기서 승인을 요청해야 결제된다.
// - 같은 승인 요청은 여러 번 보내도 한 번만 결제되므로, 새로고침해도 되고 결과를 모를 때 다시 보내도 된다.
// - 로그인이 풀리면 결제 내용을 감춘다. 이미 보낸 승인 요청은 결제됐을 수 있어 취소하지 않는다.
// - 주소에 붙어 온 문구(message)는 누구나 바꿀 수 있으므로 보여 주지 않고 코드만 쓴다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { confirmPayment } from '@/api/payments'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/utils/format'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import { useSignedOut } from '@/components/auth/useSignedOut'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import { failedPhase, formatWon, parsePaymentResult, receiptHref } from '@/components/payments/paymentModel'
import { isWindowCanceled } from '@/components/payments/tossWindow'

const props = defineProps({
  recruitId: { type: String, required: true },
  /** success | fail */
  result: { type: String, required: true },
})

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const query = route.query
/** 승인을 요청할 값. 주소가 올바르지 않으면 null */
const body = props.result === 'success' ? parsePaymentResult(query) : null
const guideTo = computed(() => `/guides/${encodeURIComponent(props.recruitId)}`)

/** confirming | paid | refunded | unknown(결과를 아직 모름) | rejected(결제되지 않음) | canceled | missing(이 회원이 볼 수 없음) | invalid */
const phase = ref('confirming')
const payment = ref(null)
const error = ref(null)
const sending = ref(false)
const heading = ref(null)
/** 확인을 기다리는 동안 다른 화면으로 가기 시작했다. 늦은 응답으로 끌고 가지 않는다 */
let leaving = false
onBeforeRouteLeave(() => {
  leaving = true
})

// 이 화면은 뒤로 가기로 나중에 다시 열릴 수 있다. 결제되지 않았다는 말은 이번 시도에 대해서만 한다
const VIEWS = {
  confirming: { title: '결제를 확인하고 있어요', text: '화면을 닫지 말고 잠시만 기다려 주세요.' },
  paid: { title: '참가비를 결제했어요', text: '투어 전에 참여자 채팅방에서 이야기를 나눠 보세요.' },
  refunded: {
    title: '결제한 참가비를 환불해요',
    text: '신청이나 투어가 취소돼 낸 참가비를 모두 돌려드려요.',
  },
  unknown: {
    title: '결제 결과를 아직 확인하지 못했어요',
    text: '이미 결제됐을 수 있으니 새로 결제하지 말고 다시 확인해 주세요.',
  },
  rejected: { title: '참가비를 결제하지 못했어요', text: '이번 시도로 결제된 금액은 없어요.' },
  canceled: {
    title: '결제를 취소했어요',
    text: '이번 시도로 결제된 금액은 없어요. 아직 결제하지 않았다면 투어 화면에서 다시 결제할 수 있어요.',
  },
  missing: {
    title: '결제 결과를 볼 수 없어요',
    text: '이 계정의 결제가 아니거나 결제할 수 없는 투어예요. 결제했다면 결제한 계정으로 로그인해 결제 내역에서 확인해 주세요.',
  },
  invalid: {
    title: '결제 정보를 읽지 못했어요',
    text: '결제창에서 돌아온 주소가 올바르지 않아요. 결제됐는지는 결제 내역에서 확인해 주세요.',
  },
}
/** 로그인이 풀려 결과를 감추는지. 승인을 요청하지 않는 화면에는 회원의 내용이 없다 */
const concealed = computed(() => !!body && !auth.isLoggedIn)
const view = computed(() => (concealed.value ? { title: '결제 결과', text: '' } : VIEWS[phase.value]))
const receipt = computed(() => receiptHref(payment.value?.receiptUrl))

async function show(next) {
  phase.value = next
  await nextTick()
  heading.value?.focus()
}

const memberId = () => (auth.user ? String(auth.user.userId) : null)
/** 로그인이 풀리거나 회원이 바뀐 횟수 */
let memberChanges = 0
let gone = false
onBeforeUnmount(() => {
  gone = true
})

async function confirm() {
  if (!body) return show('invalid')
  if (sending.value) return
  sending.value = true
  leaving = false
  const member = memberId()
  const changes = memberChanges
  try {
    const confirmed = await confirmPayment(body)
    if (memberId() !== member) return // 요청한 회원이 아니다. 아래에서 다시 확인한다
    payment.value = confirmed
    error.value = null
    const { status } = payment.value
    if (status === 'PAID' || status === 'SETTLED') await show('paid')
    else if (status === 'REFUNDING' || status === 'REFUNDED') await show('refunded')
    else await show('unknown')
  } catch (e) {
    const signedOut = e?.status === 401
    if (signedOut && memberId() && memberChanges !== changes) {
      // 다시 로그인한 뒤에 온 앞 요청의 401이다. 로그인 화면으로 보내지 않고 다시 확인하게 한다
      if (memberId() === member) await show('unknown')
      return
    }
    if (signedOut && !leaving) {
      router.replace({ path: '/login', query: { redirect: route.fullPath } })
      return
    }
    if (memberId() !== member) return
    error.value = e
    // 로그인이 끝났으면(401) 승인을 요청하지 못한 것이라, 옮기지 못하고 남았을 때 다시 확인할 수 있게 unknown이 된다
    await show(failedPhase(e))
  } finally {
    sending.value = false
    // 기다리는 사이 다른 회원으로 바뀌었으면 결과를 버렸으므로 그 회원으로 다시 확인한다. 로그인이 풀린 채면 load가 맡는다
    if (!gone && memberId() && memberId() !== member) confirm()
  }
}

const { signedOut } = useSignedOut({
  clear: () => {
    memberChanges += 1
    if (!body) return
    payment.value = null
    error.value = null
    phase.value = 'confirming'
  },
  // 앞 요청이 아직 진행 중이면 confirm이 건너뛰고, 그 응답을 그대로 쓰거나 버리고 다시 확인한다
  load: () => body && confirm(),
})

onMounted(() => {
  if (props.result === 'success') {
    confirm()
    return
  }
  const code = typeof query.code === 'string' ? query.code : ''
  if (!isWindowCanceled(code)) error.value = code === 'REJECT_CARD_COMPANY' ? code : 'PAYMENT_WINDOW_FAILED'
  show(isWindowCanceled(code) ? 'canceled' : 'rejected')
})
</script>

<template>
  <div class="container page result" :aria-busy="phase === 'confirming' && !concealed ? 'true' : undefined">
    <h1 ref="heading" class="result__title" tabindex="-1">{{ view.title }}</h1>
    <p v-if="view.text" class="result__text">{{ view.text }}</p>

    <template v-if="concealed">
      <SignedOutNotice
        v-if="signedOut"
        view-only
        message="로그아웃돼 결제 결과를 볼 수 없어요. 다른 탭에서 같은 계정으로 로그인했다면 다시 확인해 주세요."
        caution="이미 결제됐을 수 있으니 새로 결제하지 마세요. 결제한 계정으로 로그인하면 결과를 볼 수 있어요."
      />
    </template>
    <LoadingBlock v-else-if="phase === 'confirming'" :lines="3" label="결제를 확인하는 중" />
    <ErrorNotice
      v-else-if="phase === 'unknown'"
      :error="error || 'PAYMENT_IN_PROGRESS'"
      retry
      retry-label="다시 확인"
      :retrying="sending"
      @retry="confirm"
    />
    <ErrorNotice v-else-if="phase === 'rejected'" :error="error" />

    <dl v-if="payment && (phase === 'paid' || phase === 'refunded')" class="result__facts">
      <div>
        <dt>투어</dt>
        <dd>{{ payment.orderName }}</dd>
      </div>
      <div>
        <dt>금액</dt>
        <dd>{{ formatWon(payment.amount) }}</dd>
      </div>
      <div v-if="payment.method">
        <dt>결제 수단</dt>
        <dd>{{ payment.method }}</dd>
      </div>
      <div v-if="payment.approvedAt">
        <dt>결제 일시</dt>
        <dd>{{ formatDateTime(payment.approvedAt) }}</dd>
      </div>
    </dl>

    <div v-if="phase !== 'confirming'" class="result__actions">
      <BaseButton :to="guideTo" :variant="phase === 'unknown' ? 'secondary' : 'primary'">투어로 돌아가기</BaseButton>
      <BaseButton v-if="!['rejected', 'canceled'].includes(phase)" to="/me/payments" variant="secondary">
        결제 내역 보기
      </BaseButton>
      <a v-if="receipt && phase === 'paid'" :href="receipt" target="_blank" rel="noopener noreferrer" class="result__receipt">
        영수증 보기<span class="sr-only"> (새 탭)</span>
      </a>
    </div>
  </div>
</template>

<style scoped>
.result {
  max-width: 720px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 18px;
}

.result > .loading-block,
.result > .signed-out,
.result > .error-notice {
  width: 100%;
}

.result__title {
  font-size: clamp(26px, 4vw, 36px);
  line-height: 1.35;
}

.result__text {
  color: var(--c-muted);
}

.result__facts {
  width: 100%;
  margin: 0;
  padding: 20px 24px;
  border-radius: var(--r-lg);
  background: var(--c-sage);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.result__facts > div {
  display: grid;
  grid-template-columns: 88px 1fr;
  gap: 12px;
}

.result__facts dt {
  color: var(--c-muted);
}

.result__facts dd {
  margin: 0;
  min-width: 0;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.result__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
}

.result__receipt {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  font-weight: 500;
}
</style>
