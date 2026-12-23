<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getMyCourses, getWithdrawalPreview, withdraw } from '@/api/users'
import { isCommitUnknown, messageOf } from '@/api/errors'
import { useAuthStore } from '@/stores/auth'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import { useSignedOut } from '@/components/auth/useSignedOut'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import CheckboxField from '@/components/auth/CheckboxField.vue'
import { useLoader } from '@/components/mypage/useLoader'
import { markWithdrawn } from '@/components/mypage/withdrawalNotice'

const router = useRouter()
const auth = useAuthStore()

const preview = useLoader(getWithdrawalPreview)
const courses = useLoader(getMyCourses)

const courseCount = computed(() => (Array.isArray(courses.data.value) ? courses.data.value.length : null))

const confirmed = ref(false)
const dialogOpen = ref(false)
const deleting = ref(false)
const errorText = ref('')
const errorBox = ref(null)
/** 탈퇴 요청의 결과를 모르는지. 로그아웃돼도 남기고 다시 로그인하면 지운다 */
const unsure = ref(false)
/** 계정이 바뀌어 탈퇴 요청이 거절된 오류. unsure와 같이 다시 로그인하면 지운다 */
const refused = ref(null)

function openDialog() {
  if (!confirmed.value || deleting.value) return
  errorText.value = ''
  dialogOpen.value = true
}

async function onConfirm() {
  if (deleting.value) return
  deleting.value = true
  const online = navigator.onLine !== false // 인터넷이 끊긴 채 보낸 요청은 서버에 닿지 않는다
  try {
    await withdraw()
  } catch (e) {
    const unknown = online && isCommitUnknown(e)
    if (unknown) unsure.value = true
    refused.value = e?.code === 'ACCOUNT_CHANGED' ? e : null
    deleting.value = false
    dialogOpen.value = false
    if (!auth.isLoggedIn) {
      clear() // 로그인 안내가 대신 보인다
      return
    }
    errorText.value = unknown
      ? e.code === 'INTERNAL_ERROR'
        ? '서버에 문제가 생겨 탈퇴됐는지 알 수 없어요. 잠시 뒤 다시 눌러 주세요.'
        : '응답을 받지 못해 탈퇴됐는지 알 수 없어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'
      : messageOf(e)
    await nextTick()
    errorBox.value?.$el?.focus?.()
    return
  }
  // 서버가 refresh 쿠키를 만료했으므로 로그아웃 요청 없이 이 탭의 세션만 정리한다
  auth.clearAfterWithdrawal()
  markWithdrawn()
  dialogOpen.value = false
  router.replace('/')
}

function load() {
  unsure.value = false
  refused.value = null
  preview.load()
  courses.load()
}

/** 앞 회원의 내용과 확인 표시를 비운다. 탈퇴 요청 중에는 끝난 뒤의 처리에 맡긴다 */
function clear() {
  if (deleting.value) return
  preview.reset()
  courses.reset()
  confirmed.value = false
  dialogOpen.value = false
  errorText.value = ''
}

const { loggedIn, signedOut } = useSignedOut({ load, clear })
onMounted(load)
</script>

