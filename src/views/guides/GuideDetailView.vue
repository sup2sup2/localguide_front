<script setup>
// 투어 상세. 누구나 볼 수 있고, 숨김 글은 쓴 사람에게만 보인다(아니면 404).
// 글쓴이에게는 관리(수정·마감·취소, 신청자)를, 그 밖에는 참여 신청과 문의를 보여 준다.
import { computed, nextTick, ref, watch } from 'vue'
import { cancelGuideRecruit, closeGuideRecruit, getGuideRecruit } from '@/api/guideRecruits'
import { useAuthStore } from '@/stores/auth'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import GuideApplicants from '@/components/guides/GuideApplicants.vue'
import GuideApplyPanel from '@/components/guides/GuideApplyPanel.vue'
import GuideCourse from '@/components/guides/GuideCourse.vue'
import GuideStatusTag from '@/components/guides/GuideStatusTag.vue'
import { formatFee, formatMeeting, isActive } from '@/components/guides/guideModel'
import { useLoader } from '@/components/mypage/useLoader'
import { useBackToList } from '@/components/contents/backToList'
import PostGallery from '@/components/posts/PostGallery.vue'

const ACTIONS = {
  close: {
    request: closeGuideRecruit,
    title: '모집을 마감할까요?',
    message: '새 신청을 받지 않고, 다시 열 수 없어요. 이미 받은 신청은 투어 전까지 승인하거나 거절할 수 있어요.',
    label: '마감하기',
    done: '모집을 마감했어요.',
  },
  cancel: {
    request: cancelGuideRecruit,
    title: '투어를 취소할까요?',
    message: '채팅방에 취소를 알리고, 받은 참가비는 모두 환불해요. 되돌릴 수 없어요.',
    label: '투어 취소하기',
    done: '투어를 취소했어요.',
  },
}

const props = defineProps({
  recruitId: { type: String, required: true },
})

const auth = useAuthStore()
const goBack = useBackToList('/guides', ['/guides'])

/** 보는 사람. 로그인 확인 전에는 null이고, 확인이 끝나면 회원 ID나 빈 문자열이다. */
const viewer = computed(() => (auth.ready ? auth.user?.userId || '' : null))
const viewKey = computed(() => `${props.recruitId}/${viewer.value}`)

// 응답이 어느 글을 누가 본 것인지 함께 보관한다. 다른 회원의 신청 상태를 잠깐이라도 보이지 않게 한다.
const loader = useLoader(async () => {
  const key = viewKey.value
  const id = props.recruitId
  return { key, id, recruit: await getGuideRecruit(id) }
})
/** 보는 사람의 신청 상태를 모르는지. 로그인한 뒤 다시 읽는 중이거나, 다시 읽지 못했을 때다. */
const unsure = computed(() => loader.data.value?.key !== viewKey.value || !!loader.error.value)
// 로그인·로그아웃한 뒤 다시 읽는 동안에도 쓰던 신청 글이 사라지지 않게 내용은 계속 보이되, 앞 회원의 신청과 권한은 뺀다.
const recruit = computed(() => {
  const { key, id, recruit: loaded } = loader.data.value || {}
  if (id !== props.recruitId) return null
  return key === viewKey.value ? loaded : { ...loaded, editable: false, myApplication: null }
})
const error = computed(() => loader.error.value)
// 없는 글(404)과 형식이 틀린 주소(400)는 같은 안내를 보인다
const notFound = computed(() => !!error.value && (error.value.status === 404 || error.value.code === 'INVALID_REQUEST'))

auth.init()
watch(
  viewKey,
  () => {
    if (viewer.value !== null) loader.load()
  },
  { immediate: true },
)

// ---- 글쓴이: 마감, 취소 ----
const actionName = ref('close')
const action = computed(() => ACTIONS[actionName.value])
const confirmOpen = ref(false)
const acting = ref(false)
const actionError = ref(null)
/** 신청을 승인·거절하다가 로그인이 풀린 이유. 신청자 목록이 사라지므로 여기서 보관한다 */
const sideError = ref(null)
const notice = ref('')
const title = ref(null)

