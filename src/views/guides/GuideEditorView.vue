<script setup>
// 투어 열기(/guides/new)와 고치기(/guides/:recruitId/edit). 회원 전용.
// - 쓰기는 유효한 현지인 인증이 있어야 하고, 인증한 동네의 글만 쓸 수 있다.
// - 고칠 때는 동네를 바꿀 수 없다. 인증이 만료돼도 내 글은 고칠 수 있고, 취소했거나 시작한 투어는 고칠 수 없다.
// - 승인한 참여자가 있으면 일시·장소·참가비를 잠그고, 정원은 승인 인원까지만 줄일 수 있다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { createGuideRecruit, getGuideRecruit, updateGuideRecruit } from '@/api/guideRecruits'
import { getMyCourses, getMyRecruits } from '@/api/users'
import { getMyVerification } from '@/api/verification'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { useBackToDetail } from '@/components/contents/backToList'
import { textLength } from '@/components/courses/courseModel'
import {
  DESCRIPTION_MAX,
  FEE_MAX,
  MEETING_YEARS_MAX,
  PARTICIPANTS_MAX,
  TITLE_MAX,
  buildGuideRequest,
  emptyGuideForm,
  isActive,
  isSavedGuide,
  isSimilarGuide,
  latestMeeting,
  toGuideForm,
  validateGuide,
} from '@/components/guides/guideModel'
import { keepValueOnWheel } from '@/components/guides/numberWheel'
import { useLoader } from '@/components/mypage/useLoader'
import { regionNameOf, verificationState } from '@/components/mypage/verification'
import PostPhotoPicker from '@/components/posts/PostPhotoPicker.vue'
import SaveFeedback from '@/components/posts/SaveFeedback.vue'
import { usePhotoSave } from '@/components/posts/usePhotoSave'
import { toLocalIsoString } from '@/utils/format'

/** 화면에 놓인 순서. 저장할 때 첫 오류로 포커스를 옮긴다. */
const FIELDS = ['title', 'description', 'meetingAt', 'meetingPlace', 'maxParticipants', 'feeAmount']

const props = defineProps({
  recruitId: { type: String, default: null },
})

const { toDetail, toDetailLink, isMoving } = useBackToDetail()
const uid = useId()
const idOf = (name) => `guide-${name}-${uid}`

const isEdit = computed(() => !!props.recruitId)
const detailPath = computed(() => `/guides/${encodeURIComponent(props.recruitId)}`)

/** loading | ready | unverified(현지인 인증 필요) | blocked(고칠 수 없는 글) | error */
const phase = ref('loading')
const loadError = ref(null)
const verification = ref('none')

// 글자 수를 세는 칸은 v-model 대신 :value와 @input으로 잇는다. v-model은 한글을 조합하는 동안 값을 늦게 받는다.
const form = ref(emptyGuideForm())
/** PostPhotoPicker가 쓰는 사진 목록. 새 사진은 저장할 때 올린다. */
const photos = ref([])
/** 입력칸의 max(분까지). 이것이 없으면 연도가 6자리까지 들어간다. */
const meetingMax = toLocalIsoString(latestMeeting()).slice(0, 16)
const region = ref({ code: '', name: '' })
/** 고치는 글. 새 글이면 null */
const recruit = ref(null)
const approved = computed(() => recruit.value?.approvedCount || 0)
const locked = computed(() => approved.value > 0)

const courses = useLoader(getMyCourses)
const courseList = computed(() => (Array.isArray(courses.data.value) ? courses.data.value : []))

// ---- 저장 ----
const submitted = ref(false)
const {
  saving,
  progress,
  error: saveError,
  message: saveMessage,
  question: saveQuestion,
  save: runSave,
  stop: stopSave,
  confirmLeave,
} = usePhotoSave('GUIDE_RECRUIT')
const saveButton = ref(null)
/** 응답을 받지 못한 새 투어를 내가 연 투어에서 찾는 방법 */
const savedKind = {
  list: getMyRecruits,
  detail: getGuideRecruit,
  idOf: (r) => r.recruitId,
  similar: isSimilarGuide,
  matches: isSavedGuide,
}
const saved = ref(false)
/** 새 투어를 등록했는데 상세로 옮기지 못했을 때, 다시 눌러 또 등록하지 않게 한다 */
let createdPath = ''
/** 마지막으로 저장한 내용(currentState). 저장하고 상세로 옮기지 못했을 때, 바뀐 것이 없으면 또 저장하지 않는다 */
let savedState = null
const errors = computed(() => (submitted.value ? validateGuide(form.value, { recruit: recruit.value }) : {}))