<template>
  <div class="withdraw">
    <div class="withdraw__band">
      <div class="container withdraw__band-inner">
        <PageHeader title="회원 탈퇴" description="탈퇴하면 계정과 아래 기록이 지워지고, 되돌릴 수 없어요." />
      </div>
    </div>

    <!-- 탈퇴를 마치면 세션을 비우고 홈으로 간다. 그동안(deleting)에는 로그인 안내를 보이지 않는다 -->
    <div v-if="signedOut && !deleting" class="container withdraw__body">
      <SignedOutNotice
        view-only
        :error="refused"
        message="로그아웃돼 탈퇴할 수 없어요. 다른 탭에서 같은 계정으로 로그인했다면 다시 확인해 주세요."
        :caution="
          unsure ? '앞에서 보낸 탈퇴가 처리됐을 수 있어요. 그 계정으로 다시 로그인했을 때 가입 화면이 나오면 탈퇴된 거예요.' : ''
        "
      />
    </div>
    <div v-else-if="loggedIn || deleting" class="container withdraw__body">
      <section class="withdraw__card" aria-labelledby="delete-title" :aria-busy="preview.loading.value ? 'true' : undefined">
        <h2 id="delete-title" class="withdraw__h2">함께 지워지는 것</h2>
        <ErrorNotice
          v-if="preview.error.value"
          :error="preview.error.value"
          retry
          :retrying="preview.loading.value"
          @retry="preview.load"
        />
        <LoadingBlock v-else-if="preview.loading.value" :lines="3" label="지워질 항목을 불러오는 중" />
        <ul class="withdraw__list">
          <li v-if="preview.data.value">
            <span>내가 쓴 글</span>
            <strong>{{ preview.data.value.localPosts }}개</strong>
          </li>
          <li v-if="preview.data.value">
            <span>로그인된 기기</span>
            <strong>{{ preview.data.value.refreshTokens }}곳</strong>
          </li>
          <li>
            <span>내 마실 코스</span>
            <strong v-if="courseCount !== null">{{ courseCount }}개</strong>
            <span v-else-if="courses.loading.value" class="withdraw__muted">세는 중</span>
            <span v-else class="withdraw__muted">개수를 확인하지 못했어요</span>
          </li>
          <li>
            <span>현지인 인증</span>
          </li>
          <li>
            <span>참여 중인 채팅방</span>
          </li>
        </ul>
        <p class="withdraw__note">
          내가 보낸 채팅 메시지는 지워지지 않고, 보낸 사람이 "탈퇴한 회원"으로 바뀌어 남아요.
        </p>
        <p class="withdraw__note">
          시작하지 않은 투어의 참가비는 환불돼요. 내가 낸 참가비도, 내가 연 투어에서 받은 참가비도 모두 돌려드려요.
        </p>
      </section>

      <form class="withdraw__form" novalidate @submit.prevent="openDialog">
        <CheckboxField v-model="confirmed" strong :disabled="deleting">위 내용을 확인했어요</CheckboxField>

        <ErrorNotice
          v-if="errorText"
          id="withdraw-error"
          ref="errorBox"
          class="withdraw__error"
          tabindex="-1"
          :message="errorText"
        />

        <div class="withdraw__actions">
          <BaseButton
            type="submit"
            variant="danger"
            :disabled="!confirmed"
            :loading="deleting"
            :aria-describedby="errorText ? 'withdraw-error' : undefined"
          >
            탈퇴하기
          </BaseButton>
          <BaseButton variant="ghost" to="/me">마이페이지로 돌아가기</BaseButton>
        </div>
      </form>
    </div>

    <ConfirmDialog
      v-model:open="dialogOpen"
      title="정말 탈퇴할까요?"
      message="계정과 위 기록이 모두 지워지고 되돌릴 수 없어요."
      confirm-label="탈퇴하기"
      cancel-label="그만두기"
      danger
      :loading="deleting"
      @confirm="onConfirm"
    />
  </div>
</template>

<style scoped>
.withdraw__band {
  background: var(--c-sage);
}

.withdraw__band-inner {
  padding-block: 48px 44px;
}

.withdraw__body {
  padding-block: 40px 72px;
}

.withdraw__body > * {
  max-width: 640px;
}

.withdraw__card {
  padding: 24px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-xl);
}

.withdraw__h2 {
  font-size: 21px;
  margin-bottom: 12px;
}

.withdraw__list {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.withdraw__list li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
  padding: 12px 0;
  border-bottom: 1px solid var(--c-line);
}

.withdraw__muted {
  color: var(--c-muted);
  font-size: var(--fs-sub);
}

.withdraw__note {
  margin-top: 16px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.withdraw__form {
  margin-top: 28px;
}

.withdraw__error {
  margin-top: 12px;
}

.withdraw__actions {
  margin-top: 20px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 640px) {
  .withdraw__band-inner {
    padding-block: 28px 28px;
  }
  .withdraw__body {
    padding-block: 28px 48px;
  }
  .withdraw__card {
    padding: 20px;
  }
}
</style>
