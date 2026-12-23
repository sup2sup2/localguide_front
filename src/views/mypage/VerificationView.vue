<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { getSido, getSigungu } from '@/api/regions'
import { getMyVerification, verifyLocal } from '@/api/verification'
import { messageOf } from '@/api/errors'
import { formatDate } from '@/utils/format'
import SignedOutNotice from '@/components/auth/SignedOutNotice.vue'
import { useSignedOut } from '@/components/auth/useSignedOut'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import VerificationStatus from '@/components/mypage/VerificationStatus.vue'
import { LOCATION_MESSAGES, LocationError, getCurrentPosition, isInKorea } from '@/components/mypage/geolocation'
import { regionNameOf, verificationState } from '@/components/mypage/verification'
import { useLoader } from '@/components/mypage/useLoader'

const uid = useId()
const sidoId = `verify-sido-${uid}`
const sigunguId = `verify-sigungu-${uid}`
const errorId = `verify-error-${uid}`
const helpId = `verify-help-${uid}`

const current = useLoader(getMyVerification)
const sidoList = useLoader(getSido)

const sidoCode = ref('')
const sigunguCode = ref('')
const sigunguList = ref([])
const sigunguLoading = ref(false)
const sigunguError = ref(null)
let sigunguSeq = 0

/** idle | locating | verifying */
const phase = ref('idle')
const errorText = ref('')
const errorField = ref(null) // 'sido' | 'sigungu' | null
const result = ref(null)

const errorBox = ref(null)
const sidoSelect = ref(null)
const sigunguSelect = ref(null)
const resultTitle = ref(null)

/** 회원이 바뀌거나 화면을 떠나면 늘린다. 그전에 시작한 읽기와 인증의 늦은 결과를 버리는 기준이다 */
let epoch = 0

const busy = computed(() => phase.value !== 'idle')
const currentState = computed(() => verificationState(current.data.value))
const currentRegion = computed(() => regionNameOf(current.data.value))

const progressText = computed(() => {
  if (phase.value === 'locating') return '현재 위치를 확인하고 있어요.'
  if (phase.value === 'verifying') return '고른 동네와 현재 위치를 맞춰 보고 있어요. 최대 8초쯤 걸릴 수 있어요.'
  return ''
})

// 다시 시도하는 동안에는 오류 상자를 남겨 두고(진행 중 표시), 성공하면 지운다.
async function loadSigungu(code, { keep = '' } = {}) {
  const seq = ++sigunguSeq
  sigunguList.value = []
  if (!code) {
    sigunguError.value = null
    sigunguLoading.value = false
    return
  }
  sigunguLoading.value = true
  try {
    const list = await getSigungu(code)
    if (seq !== sigunguSeq) return
    sigunguList.value = Array.isArray(list) ? list : []
    sigunguError.value = null
    if (keep && sigunguList.value.some((s) => s.sigunguCode === keep)) sigunguCode.value = keep
  } catch (e) {
    if (seq === sigunguSeq) sigunguError.value = e
  } finally {
    if (seq === sigunguSeq) sigunguLoading.value = false
  }
}

function onSidoChange() {
  // 시/도를 바꾸면 시/군/구를 다시 고르게 한다
  sigunguCode.value = ''
  sigunguError.value = null // 다른 시/도의 오류는 남기지 않는다
  clearError()
  loadSigungu(sidoCode.value)
}

function onSigunguChange() {
  if (errorField.value === 'sigungu') clearError()
}

function clearError() {
  errorText.value = ''
  errorField.value = null
}

async function showError(text, field = null) {
  errorText.value = text
  errorField.value = field
  await nextTick()
  if (field === 'sido') sidoSelect.value?.focus()
  else if (field === 'sigungu') sigunguSelect.value?.focus()
  else errorBox.value?.$el?.focus?.()
}

async function verify() {
  if (busy.value) return
  clearError()
  if (!sidoCode.value) {
    await showError('시/도를 먼저 골라 주세요.', 'sido')
    return
  }
  if (!sigunguCode.value) {
    await showError('시/군/구를 골라 주세요.', 'sigungu')
    return
  }

  const started = epoch
  const regionCode = sigunguCode.value
  phase.value = 'locating'
  let pos
  try {
    pos = await getCurrentPosition()
  } catch (e) {
    if (started !== epoch) return
    phase.value = 'idle'
    await showError(e instanceof LocationError ? LOCATION_MESSAGES[e.kind] : LOCATION_MESSAGES.unavailable)
    return
  }
  if (started !== epoch) return
  if (!isInKorea(pos.lat, pos.lng)) {
    phase.value = 'idle'
    await showError('현재 위치가 국내가 아니라서 인증할 수 없어요. 국내에서 다시 시도해 주세요.')
    return
  }

  phase.value = 'verifying'
  try {
    const res = await verifyLocal({ lat: pos.lat, lng: pos.lng, regionCode })
    if (started !== epoch) return
    result.value = res
    current.data.value = res
    phase.value = 'idle'
    await nextTick()
    resultTitle.value?.focus()
  } catch (e) {
    if (started !== epoch) return
    phase.value = 'idle'
    let text
    if (e?.code === 'REGION_MISMATCH') {
      text = '현재 위치가 고른 동네와 달라요. 고른 동네 안에 있을 때 다시 시도하거나, 지금 있는 동네를 골라 주세요.'
    } else if (e?.code === 'TMAP_UNAVAILABLE') {
      text = '위치를 동네로 바꿔 주는 지도 서비스가 지금 응답하지 않아요. 잠시 뒤 다시 시도해 주세요.'
    } else {
      text = messageOf(e)
    }
    await showError(text)
  }
}