// 로그아웃하거나 다른 투어로 옮기면 앞 회원·앞 투어의 알림과 확인 창을 치운다.
// 세션이 끝나며 실패한 요청의 오류는 토큰을 비운 뒤에 오므로, 바로(sync) 비워야 그 이유가 지워지지 않는다.
watch(
  viewKey,
  () => {
    notice.value = ''
    actionError.value = null
    sideError.value = null
    confirmOpen.value = false
  },
  { flush: 'sync' },
)

function showSignedOut(e, recruitId) {
  if (recruitId === props.recruitId) sideError.value = e
}

function ask(name) {
  actionName.value = name
  actionError.value = null
  notice.value = ''
  confirmOpen.value = true
}

async function runAction() {
  if (acting.value) return
  acting.value = true
  const key = viewKey.value
  const id = props.recruitId
  try {
    const changed = await action.value.request(id)
    if (key !== viewKey.value) return
    loader.data.value = { key, id, recruit: changed }
    notice.value = action.value.done
    confirmOpen.value = false
    await nextTick()
    title.value?.focus()
  } catch (e) {
    if (id !== props.recruitId) return
    if (key !== viewKey.value && e?.status !== 401) return // 앞 회원의 오류다. 401은 로그인이 풀린 이유라 남긴다
    actionError.value = e
    confirmOpen.value = false
    if (e?.status === 409) loader.load()
  } finally {
    acting.value = false
  }
}

watch(
  [recruit, notFound],
  ([r, nf]) => {
    if (r?.title) document.title = `${r.title} | Masil`
    else if (nf) document.title = '찾는 투어가 없어요 | Masil'
  },
  { immediate: true },
)
</script>

<template>
  <div class="container page guide" :aria-busy="loader.loading.value ? 'true' : undefined">
    <template v-if="notFound">
      <h1 class="guide__title">찾는 투어가 없어요</h1>
      <p class="guide__missing">지워졌거나 더 이상 보여 주지 않는 투어예요.</p>
      <BaseButton to="/guides">다른 투어 보기</BaseButton>
    </template>

    <template v-else-if="error && !recruit">
      <h1 class="sr-only">동네 투어</h1>
      <ErrorNotice :error="error" retry :retrying="loader.loading.value" @retry="loader.load" />
      <BaseButton class="guide__back" variant="secondary" @click="goBack">투어 목록으로</BaseButton>
    </template>

    <template v-else-if="!recruit">
      <h1 class="sr-only">동네 투어</h1>
      <LoadingBlock :lines="5" label="투어를 불러오는 중" />
    </template>

    <template v-else>
      <ErrorNotice v-if="error" class="guide__stale" :error="error" retry :retrying="loader.loading.value" @retry="loader.load" />
      <p v-if="recruit.hidden" class="guide__hidden">숨김 처리된 투어예요. 연 사람만 볼 수 있어요.</p>
      <header class="guide__head">
        <div class="guide__head-text">
          <p class="guide__kind">
            <GuideStatusTag :status="recruit.status" />
            <span class="muted">{{ recruit.regionName }}</span>
          </p>
          <h1 ref="title" class="guide__title" tabindex="-1">{{ recruit.title }}</h1>
          <p class="guide__byline">{{ recruit.nickname }} 가이드</p>
        </div>
        <div v-if="recruit.editable" class="guide__owner">
          <BaseButton
            v-if="isActive(recruit)"
            variant="secondary"
            :to="`/guides/${encodeURIComponent(recruit.recruitId)}/edit`"
          >
            수정
          </BaseButton>
          <BaseButton v-if="recruit.status === 'OPEN'" variant="secondary" @click="ask('close')">모집 마감</BaseButton>
          <BaseButton v-if="isActive(recruit)" variant="ghost" @click="ask('cancel')">투어 취소</BaseButton>
        </div>
      </header>
      <p class="sr-only" role="status">{{ notice }}</p>
      <ErrorNotice v-if="actionError" class="guide__error" :error="actionError" />

      <div :class="['guide__layout', { 'guide__layout--owner': recruit.editable }]">
        <div class="guide__main">
          <dl class="facts">
            <div>
              <dt>투어 일시</dt>
              <dd>{{ formatMeeting(recruit.meetingAt) }}</dd>
            </div>
            <div>
              <dt>모이는 곳</dt>
              <dd>{{ recruit.meetingPlace }}</dd>
            </div>
            <div>
              <dt>인원</dt>
              <dd>{{ recruit.maxParticipants }}명 중 {{ recruit.approvedCount }}명 확정</dd>
            </div>
            <div>
              <dt>참가비</dt>
              <dd>{{ formatFee(recruit.feeAmount) }}</dd>
            </div>
          </dl>
          <PostGallery v-if="recruit.images?.length" :images="recruit.images" :title="recruit.title" />
          <section aria-labelledby="guide-about">
            <h2 id="guide-about" class="guide__h2">투어 소개</h2>
            <p class="guide__description">{{ recruit.description }}</p>
          </section>
        </div>

        <aside class="guide__side" :aria-label="recruit.editable ? '신청자 관리' : '참여 신청과 문의'">
          <ErrorNotice v-if="sideError" class="guide__side-error" :error="sideError" />
          <GuideApplicants
            v-if="recruit.editable"
            :key="viewKey"
            :recruit="recruit"
            :report-signed-out="showSignedOut"
            @change="loader.load"
          />
          <GuideApplyPanel v-else :key="recruitId" :recruit="recruit" :unsure="unsure" :failed="!!error" @change="loader.load" />
        </aside>

        <GuideCourse v-if="recruit.course" class="guide__course" :course="recruit.course" />
      </div>
      <BaseButton class="guide__back" variant="secondary" @click="goBack">투어 목록으로</BaseButton>

      <ConfirmDialog
        v-model:open="confirmOpen"
        :title="action.title"
        :message="action.message"
        :confirm-label="action.label"
        cancel-label="그대로 두기"
        :danger="actionName === 'cancel'"
        :loading="acting"
        @confirm="runAction"
      />
    </template>
  </div>