/** 입력칸의 id와 오류·안내 연결. 안내 문구가 있는 칸은 hint를 준다. */
function fieldAttrs(name, { hint = false } = {}) {
  const ids = [errors.value[name] && idOf(`${name}-error`), hint && idOf(`${name}-hint`)].filter(Boolean)
  return {
    id: idOf(name),
    'aria-invalid': errors.value[name] ? 'true' : undefined,
    'aria-describedby': ids.join(' ') || undefined,
  }
}

function clearPhotos() {
  for (const p of photos.value) if (p.preview) URL.revokeObjectURL(p.preview)
  photos.value = []
}
onBeforeUnmount(clearPhotos)

async function save() {
  if (saving.value || isMoving()) return
  if (createdPath || savedState === currentState.value) {
    toDetail(createdPath || detailPath.value)
    return
  }
  submitted.value = true
  saveError.value = null
  const found = validateGuide(form.value, { recruit: recruit.value })
  const firstError = FIELDS.find((name) => found[name])
  if (firstError) {
    await nextTick()
    document.getElementById(idOf(firstError))?.focus()
    return
  }
  const { recruitId } = props
  const sent = currentState.value
  await runSave({
    photos: photos.value,
    ...(recruitId
      ? {
          send: (fileIds) =>
            updateGuideRecruit(recruitId, buildGuideRequest(form.value, { recruit: recruit.value, fileIds })),
        }
      : {
          create: {
            body: (fileIds) => buildGuideRequest(form.value, { regionCode: region.value.code, fileIds }),
            post: createGuideRecruit,
            put: updateGuideRecruit,
            kind: savedKind,
          },
        }),
    done: (created, leaving) => {
      const path = `/guides/${encodeURIComponent(recruitId || created.recruitId)}`
      saved.value = true
      if (recruitId) savedState = sent
      else createdPath = path
      if (!leaving) toDetail(path)
    },
    // 고치는 사이 다른 창에서 신청을 승인했을 수 있다
    failed: (e) => {
      if (recruitId && e?.code === 'RECRUIT_EDIT_RESTRICTED') refreshLimits()
    },
  })
}

/** 잠글 칸을 다시 맞춘다. 바꿀 수 없게 된 칸만 저장된 값으로 되돌리고 나머지 입력은 둔다. */
async function refreshLimits() {
  try {
    recruit.value = await getGuideRecruit(props.recruitId)
    if (!locked.value) return
    const { meetingAt, meetingPlace, feeAmount } = toGuideForm(recruit.value)
    Object.assign(form.value, { meetingAt, meetingPlace, feeAmount })
  } catch {
    // 다시 읽지 못해도 저장 오류 안내는 그대로 보인다
  }
}

// ---- 저장하지 않은 변경 ----
const snapshot = ref('')
const currentState = computed(() => JSON.stringify([form.value, photos.value.map((p) => p.key)]))
const dirty = computed(() => phase.value === 'ready' && !saved.value && currentState.value !== snapshot.value)

/** 나가기로 했는지. 다음 화면을 받는 동안 늦게 온 응답이 상세로 데려가지 않게 한다 */
let left = false
onBeforeRouteLeave(() => {
  if (!confirmLeave(dirty.value)) return false
  left = true
  return true
})
onBeforeRouteUpdate((to, from) => to.path === from.path || confirmLeave(dirty.value))

