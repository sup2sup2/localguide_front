<script setup>
// 보는 사람(글쓴이가 아닌 회원·비회원)의 참여 신청, 신청 취소, 가이드에게 1:1 문의.
// 신청 상태는 부모가 가진 상세(recruit.myApplication)를 따르고, 바뀌면 change로 알려 다시 읽게 한다.
import { computed, nextTick, ref, useId } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { openDirectRoom } from '@/api/chat'
import { applyGuideRecruit, cancelMyApplication } from '@/api/guideRecruits'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import { textLength } from '@/components/courses/courseModel'
import FeePayment from '@/components/payments/FeePayment.vue'
import { feeStatus } from '@/components/payments/paymentModel'
import { MESSAGE_MAX, hasStarted, isActive, isFull } from './guideModel'

const props = defineProps({
  /** GuideRecruit */
  recruit: { type: Object, required: true },
})

const emit = defineEmits(['change'])

const auth = useAuthStore()
const chat = useChatStore()
const route = useRoute()
const router = useRouter()
const uid = useId()
const loginTo = computed(() => ({ path: '/login', query: { redirect: route.fullPath } }))

const heading = ref(null)
const messageField = ref(null)
const message = ref('')
const messageError = ref('')
/** 진행 중인 요청: apply | cancel | inquire. 없으면 빈 문자열 */
const busy = ref('')
const error = ref(null)
const notice = ref('')
const confirmOpen = ref(false)

/** 진행 중인 내 신청 상태. 신청하지 않았거나 스스로 취소했으면 빈 문자열이다(다시 신청할 수 있다). */
const applied = computed(() => {
  const status = props.recruit.myApplication?.status
  return status && status !== 'CANCELED' ? status : ''
})
const active = computed(() => isActive(props.recruit))
const cancelable = computed(() => active.value && ['PENDING', 'APPROVED'].includes(applied.value))

/** 지금 신청할 수 없는 이유. 할 수 있으면 빈 문자열. */
const closedReason = computed(() => {
  if (props.recruit.status === 'CANCELED') return '가이드가 취소한 투어예요.'
  if (hasStarted(props.recruit)) return '투어 일시가 지났어요.'
  if (props.recruit.status === 'CLOSED') return '모집이 마감된 투어예요.'
  return isFull(props.recruit) ? '정원이 가득 찼어요. 자리가 나면 신청할 수 있어요.' : ''
})

const stateText = computed(() => {
  if (applied.value === 'REJECTED') return '가이드가 신청을 거절했어요. 이 투어에는 다시 신청할 수 없어요.'
  if (!active.value) return closedReason.value
  if (applied.value === 'PENDING') return '신청했어요. 가이드의 승인을 기다리고 있어요.'
  if (feeStatus(props.recruit, props.recruit.myApplication) === 'UNPAID') {
    return '참여가 확정됐어요. 투어가 시작하기 전까지 참가비를 결제해 주세요.'
  }
  return '참여가 확정됐어요. 참여자 채팅방에서 이야기를 나눠 보세요.'
})

const cancelMessage = computed(() => {
  if (applied.value !== 'APPROVED') return '취소한 뒤에도 자리가 있으면 다시 신청할 수 있어요.'
  const refund = props.recruit.feeAmount > 0 ? ' 이미 낸 참가비는 모두 환불돼요.' : ''
  return `참여자 채팅방에서도 나가요.${refund}`
})

/** 한 번에 하나만 보낸다. 상태가 이미 바뀌었다는 오류(409, 404)면 상세를 다시 읽는다. */
async function run(name, task) {
  if (busy.value) return
  busy.value = name
  error.value = null
  notice.value = ''
  try {
    await task()
  } catch (e) {
    error.value = e
    if (e?.status === 409 || e?.status === 404) emit('change')
  } finally {
    busy.value = ''
  }
}

async function done(text) {
  notice.value = text
  emit('change')
  await nextTick()
  heading.value?.focus()
}