</template>

<style scoped>
.guide__title {
  font-size: clamp(28px, 4vw, 40px);
  line-height: 1.3;
}

.guide__missing {
  margin: 10px 0 20px;
  color: var(--c-muted);
}

.guide__stale,
.guide__side-error {
  margin-bottom: 20px;
}

.guide__hidden {
  margin-bottom: 20px;
  padding: 12px 16px;
  border-radius: var(--r-md);
  background: var(--c-tint-4);
  font-weight: 500;
}

.guide__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px 20px;
}

.guide__head-text {
  flex: 1 1 420px;
  min-width: 0;
}

.guide__kind {
  margin-bottom: 8px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
}

.guide__byline {
  margin-top: 6px;
  color: var(--c-muted);
}

.guide__owner {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.guide__error {
  margin-top: 16px;
}

/* 넓은 화면: 소개와 코스는 왼쪽, 신청은 오른쪽. 좁은 화면: 소개, 신청, 코스 순서 */
.guide__layout {
  margin-top: 28px;
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  grid-template-rows: auto 1fr;
  gap: 36px 40px;
  align-items: start;
}

/* 신청자 목록은 한마디와 버튼이 함께 있어 넓은 자리가 필요하다 */
.guide__layout--owner {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.guide__main,
.guide__course {
  grid-column: 1;
  min-width: 0;
}

.guide__main {
  display: flex;
  flex-direction: column;
  gap: 32px;
}

.guide__side {
  grid-column: 2;
  grid-row: 1 / span 2;
  min-width: 0;
  padding: 24px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-xl);
}

.facts {
  margin: 0;
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-radius: var(--r-xl);
  background: var(--c-sage);
}

.facts > div {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  gap: 12px;
}

.facts dt {
  color: var(--c-muted);
}

.facts dd {
  margin: 0;
  font-weight: 700;
}

.guide__h2 {
  font-size: 22px;
}

.guide__description {
  margin-top: 10px;
  max-width: 68ch;
  font-size: 16px;
  line-height: 1.8;
  white-space: pre-line;
}

.guide__back {
  margin-top: 36px;
}

@media (max-width: 900px) {
  .guide__layout,
  .guide__layout--owner {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: none;
    gap: 32px;
  }
  .guide__side {
    grid-column: 1;
    grid-row: auto;
  }
}

@media (max-width: 640px) {
  .guide__side,
  .facts {
    padding: 18px;
  }
}
</style>
