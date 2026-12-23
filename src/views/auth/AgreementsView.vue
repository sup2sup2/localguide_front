<script setup>
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { submitAgreements } from '@/api/auth'
import { messageOf } from '@/api/errors'
import { useAuthStore } from '@/stores/auth'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import CheckboxField from '@/components/auth/CheckboxField.vue'

const router = useRouter()
const auth = useAuthStore()

const terms = ref(false)
const privacy = ref(false)

const allChecked = computed(() => terms.value && privacy.value)
// "모두 동의"는 하나만 골랐을 때 중간 상태로 보인다
const someChecked = computed(() => terms.value !== privacy.value)

function setAll(on) {
  terms.value = on
  privacy.value = on
}

/** 'join' | 'cancel' | null. 요청 중에는 두 버튼을 모두 막는다 */
const pending = ref(null)
const errorText = ref('')
const sessionExpired = ref(false)
const errorBox = ref(null)

const canJoin = computed(() => allChecked.value && !pending.value && !sessionExpired.value)
const locked = computed(() => !!pending.value || sessionExpired.value)

async function showError(e) {
  if (e?.code === 'SIGNUP_SESSION_EXPIRED') {
    sessionExpired.value = true
    errorText.value = '가입 시간이 지났어요. 소셜 로그인부터 다시 진행해 주세요.'
  } else {
    errorText.value = messageOf(e)
  }
  await nextTick()
  errorBox.value?.$el?.focus?.()
}

// 로그인하러 떠날 때 보관한 주소를 이어 준다. 그냥 가면 다시 로그인할 때 지워진다
function goLogin() {
  const saved = auth.consumeLoginRedirect()
  router.push(saved && saved !== '/' ? { path: '/login', query: { redirect: saved } } : '/login')
}

async function join() {
  if (!canJoin.value) return
  pending.value = 'join'
  errorText.value = ''
  let data
  try {
    data = await submitAgreements({ termsAgreed: true, privacyAgreed: true })
  } catch (e) {
    pending.value = null
    await showError(e)
    return
  }
  try {
    await auth.setSession(data)
  } catch {
    // 가입과 토큰 발급은 끝났다. 내 정보는 마이페이지 등에서 다시 읽는다.
  }
  router.replace(auth.consumeLoginRedirect() || '/')
}

async function cancel() {
  if (pending.value) return
  pending.value = 'cancel'
  errorText.value = ''
  try {
    await submitAgreements({ termsAgreed: false, privacyAgreed: false })
  } catch (e) {
    // 가입 세션이 이미 없으면 취소할 것도 없으므로 그대로 나간다
    if (e?.code !== 'SIGNUP_SESSION_EXPIRED') {
      pending.value = null
      await showError(e)
      return
    }
  }
  auth.consumeLoginRedirect()
  router.replace('/')
}
</script>

<template>
  <div class="agree">
    <div class="container agree__inner">
      <section class="agree__card">
        <PageHeader
          title="가입하기 전에 확인해 주세요"
          description="두 가지에 동의하면 가입이 끝나요. 동의하지 않으면 가입할 수 없고, 받은 로그인 정보도 저장하지 않아요."
        />

        <section class="agree__privacy" aria-labelledby="privacy-title">
          <h2 id="privacy-title" class="agree__subtitle">개인정보를 이렇게 써요</h2>
          <dl class="agree__table">
            <div class="agree__row">
              <dt>모으는 정보</dt>
              <dd>소셜 로그인 제공자(카카오 또는 Google), 제공자의 회원 ID, 닉네임</dd>
            </div>
            <div class="agree__row">
              <dt>쓰는 곳</dt>
              <dd>회원 확인과 서비스 제공</dd>
            </div>
            <div class="agree__row">
              <dt>보관 기간</dt>
              <dd>탈퇴할 때까지</dd>
            </div>
          </dl>
          <p class="agree__note">
            동의하지 않을 수 있어요. 다만 동의하지 않으면 가입할 수 없어요.
            자세한 내용은 개인정보처리방침에서 확인할 수 있어요.
          </p>
        </section>

        <form class="agree__form" novalidate @submit.prevent="join">
          <fieldset class="agree__checks">
            <legend class="sr-only">약관 동의</legend>
            <CheckboxField
              class="agree__all"
              strong
              :model-value="allChecked"
              :indeterminate="someChecked"
              :disabled="locked"
              @update:model-value="setAll"
            >
              모두 동의해요
            </CheckboxField>
            <CheckboxField v-model="terms" :disabled="locked">이용약관에 동의해요 (필수)</CheckboxField>
            <CheckboxField v-model="privacy" :disabled="locked">개인정보 수집과 이용에 동의해요 (필수)</CheckboxField>
          </fieldset>

          <ErrorNotice
            v-if="errorText"
            id="agree-error"
            ref="errorBox"
            class="agree__error"
            tabindex="-1"
            :message="errorText"
            :retry="sessionExpired"
            retry-label="로그인 화면으로 가기"
            @retry="goLogin"
          />

          <div class="agree__actions">
            <BaseButton
              type="submit"
              size="lg"
              block
              :disabled="!canJoin"
              :loading="pending === 'join'"
              :aria-describedby="errorText ? 'agree-error' : undefined"
            >
              가입하기
            </BaseButton>
            <BaseButton
              variant="ghost"
              block
              :disabled="!!pending && pending !== 'cancel'"
              :loading="pending === 'cancel'"
              @click="cancel"
            >
              가입 취소
            </BaseButton>
          </div>
        </form>
      </section>
    </div>
  </div>
</template>

<style scoped>
.agree {
  background: var(--c-sage);
}

.agree__inner {
  padding-block: 56px 80px;
  display: flex;
  justify-content: center;
}

.agree__card {
  width: 100%;
  max-width: 560px;
  padding: 36px 32px;
  border-radius: var(--r-xl);
  background: var(--c-white);
}

.agree__privacy {
  margin-top: 28px;
  padding: 20px;
  border-radius: var(--r-lg);
  background: var(--c-sage);
}

.agree__subtitle {
  font-size: 20px;
}

.agree__table {
  margin: 14px 0 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.agree__row {
  display: grid;
  grid-template-columns: 96px 1fr;
  gap: 12px;
}

.agree__row dt {
  font-weight: 700;
}

.agree__row dd {
  margin: 0;
}

.agree__note {
  margin-top: 14px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.agree__form {
  margin-top: 24px;
}

.agree__checks {
  margin: 0;
  padding: 0;
  border: 0;
  display: flex;
  flex-direction: column;
}

.agree__all {
  padding-bottom: 8px;
  margin-bottom: 4px;
  border-bottom: 1px solid var(--c-line);
}

.agree__error {
  margin-top: 16px;
}

.agree__actions {
  margin-top: 24px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

@media (max-width: 640px) {
  .agree__inner {
    padding-block: 28px 48px;
  }
  .agree__card {
    padding: 28px 20px;
  }
  .agree__row {
    grid-template-columns: 1fr;
    gap: 2px;
  }
}
</style>