function again() {
  result.value = null
  nextTick(() => sigunguSelect.value?.focus())
}

async function load() {
  const started = epoch
  await Promise.all([current.load(), sidoList.data.value ? null : sidoList.load()])
  // 이미 인증한 동네가 있으면 그 동네를 미리 골라 둔다(만료 뒤 같은 동네로 다시 인증할 때 편하게)
  const code = current.data.value?.regionCode
  if (started === epoch && code && !sidoCode.value && Array.isArray(sidoList.data.value)) {
    const sido = code.slice(0, 2)
    if (sidoList.data.value.some((s) => s.sidoCode === sido)) {
      sidoCode.value = sido
      loadSigungu(sido, { keep: code })
    }
  }
}

/** 앞 회원의 인증 정보와 고른 동네를 비운다. 시/도 목록은 누구에게나 같으므로 둔다 */
function clear() {
  epoch += 1
  current.reset()
  result.value = null
  phase.value = 'idle'
  clearError()
  sidoCode.value = ''
  sigunguCode.value = ''
  loadSigungu('')
}

const { loggedIn, signedOut } = useSignedOut({ load, clear })
onMounted(load)

onBeforeUnmount(() => {
  epoch += 1
})
</script>

<template>
  <div class="verify">
    <div class="verify__band">
      <div class="container verify__band-inner">
        <PageHeader
          title="현지인 인증"
          description="지금 있는 동네를 고르고 현재 위치로 확인하면 그 동네 현지인으로 인증돼요. 한 동네만, 90일 동안 유지돼요."
        />
      </div>
    </div>

    <div v-if="signedOut" class="container verify__body">
      <SignedOutNotice
        view-only
        message="로그아웃돼 현지인 인증을 할 수 없어요. 다른 탭에서 같은 계정으로 로그인했다면 다시 확인해 주세요."
      />
    </div>
    <div v-else-if="loggedIn" class="container verify__body">
      <section
        class="verify__current"
        aria-labelledby="current-title"
        :aria-busy="current.loading.value ? 'true' : undefined"
      >
        <h2 id="current-title" class="verify__h2">지금 인증 상태</h2>
        <ErrorNotice
          v-if="current.error.value"
          :error="current.error.value"
          retry
          :retrying="current.loading.value"
          @retry="current.load"
        />
        <LoadingBlock v-else-if="current.loading.value" :lines="2" label="인증 상태를 불러오는 중" />
        <template v-else>
          <VerificationStatus :verification="current.data.value" :show-action="false" />
          <p v-if="currentState === 'active' && !result" class="verify__replace">
            다른 동네로 인증하면 지금 인증({{ currentRegion }})은 새 동네로 바뀌어요.
          </p>
        </template>
      </section>

      <section v-if="result" class="verify__result" aria-labelledby="result-title">
        <h2 id="result-title" ref="resultTitle" class="verify__h2" tabindex="-1">인증했어요</h2>
        <p class="verify__result-main">{{ regionNameOf(result) }} 현지인</p>
        <p class="verify__result-sub">{{ formatDate(result.expiresAt) }}까지 유지돼요.</p>
        <div class="verify__result-actions">
          <BaseButton to="/me">마이페이지로 돌아가기</BaseButton>
          <BaseButton variant="ghost" @click="again">다른 동네로 인증하기</BaseButton>
        </div>
      </section>

      <section v-else class="verify__form-card" aria-labelledby="form-title">
        <h2 id="form-title" class="verify__h2">동네 고르기</h2>

        <ErrorNotice
          v-if="sidoList.error.value"
          class="verify__notice"
          :error="sidoList.error.value"
          retry
          :retrying="sidoList.loading.value"
          @retry="sidoList.load"
        />

        <form class="verify__form" novalidate @submit.prevent="verify">
          <div class="field">
            <label :for="sidoId" class="field__label">시/도</label>
            <select
              :id="sidoId"
              ref="sidoSelect"
              v-model="sidoCode"
              class="input field__select"
              :disabled="busy || sidoList.loading.value"
              :aria-invalid="errorField === 'sido' ? 'true' : undefined"
              :aria-describedby="errorField === 'sido' ? errorId : undefined"
              @change="onSidoChange"
            >
              <option value="">{{ sidoList.loading.value ? '불러오는 중' : '시/도 고르기' }}</option>
              <option v-for="s in sidoList.data.value || []" :key="s.sidoCode" :value="s.sidoCode">
                {{ s.sidoName }}
              </option>
            </select>
          </div>

          <div class="field">
            <label :for="sigunguId" class="field__label">시/군/구</label>
            <select
              :id="sigunguId"
              ref="sigunguSelect"
              v-model="sigunguCode"
              class="input field__select"
              :disabled="busy || !sidoCode || sigunguLoading"
              :aria-invalid="errorField === 'sigungu' ? 'true' : undefined"
              :aria-describedby="errorField === 'sigungu' ? errorId : undefined"
              @change="onSigunguChange"
            >
              <option value="">
                {{ !sidoCode ? '시/도를 먼저 골라 주세요' : sigunguLoading ? '불러오는 중' : '시/군/구 고르기' }}
              </option>
              <option v-for="g in sigunguList" :key="g.sigunguCode" :value="g.sigunguCode">
                {{ g.sigunguName }}
              </option>
            </select>
            <ErrorNotice
              v-if="sigunguError"
              class="verify__notice"
              :error="sigunguError"
              retry
              :retrying="sigunguLoading"
              @retry="loadSigungu(sidoCode)"
            />
          </div>

          <p :id="helpId" class="verify__help">
            버튼을 누르면 브라우저가 위치 권한을 물어봐요. 위치 좌표는 동네 확인에만 쓰고 저장하지 않아요.
          </p>

          <ErrorNotice
            v-if="errorText"
            :id="errorId"
            ref="errorBox"
            tabindex="-1"
            :message="errorText"
          />

          <p class="verify__progress" role="status">{{ progressText }}</p>

          <BaseButton
            type="submit"
            size="lg"
            class="verify__submit"
            :loading="busy"
            :aria-describedby="[helpId, errorText ? errorId : null].filter(Boolean).join(' ')"
          >
            현재 위치로 인증하기
          </BaseButton>
        </form>
      </section>

      <p class="verify__back"><RouterLink to="/me">마이페이지로 돌아가기</RouterLink></p>
    </div>
  </div>