function onBeforeUnload(e) {
  if (!dirty.value) return
  e.preventDefault()
  e.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

// ---- 불러오기 ----
let initSeq = 0
onBeforeUnmount(() => {
  initSeq += 1 // 나간 뒤에 온 응답은 버린다
})

async function prepareNew(isCurrent) {
  const v = await getMyVerification()
  if (!isCurrent()) return
  verification.value = verificationState(v)
  if (verification.value !== 'active') {
    phase.value = 'unverified'
    return
  }
  region.value = { code: v.regionCode, name: regionNameOf(v) }
  phase.value = 'ready'
}

async function prepareEdit(isCurrent) {
  const r = await getGuideRecruit(props.recruitId)
  if (!isCurrent()) return
  if (!r.editable) {
    if (left) phase.value = 'blocked' // 나가지 못하고 남았을 때의 안내
    else toDetail(detailPath.value)
    return
  }
  if (!isActive(r)) {
    phase.value = 'blocked'
    return
  }
  recruit.value = r
  form.value = toGuideForm(r)
  photos.value = (r.images || []).map((i) => ({ key: i.fileId, fileId: i.fileId, file: null, preview: null }))
  region.value = { code: r.regionCode, name: r.regionName }
  phase.value = 'ready'
}

async function init() {
  const id = ++initSeq
  const isCurrent = () => id === initSeq
  left = false
  phase.value = 'loading'
  loadError.value = null
  stopSave() // 앞 투어의 저장이 이 투어에 섞이지 않게 한다
  createdPath = ''
  savedState = null
  recruit.value = null
  form.value = emptyGuideForm()
  clearPhotos()
  submitted.value = false
  saved.value = false
  try {
    await (isEdit.value ? prepareEdit(isCurrent) : prepareNew(isCurrent))
    if (!isCurrent()) return
    snapshot.value = currentState.value
    if (phase.value === 'ready') courses.load()
  } catch (e) {
    if (!isCurrent()) return
    loadError.value = e
    phase.value = isEdit.value && (e?.status === 404 || e?.code === 'INVALID_REQUEST') ? 'blocked' : 'error'
  }
}

watch(() => props.recruitId, init, { immediate: true })
</script>

<template>
  <div class="container page editor">
    <PageHeader
      :title="isEdit ? '투어 고치기' : '투어 열기'"
      description="우리 동네를 함께 걸을 사람을 만나 보세요."
    />

    <div v-if="phase === 'loading'" class="editor__state" aria-busy="true">
      <LoadingBlock :lines="5" label="화면을 준비하는 중" />
    </div>

    <section v-else-if="phase === 'unverified'" class="editor__state" aria-labelledby="unverified-title">
      <h2 id="unverified-title" class="editor__state-title">
        {{ verification === 'expired' ? '현지인 인증이 만료됐어요' : '현지인 인증이 필요해요' }}
      </h2>
      <p class="muted">투어는 인증한 동네에서만 열 수 있어요. 그 동네에 있을 때 위치로 인증해 주세요.</p>
      <BaseButton to="/me/verification">현지인 인증하기</BaseButton>
    </section>

    <section v-else-if="phase === 'blocked'" class="editor__state" aria-labelledby="blocked-title">
      <h2 id="blocked-title" class="editor__state-title">고칠 수 없는 투어예요</h2>
      <p class="muted">취소했거나, 이미 시작했거나, 지워졌거나, 내가 연 투어가 아니에요.</p>
      <BaseButton to="/guides" variant="secondary">투어 목록 보기</BaseButton>
    </section>

    <div v-else-if="phase === 'error'" class="editor__state">
      <ErrorNotice :error="loadError" retry @retry="init" />
    </div>

    <form v-else class="editor__body" novalidate @submit.prevent="save">
      <section class="panel" :aria-labelledby="idOf('about')">
        <h2 :id="idOf('about')" class="panel__title">투어 소개</h2>
        <p class="panel__desc">
          <strong>{{ region.name }}</strong> 투어예요.<template v-if="isEdit"> 동네는 바꿀 수 없어요.</template>
        </p>
        <div class="field">
          <label :for="idOf('title')" class="field__label">제목</label>
          <input
            v-bind="fieldAttrs('title', { hint: true })"
            :value="form.title"
            type="text"
            class="input field__input"
            autocomplete="off"
            placeholder="예: 토요일 아침 성곽길 산책"
            @input="form.title = $event.target.value"
          />
          <p :id="idOf('title-hint')" class="field__hint">{{ textLength(form.title.trim()) }}/{{ TITLE_MAX }}자</p>
          <p v-if="errors.title" :id="idOf('title-error')" class="field__error" role="alert">{{ errors.title }}</p>
        </div>
        <div class="field">
          <label :for="idOf('description')" class="field__label">소개</label>
          <textarea
            v-bind="fieldAttrs('description', { hint: true })"
            :value="form.description"
            class="input field__input field__input--area"
            rows="8"
            placeholder="어디를 어떻게 걷는지, 준비할 것이 있는지 적어 주세요."
            @input="form.description = $event.target.value"
          ></textarea>
          <p :id="idOf('description-hint')" class="field__hint">
            {{ textLength(form.description.trim()).toLocaleString('ko-KR') }}/{{ DESCRIPTION_MAX.toLocaleString('ko-KR') }}자
          </p>
          <p v-if="errors.description" :id="idOf('description-error')" class="field__error" role="alert">
            {{ errors.description }}
          </p>
        </div>
      </section>

      <section class="panel" :aria-labelledby="idOf('photo-title')">
        <h2 :id="idOf('photo-title')" class="panel__title">사진 <span class="panel__optional">(선택)</span></h2>
        <p class="panel__desc">첫 사진이 투어 목록에 보여요. jpg, png, gif, webp 파일을 한 장에 10MB까지 올릴 수 있어요.</p>
        <PostPhotoPicker v-model="photos" class="field" :disabled="saving" />
      </section>

      <section class="panel" :aria-labelledby="idOf('meeting')">
        <h2 :id="idOf('meeting')" class="panel__title">투어 정보</h2>
        <p v-if="locked" class="editor__locked">
          승인한 참여자가 {{ approved }}명 있어 투어 일시, 모이는 곳, 참가비는 바꿀 수 없어요.
        </p>
        <div class="field">
          <label :for="idOf('meetingAt')" class="field__label">투어 일시</label>
          <input
            v-bind="fieldAttrs('meetingAt', { hint: !locked })"
            v-model="form.meetingAt"
            type="datetime-local"
            step="60"
            :max="meetingMax"
            class="input field__input field__input--short"
            :disabled="locked"
          />
          <p v-if="!locked" :id="idOf('meetingAt-hint')" class="field__hint">지금부터 {{ MEETING_YEARS_MAX }}년 안으로 정해 주세요.</p>
          <p v-if="errors.meetingAt" :id="idOf('meetingAt-error')" class="field__error" role="alert">{{ errors.meetingAt }}</p>
        </div>
        <div class="field">
          <label :for="idOf('meetingPlace')" class="field__label">모이는 곳</label>
          <input
            v-bind="fieldAttrs('meetingPlace')"
            v-model="form.meetingPlace"
            type="text"
            class="input field__input"
            autocomplete="off"
            placeholder="예: 창의문 앞"
            :disabled="locked"
          />
          <p v-if="errors.meetingPlace" :id="idOf('meetingPlace-error')" class="field__error" role="alert">
            {{ errors.meetingPlace }}
          </p>
        </div>
        <div class="field">
          <label :for="idOf('maxParticipants')" class="field__label">정원(명)</label>
          <input
            v-bind="fieldAttrs('maxParticipants', { hint: true })"
            v-model="form.maxParticipants"
            type="number"
            inputmode="numeric"
            :min="Math.max(approved, 1)"
            :max="PARTICIPANTS_MAX"
            class="input field__input field__input--short"
            @wheel.passive="keepValueOnWheel"
          />
          <p :id="idOf('maxParticipants-hint')" class="field__hint">가이드를 뺀 참여자 수예요.</p>
          <p v-if="errors.maxParticipants" :id="idOf('maxParticipants-error')" class="field__error" role="alert">
            {{ errors.maxParticipants }}
          </p>
        </div>
        <div class="field">
          <label :for="idOf('feeAmount')" class="field__label">한 사람 참가비(원)</label>
          <input
            v-bind="fieldAttrs('feeAmount', { hint: true })"
            v-model="form.feeAmount"
            type="number"
            inputmode="numeric"
            min="0"
            :max="FEE_MAX"
            step="1"
            class="input field__input field__input--short"
            :disabled="locked"
            @wheel.passive="keepValueOnWheel"
          />
          <p :id="idOf('feeAmount-hint')" class="field__hint">무료면 0을 넣어요. 참가비는 신청을 승인한 뒤에 받아요.</p>
          <p v-if="errors.feeAmount" :id="idOf('feeAmount-error')" class="field__error" role="alert">{{ errors.feeAmount }}</p>
        </div>
      </section>

      <section class="panel" :aria-labelledby="idOf('course-title')">
        <h2 :id="idOf('course-title')" class="panel__title">함께 걸을 코스 <span class="panel__optional">(선택)</span></h2>
        <ErrorNotice
          v-if="courses.error.value"
          class="field"
          :error="courses.error.value"
          retry
          :retrying="courses.loading.value"
          @retry="courses.load"
        />
        <LoadingBlock v-else-if="!courses.data.value" class="field" :lines="2" label="내 코스를 불러오는 중" />
        <p v-else-if="!courseList.length" class="panel__desc">만든 코스가 없어요. 코스 없이도 투어를 열 수 있어요.</p>
        <div v-else class="field">
          <label :for="idOf('courseId')" class="field__label">연결할 내 코스</label>
          <select v-bind="fieldAttrs('courseId', { hint: true })" v-model="form.courseId" class="input field__input">
            <option value="">연결하지 않음</option>
            <option v-for="c in courseList" :key="c.courseId" :value="c.courseId">{{ c.title }}</option>
          </select>
          <p :id="idOf('courseId-hint')" class="field__hint">
            연결한 코스는 누구나 볼 수 있어요. 코스의 출발 시각은 공개되지 않아요.
          </p>
        </div>
      </section>

      <div class="save">
        <SaveFeedback
          name="투어"
          :error="saveError"
          :message="saveMessage"
          :question="saveQuestion"
          :path-of="(id) => `/guides/${encodeURIComponent(id)}`"
          :return-to="saveButton"
        />
        <p class="save__progress" role="status">{{ progress }}</p>
        <div class="save__actions">
          <BaseButton ref="saveButton" type="submit" :loading="saving">{{ isEdit ? '고친 내용 저장' : '투어 열기' }}</BaseButton>
          <BaseButton
            variant="ghost"
            :to="isEdit ? detailPath : '/guides'"
            @click.capture="isEdit && toDetailLink($event, detailPath)"
          >
            취소
          </BaseButton>
        </div>
      </div>
    </form>
  </div>
</template>

<style scoped>
.editor__state {
  margin-top: 32px;
  max-width: 560px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.editor__state > .loading-block,
.editor__state > .error-notice {
  width: 100%;
}

.editor__state-title {
  font-size: 24px;
}

.editor__body {
  margin-top: 32px;
  max-width: 760px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.editor__locked {
  margin-top: 14px;
  padding: 12px 16px;
  border-radius: var(--r-md);
  background: var(--c-tint-4);
}

.panel {
  min-width: 0;
  padding: 24px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-xl);
}

.panel__title {
  font-size: 21px;
}

.panel__optional {
  font-family: var(--font-body);
  font-size: var(--fs-sub);
  font-weight: 400;
  color: var(--c-muted);
}

.panel__desc {
  margin-top: 4px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.field {
  margin-top: 18px;
}

.field__label {
  display: block;
  margin-bottom: 6px;
  font-weight: 700;
}

.field__input {
  width: 100%;
  min-height: 48px;
}

.field__input:disabled {
  background: var(--c-chip);
  color: var(--c-muted);
  cursor: not-allowed;
}

.field__input--short {
  max-width: 280px;
}

.field__input--area {
  display: block;
  padding: 12px 14px;
  line-height: 1.8;
  resize: vertical;
}

.field__hint {
  margin-top: 4px;
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.field__error {
  margin-top: 6px;
  font-size: var(--fs-sub);
  font-weight: 500;
  color: var(--c-error);
}

.save {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.save__progress:empty {
  display: none;
}

.save__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 640px) {
  .editor__body {
    margin-top: 24px;
  }
  .panel {
    padding: 18px;
  }
}
</style>