function apply() {
  const text = message.value.trim()
  messageError.value = textLength(text) > MESSAGE_MAX ? `${MESSAGE_MAX}자까지 쓸 수 있어요.` : ''
  if (messageError.value) {
    messageField.value?.focus()
    return
  }
  run('apply', async () => {
    await applyGuideRecruit(props.recruit.recruitId, text ? { message: text } : {})
    message.value = ''
    await done('참여를 신청했어요.')
  })
}

async function cancel() {
  await run('cancel', async () => {
    await cancelMyApplication(props.recruit.recruitId)
    confirmOpen.value = false
    await done('신청을 취소했어요.')
  })
  confirmOpen.value = false
}

function inquire() {
  run('inquire', async () => {
    const room = await openDirectRoom({ targetUserId: props.recruit.guideId, recruitId: props.recruit.recruitId })
    chat.upsertRoom(room) // 새로 만든 방도 대화 화면에서 상대 이름이 바로 보이게 한다
    await router.push(`/chat/${encodeURIComponent(room.roomId)}`)
  })
}
</script>

<template>
  <section class="apply" :aria-labelledby="`apply-title-${uid}`">
    <h2 :id="`apply-title-${uid}`" ref="heading" class="apply__title" tabindex="-1">참여 신청</h2>
    <p class="sr-only" role="status">{{ notice }}</p>

    <p v-if="applied" class="apply__state">{{ stateText }}</p>
    <p v-else-if="closedReason" class="apply__state">{{ closedReason }}</p>
    <BaseButton v-else-if="!auth.isLoggedIn" :to="loginTo" block>로그인하고 신청하기</BaseButton>
    <form v-else class="apply__form" novalidate @submit.prevent="apply">
      <label :for="`apply-message-${uid}`" class="apply__label">가이드에게 한마디 <span class="muted">(선택)</span></label>
      <textarea
        :id="`apply-message-${uid}`"
        ref="messageField"
        v-model="message"
        class="input apply__message"
        rows="3"
        placeholder="함께 오는 사람이나 궁금한 점을 적어 주세요."
        :aria-invalid="messageError ? 'true' : undefined"
        :aria-describedby="messageError ? `apply-error-${uid}` : undefined"
      ></textarea>
      <p v-if="messageError" :id="`apply-error-${uid}`" class="apply__error" role="alert">{{ messageError }}</p>
      <BaseButton type="submit" block :loading="busy === 'apply'">참여 신청하기</BaseButton>
      <p v-if="recruit.feeAmount > 0" class="apply__hint">참가비는 가이드가 승인한 뒤에 결제해요.</p>
    </form>

    <ErrorNotice v-if="error" :error="error" />
    <FeePayment v-if="recruit.myApplication" :recruit="recruit" @change="emit('change')" />

    <div class="apply__actions">
      <BaseButton v-if="applied === 'APPROVED'" to="/chat" variant="secondary" block>참여자 채팅방 가기</BaseButton>
      <BaseButton v-if="auth.isLoggedIn" variant="secondary" block :loading="busy === 'inquire'" @click="inquire">
        가이드에게 문의하기
      </BaseButton>
      <BaseButton v-else :to="loginTo" variant="secondary" block>로그인하고 문의하기</BaseButton>
      <BaseButton v-if="cancelable" variant="ghost" block @click="confirmOpen = true">신청 취소</BaseButton>
    </div>

    <ConfirmDialog
      v-model:open="confirmOpen"
      title="참여 신청을 취소할까요?"
      :message="cancelMessage"
      confirm-label="신청 취소하기"
      cancel-label="그대로 두기"
      danger
      :loading="busy === 'cancel'"
      @confirm="cancel"
    />
  </section>
</template>

<style scoped>
.apply {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.apply__title {
  font-size: 22px;
}

.apply__state {
  padding: 14px 16px;
  border-radius: var(--r-md);
  background: var(--c-sage);
}

.apply__form,
.apply__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.apply__label {
  font-weight: 700;
}

.apply__label .muted {
  font-weight: 400;
}

.apply__message {
  width: 100%;
  padding: 12px 14px;
  resize: vertical;
}

.apply__error {
  font-size: var(--fs-sub);
  font-weight: 500;
  color: var(--c-error);
}

.apply__hint {
  font-size: var(--fs-small);
  color: var(--c-muted);
}
</style>
