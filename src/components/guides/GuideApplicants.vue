<script setup>
// 글쓴이가 보는 신청자 목록. 대기 중인 신청을 승인·거절한다.
import { computed, nextTick, onMounted, ref } from 'vue'
import { approveApplication, getGuideApplications, rejectApplication } from '@/api/guideRecruits'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/utils/format'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import { useLoader } from '@/components/mypage/useLoader'
import FeeTag from '@/components/payments/FeeTag.vue'
import { feeStatus } from '@/components/payments/paymentModel'
import { APPLICATION_STATUS, isActive, isFull } from './guideModel'

const props = defineProps({
  /** GuideRecruit */
  recruit: { type: Object, required: true },
  /** 보내다가 로그인이 풀린 이유를 알린다. 로그인이 풀리면 이 구역이 사라지고, 사라진 뒤의 emit은 버려지므로 함수로 받는다 */
  reportSignedOut: { type: Function, required: true },
})

/** 승인 인원이 바뀌었을 수 있어 상세를 다시 읽어야 할 때 */
const emit = defineEmits(['change'])

const auth = useAuthStore()
const loader = useLoader(() => getGuideApplications(props.recruit.recruitId))
const list = computed(() => (Array.isArray(loader.data.value) ? loader.data.value : []))
const active = computed(() => isActive(props.recruit))
/** 처리할 수 있는 대기 신청 수. 취소했거나 지난 투어면 더 처리할 것이 없다. */
const waiting = computed(() => (active.value ? list.value.filter((a) => a.status === 'PENDING').length : 0))
const full = computed(() => isFull(props.recruit))

const heading = ref(null)
const busyId = ref('')
const error = ref(null)
const notice = ref('')
const rejecting = ref(null)
const confirmOpen = ref(false)

async function decide(application, approve) {
  if (busyId.value) return
  busyId.value = application.applicationId
  error.value = null
  notice.value = ''
  const { recruitId } = props.recruit
  try {
    const request = approve ? approveApplication : rejectApplication
    const changed = await request(application.applicationId)
    loader.data.value = list.value.map((a) => (a.applicationId === changed.applicationId ? changed : a))
    notice.value = `${application.nickname}님의 신청을 ${approve ? '승인' : '거절'}했어요.`
    confirmOpen.value = false
    emit('change')
    await nextTick()
    heading.value?.focus()
  } catch (e) {
    error.value = e
    if (e?.status === 401 && !auth.isLoggedIn && !auth.signedOutHere) props.reportSignedOut(e, recruitId)
    confirmOpen.value = false
    // 그사이 취소됐거나 정원이 찼으면 지금 상태를 다시 보여 준다
    if (e?.status === 409 || e?.status === 404) {
      loader.load()
      emit('change')
    }
  } finally {
    busyId.value = ''
  }
}

function askReject(application) {
  rejecting.value = application
  confirmOpen.value = true
}

onMounted(loader.load)
</script>

<template>
  <section class="applicants" aria-labelledby="applicants-title" :aria-busy="loader.loading.value ? 'true' : undefined">
    <h2 id="applicants-title" ref="heading" class="applicants__title" tabindex="-1">
      신청자<template v-if="waiting"> <span class="applicants__waiting">승인 대기 {{ waiting }}명</span></template>
    </h2>
    <p class="sr-only" role="status">{{ notice }}</p>
    <p v-if="full && waiting" class="applicants__hint">정원이 가득 차서 더 승인할 수 없어요.</p>
    <ErrorNotice v-if="error" class="applicants__error" :error="error" />

    <ErrorNotice
      v-if="loader.error.value"
      class="applicants__error"
      :error="loader.error.value"
      retry
      :retrying="loader.loading.value"
      @retry="loader.load"
    />
    <LoadingBlock v-else-if="!loader.data.value" :lines="3" label="신청자를 불러오는 중" />
    <p v-else-if="!list.length" class="applicants__empty">아직 신청한 사람이 없어요.</p>
    <ul v-else class="applicants__list">
      <li v-for="a in list" :key="a.applicationId" class="applicant">
        <div class="applicant__text">
          <p class="applicant__head">
            <strong>{{ a.nickname }}</strong>
            <span :class="['applicant__status', `is-${a.status.toLowerCase()}`]">{{ APPLICATION_STATUS[a.status] }}</span>
            <FeeTag v-if="feeStatus(recruit, a)" :status="feeStatus(recruit, a)" />
          </p>
          <p v-if="a.message" class="applicant__message">{{ a.message }}</p>
          <p class="applicant__date">{{ formatDateTime(a.createdAt) }} 신청</p>
        </div>
        <div v-if="active && a.status === 'PENDING'" class="applicant__actions">
          <BaseButton
            size="sm"
            :disabled="full || !!busyId"
            :loading="busyId === a.applicationId && !confirmOpen"
            :aria-label="`${a.nickname}님 승인`"
            @click="decide(a, true)"
          >
            승인
          </BaseButton>
          <BaseButton
            size="sm"
            variant="secondary"
            :disabled="!!busyId"
            :aria-label="`${a.nickname}님 거절`"
            @click="askReject(a)"
          >
            거절
          </BaseButton>
        </div>
      </li>
    </ul>

    <ConfirmDialog
      v-model:open="confirmOpen"
      :title="`${rejecting?.nickname || ''}님의 신청을 거절할까요?`"
      message="거절하면 되돌릴 수 없고, 이 회원은 이 투어에 다시 신청할 수 없어요."
      confirm-label="거절하기"
      danger
      :loading="!!busyId"
      @confirm="decide(rejecting, false)"
    />
  </section>
</template>

<style scoped>
.applicants__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  font-size: 22px;
}

.applicants__waiting {
  padding: 2px 10px;
  border-radius: var(--r-pill);
  background: var(--c-mustard);
  font-family: var(--font-body);
  font-size: var(--fs-small);
}

.applicants__hint,
.applicants__empty {
  margin-top: 10px;
  color: var(--c-muted);
}

.applicants__error {
  margin-top: 14px;
}

.applicants__list {
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.applicant {
  padding: 16px 0;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 20px;
  border-bottom: 1px solid var(--c-line);
}

.applicant__text {
  flex: 1 1 220px;
  min-width: 0;
}

.applicant__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.applicant__status {
  padding: 1px 8px;
  border-radius: 6px;
  background: var(--c-chip);
  font-size: var(--fs-small);
  font-weight: 700;
}

.applicant__status.is-pending {
  background: var(--c-tint-4);
}

.applicant__status.is-approved {
  background: var(--c-sage);
  color: var(--c-pine);
}

.applicant__message {
  margin-top: 6px;
  white-space: pre-line;
}

.applicant__date {
  margin-top: 4px;
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.applicant__actions {
  display: flex;
  gap: 8px;
}
</style>