</template>

<style scoped>
.verify__band {
  background: var(--c-sage);
}

.verify__band-inner {
  padding-block: 48px 44px;
}

.verify__body {
  padding-block: 40px 72px;
}

/* 제목 띠와 왼쪽 끝을 맞추고, 읽기 좋은 폭으로 줄인다 */
.verify__body > * {
  max-width: 720px;
}

.verify__h2 {
  font-size: 21px;
  margin-bottom: 12px;
}

.verify__current {
  padding: 22px 24px;
  border-radius: var(--r-xl);
  background: var(--c-sage);
}

.verify__replace {
  margin-top: 12px;
  font-size: var(--fs-sub);
  color: var(--c-ink);
}

.verify__form-card,
.verify__result {
  margin-top: 28px;
  padding: 24px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-xl);
}

.verify__result .verify__h2:focus {
  outline: none;
  box-shadow: none;
}

.verify__result-main {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: 24px;
  color: var(--c-pine);
}

.verify__result-sub {
  margin-top: 4px;
  color: var(--c-muted);
}

.verify__result-actions {
  margin-top: 20px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.verify__form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.verify__notice {
  margin-bottom: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field .verify__notice {
  margin: 6px 0 0;
}

.field__label {
  font-weight: 700;
}

.field__select {
  width: 100%;
  max-width: 360px;
  font-size: 16px;
}
.field__select[aria-invalid='true'] {
  border-color: var(--c-error);
}
.field__select:disabled {
  background: var(--c-chip);
  color: var(--c-muted);
}

.verify__help {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.verify__progress {
  font-size: var(--fs-sub);
  color: var(--c-pine);
  font-weight: 500;
}

.verify__submit {
  align-self: flex-start;
}

.verify__back {
  margin-top: 28px;
}
.verify__back a {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  font-weight: 500;
}

@media (max-width: 640px) {
  .verify__band-inner {
    padding-block: 28px 28px;
  }
  .verify__body {
    padding-block: 28px 48px;
  }
  .verify__current,
  .verify__form-card,
  .verify__result {
    padding: 20px;
  }
  .verify__submit {
    align-self: stretch;
  }
}
</style>
