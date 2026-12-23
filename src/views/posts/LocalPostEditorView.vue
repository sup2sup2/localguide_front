<script setup>
// 추천 글(현지인 노트) 쓰기(/posts/new)와 고치기(/posts/:postId/edit). 회원 전용.
// - 쓰기는 유효한 현지인 인증이 있어야 하고, 인증한 동네의 글만 쓸 수 있다.
// - 고칠 때는 동네와 종류(장소·코스)를 바꿀 수 없다. 인증이 만료돼도 내 글은 고칠 수 있다.
// - 새 사진은 저장을 누르면 올린다. 저장이 실패해 다시 눌러도 이미 올린 사진은 다시 올리지 않는다.
// - 올리는 중에 나가면 저장을 멈춘다(usePhotoSave.js).
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { ApiError } from '@/api/http'
import { createLocalPost, getLocalPost, updateLocalPost } from '@/api/localPosts'
import { getMyCourses, getMyPosts } from '@/api/users'
import { getMyVerification } from '@/api/verification'
import BaseButton from '@/components/common/BaseButton.vue'
import ChipGroup from '@/components/common/ChipGroup.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { useBackToDetail } from '@/components/contents/backToList'
import PlaceSearchPanel from '@/components/courses/PlaceSearchPanel.vue'
import { textLength } from '@/components/courses/courseModel'
import MapView from '@/components/map/MapView.vue'
import { useLoader } from '@/components/mypage/useLoader'
import { regionNameOf, verificationState } from '@/components/mypage/verification'
import PostPhotoPicker from '@/components/posts/PostPhotoPicker.vue'
import {
  CONTENT_MAX,
  PLACE_TYPES,
  POST_TYPE_OPTIONS,
  TITLE_MAX,
  buildPostRequest,
  isSavedPost,
  toPostPlace,
  validatePost,
} from '@/components/posts/postModel'
import SaveFeedback from '@/components/posts/SaveFeedback.vue'
import { usePhotoSave } from '@/components/posts/usePhotoSave'

const PLACE_TARGETS = [{ value: 'place', label: '고르기' }]

const props = defineProps({
  postId: { type: String, default: null },
})

const { toDetail, toDetailLink, isMoving } = useBackToDetail()
const uid = useId()
const idOf = (name) => `post-${name}-${uid}`

const isEdit = computed(() => !!props.postId)
const detailPath = computed(() => `/posts/${encodeURIComponent(props.postId)}`)

// ---- 입력 ----
// 글자 수를 세는 칸은 v-model 대신 :value와 @input으로 잇는다. v-model은 한글을 조합하는 동안 값을 늦게 받는다.
const emptyForm = () => ({ postType: 'PLACE', title: '', content: '', contentTypeId: '', place: null, courseId: '' })
const form = ref(emptyForm())
const photos = ref([])
const region = ref({ code: '', name: '' })

function clearPhotos() {
  for (const p of photos.value) if (p.preview) URL.revokeObjectURL(p.preview)
  photos.value = []
}

const isCourse = computed(() => form.value.postType === 'COURSE')
const titleLength = computed(() => textLength(form.value.title.trim()))
const contentLength = computed(() => textLength(form.value.content.trim()))

/** loading | ready | unverified(현지인 인증 필요) | blocked(고칠 수 없는 글) | error */
const phase = ref('loading')
const loadError = ref(null)
const verification = ref('none')

// ---- 코스 ----
const courses = useLoader(getMyCourses)
const courseList = computed(() => (Array.isArray(courses.data.value) ? courses.data.value : []))
watch(
  () => phase.value === 'ready' && isCourse.value,
  (needed) => {
    if (needed && !courses.data.value) courses.load()
  },
)

// ---- 장소 ----
const searching = ref(false)
const searchPanel = ref(null)
const placeButton = ref(null)
const placeMarkers = computed(() => {
  const p = form.value.place
  return p ? [{ lat: p.lat, lng: p.lng, title: p.placeName }] : []
})

async function openSearch() {
  searching.value = true
  await nextTick()
  searchPanel.value?.focus()
}

async function closeSearch() {
  searching.value = false
  await nextTick()
  placeButton.value?.$el?.focus()
}

function onPick(place) {
  form.value.place = toPostPlace(place)
  return closeSearch()
}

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
} = usePhotoSave('LOCAL_POST')
const saveButton = ref(null)
/** 응답을 받지 못한 새 노트를 내 글에서 찾는 방법 */
const savedKind = {
  list: getMyPosts,
  detail: getLocalPost,
  idOf: (post) => post.postId,
  similar: (row, body) => row.title === body.title,
  matches: isSavedPost,
}
const saved = ref(false)
/** 새 글을 등록했는데 상세로 옮기지 못했을 때, 다시 눌러 또 등록하지 않게 한다 */
let createdPath = ''
/** 마지막으로 저장한 내용(currentState). 저장하고 상세로 옮기지 못했을 때, 바뀐 것이 없으면 또 저장하지 않는다 */
let savedState = null
const errors = computed(() => (submitted.value ? validatePost(form.value) : {}))
const titleField = ref(null)
const contentField = ref(null)
const typeField = ref(null)
const courseField = ref(null)

function describedBy(name, hint) {
  return [errors.value[name] && idOf(`${name}-error`), hint && idOf(`${name}-hint`)].filter(Boolean).join(' ') || undefined
}

/** 화면에 놓인 순서대로 첫 오류로 포커스를 옮긴다 */
async function focusFirstError(errs) {
  await nextTick()
  if (errs.course) courseField.value?.focus()
  else if (errs.place) {
    if (searching.value) searchPanel.value?.focus()
    else placeButton.value?.$el?.focus()
  } else if (errs.contentTypeId) typeField.value?.focus()
  else if (errs.title) titleField.value?.focus()
  else contentField.value?.focus()
}

/** 앞에서 보내 이미 저장된 노트를 지금 내용으로 고친다. 서버는 추천 종류를 바꾸면 400으로 거절한다. */
async function updateSaved(id, body, post) {
  try {
    return await updateLocalPost(id, body)
  } catch (e) {
    if (e?.status === 400 && post.postType !== body.postType) throw new ApiError(400, 'SAVED_POST_TYPE', '', e)
    throw e
  }
}

async function save() {
  if (saving.value || isMoving()) return
  if (createdPath || savedState === currentState.value) {
    toDetail(createdPath || detailPath.value)
    return
  }
  submitted.value = true
  saveError.value = null
  const errs = validatePost(form.value)
  if (Object.keys(errs).length) {
    focusFirstError(errs)
    return
  }
  const { postId } = props
  const sent = currentState.value
  await runSave({
    photos: isCourse.value ? [] : photos.value,
    ...(postId
      ? { send: (fileIds) => updateLocalPost(postId, buildPostRequest(form.value, { fileIds })) }
      : {
          create: {
            body: (fileIds) => buildPostRequest(form.value, { fileIds, regionCode: region.value.code }),
            post: createLocalPost,
            put: updateSaved,
            kind: savedKind,
          },
        }),
    done: (post, leaving) => {
      const path = `/posts/${encodeURIComponent(postId || post.postId)}`
      saved.value = true
      if (postId) savedState = sent
      else createdPath = path
      if (!leaving) toDetail(path)
    },
  })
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
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  clearPhotos()
})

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
  searching.value = true
  phase.value = 'ready'
}

async function prepareEdit(isCurrent) {
  const post = await getLocalPost(props.postId)
  if (!isCurrent()) return
  if (!post.editable) {
    if (left) phase.value = 'blocked' // 나가지 못하고 남았을 때의 안내
    else toDetail(detailPath.value)
    return
  }
  form.value = {
    postType: post.postType,
    title: post.title,
    content: post.content,
    contentTypeId: post.contentTypeId,
    place: toPostPlace(post.place),
    courseId: post.course?.courseId || '',
  }
  photos.value = (post.images || []).map((i) => ({ key: i.fileId, fileId: i.fileId, file: null, preview: null }))
  region.value = { code: post.regionCode, name: post.regionName }
  phase.value = 'ready'
}

async function init() {
  const id = ++initSeq
  const isCurrent = () => id === initSeq
  left = false
  phase.value = 'loading'
  loadError.value = null
  stopSave() // 앞 글의 저장이 이 글에 섞이지 않게 한다
  createdPath = ''
  savedState = null
  form.value = emptyForm()
  clearPhotos()
  searching.value = false
  submitted.value = false
  saved.value = false
  try {
    await (isEdit.value ? prepareEdit(isCurrent) : prepareNew(isCurrent))
    if (isCurrent()) snapshot.value = currentState.value
  } catch (e) {
    if (!isCurrent()) return
    loadError.value = e
    phase.value = isEdit.value && (e?.status === 404 || e?.code === 'INVALID_REQUEST') ? 'blocked' : 'error'
  }
}

watch(() => props.postId, init, { immediate: true })
</script>

<template>
  <div class="container page editor">
    <PageHeader
      :title="isEdit ? '노트 고치기' : '노트 쓰기'"
      description="직접 가 본 우리 동네의 장소나 마실 코스를 소개해 주세요."
    />

    <div v-if="phase === 'loading'" class="editor__state" aria-busy="true">
      <LoadingBlock :lines="5" label="글쓰기를 준비하는 중" />
    </div>

    <section v-else-if="phase === 'unverified'" class="editor__state" aria-labelledby="unverified-title">
      <h2 id="unverified-title" class="editor__state-title">
        {{ verification === 'expired' ? '현지인 인증이 만료됐어요' : '현지인 인증이 필요해요' }}
      </h2>
      <p class="muted">노트는 인증한 동네에 대해서만 쓸 수 있어요. 그 동네에 있을 때 위치로 인증해 주세요.</p>
      <BaseButton to="/me/verification">현지인 인증하기</BaseButton>
    </section>

    <section v-else-if="phase === 'blocked'" class="editor__state" aria-labelledby="blocked-title">
      <h2 id="blocked-title" class="editor__state-title">고칠 수 없는 글이에요</h2>
      <p class="muted">지워졌거나 내가 쓴 글이 아니에요.</p>
      <BaseButton to="/me" variant="secondary">내가 쓴 글 보기</BaseButton>
    </section>

    <div v-else-if="phase === 'error'" class="editor__state">
      <ErrorNotice :error="loadError" retry @retry="init" />
    </div>

    <div v-else class="editor__body">
      <section class="panel" :aria-labelledby="idOf('target-title')">
        <h2 :id="idOf('target-title')" class="panel__title">무엇을 추천하나요</h2>
        <p class="panel__desc">
          <strong>{{ region.name }}</strong> 글이에요.
          <template v-if="isEdit">동네와 추천 종류는 바꿀 수 없어요.</template>
          <template v-else>이 동네 안에 있는 곳만 추천할 수 있어요.</template>
        </p>
        <ChipGroup v-if="!isEdit" v-model="form.postType" class="panel__chips" label="추천 종류" :options="POST_TYPE_OPTIONS" />

        <div v-if="isCourse" class="field">
          <ErrorNotice
            v-if="courses.error.value"
            :error="courses.error.value"
            retry
            :retrying="courses.loading.value"
            @retry="courses.load"
          />
          <LoadingBlock v-else-if="!courses.data.value" :lines="2" label="내 코스를 불러오는 중" />
          <div v-else-if="!courseList.length" class="editor__no-course">
            <p>추천할 코스가 아직 없어요. 코스를 먼저 만들어 주세요.</p>
            <BaseButton to="/courses/new" variant="secondary">코스 만들기</BaseButton>
          </div>
          <template v-else>
            <label :for="idOf('course')" class="field__label">추천할 내 코스</label>
            <select
              :id="idOf('course')"
              ref="courseField"
              v-model="form.courseId"
              class="input field__input"
              :aria-invalid="errors.course ? 'true' : undefined"
              :aria-describedby="describedBy('course', true)"
            >
              <option value="" disabled>코스를 골라 주세요</option>
              <option v-for="c in courseList" :key="c.courseId" :value="c.courseId">{{ c.title }}</option>
            </select>
            <p :id="idOf('course-hint')" class="field__hint">
              연결한 코스는 누구나 볼 수 있어요. 출발 시각은 공개되지 않아요.
            </p>
          </template>
          <p v-if="errors.course" :id="idOf('course-error')" class="field__error" role="alert">{{ errors.course }}</p>
        </div>

        <template v-else>
          <div v-if="form.place" class="place">
            <div class="place__text">
              <p class="place__name">{{ form.place.placeName }}</p>
              <p v-if="form.place.address" class="muted">{{ form.place.address }}</p>
            </div>
            <BaseButton v-if="!searching" ref="placeButton" size="sm" variant="secondary" @click="openSearch">
              다른 장소 찾기
            </BaseButton>
            <BaseButton v-else size="sm" variant="ghost" @click="closeSearch">그대로 두기</BaseButton>
          </div>
          <PlaceSearchPanel
            v-if="searching"
            ref="searchPanel"
            class="panel__search"
            target="place"
            :targets="PLACE_TARGETS"
            @pick="onPick"
          />
          <MapView
            v-else-if="form.place"
            class="panel__map"
            :markers="placeMarkers"
            :height="220"
            :label="`${form.place.placeName} 위치 지도`"
          />
          <p v-if="errors.place" class="field__error" role="alert">{{ errors.place }}</p>

          <div class="field">
            <label :for="idOf('type')" class="field__label">장소 유형</label>
            <select
              :id="idOf('type')"
              ref="typeField"
              v-model="form.contentTypeId"
              class="input field__input field__input--short"
              :aria-invalid="errors.contentTypeId ? 'true' : undefined"
              :aria-describedby="describedBy('contentTypeId')"
            >
              <option value="" disabled>유형을 골라 주세요</option>
              <option v-for="t in PLACE_TYPES" :key="t.id" :value="t.id">{{ t.name }}</option>
            </select>
            <p v-if="errors.contentTypeId" :id="idOf('contentTypeId-error')" class="field__error" role="alert">
              {{ errors.contentTypeId }}
            </p>
          </div>
        </template>
      </section>

      <section class="panel" :aria-labelledby="idOf('text-title')">
        <h2 :id="idOf('text-title')" class="panel__title">소개 글</h2>
        <div class="field">
          <label :for="idOf('title')" class="field__label">제목</label>
          <input
            :id="idOf('title')"
            ref="titleField"
            :value="form.title"
            type="text"
            class="input field__input"
            autocomplete="off"
            placeholder="예: 해 질 녘에 걷기 좋은 성곽길"
            :aria-invalid="errors.title ? 'true' : undefined"
            :aria-describedby="describedBy('title', true)"
            @input="form.title = $event.target.value"
          />
          <p :id="idOf('title-hint')" class="field__hint">{{ titleLength }}/{{ TITLE_MAX }}자</p>
          <p v-if="errors.title" :id="idOf('title-error')" class="field__error" role="alert">{{ errors.title }}</p>
        </div>
        <div class="field">
          <label :for="idOf('content')" class="field__label">내용</label>
          <textarea
            :id="idOf('content')"
            ref="contentField"
            :value="form.content"
            class="input field__input field__input--area"
            rows="10"
            placeholder="언제 가면 좋은지, 무엇이 좋았는지 적어 주세요."
            :aria-invalid="errors.content ? 'true' : undefined"
            :aria-describedby="describedBy('content', true)"
            @input="form.content = $event.target.value"
          ></textarea>
          <p :id="idOf('content-hint')" class="field__hint">
            {{ contentLength.toLocaleString('ko-KR') }}/{{ CONTENT_MAX.toLocaleString('ko-KR') }}자
          </p>
          <p v-if="errors.content" :id="idOf('content-error')" class="field__error" role="alert">{{ errors.content }}</p>
        </div>
      </section>

      <section v-if="!isCourse" class="panel" :aria-labelledby="idOf('photo-title')">
        <h2 :id="idOf('photo-title')" class="panel__title">사진</h2>
        <p class="panel__desc">첫 사진이 맨 앞에 보여요. jpg, png, gif, webp 파일을 한 장에 10MB까지 올릴 수 있어요.</p>
        <PostPhotoPicker v-model="photos" class="panel__photos" :disabled="saving" />
      </section>

      <div class="save">
        <SaveFeedback
          name="노트"
          :error="saveError"
          :message="saveMessage"
          :question="saveQuestion"
          :path-of="(id) => `/posts/${encodeURIComponent(id)}`"
          :return-to="saveButton"
        />
        <p class="save__progress" role="status">{{ progress }}</p>
        <div class="save__actions">
          <BaseButton ref="saveButton" :loading="saving" @click="save">{{ isEdit ? '고친 내용 저장' : '노트 올리기' }}</BaseButton>
          <BaseButton
            variant="ghost"
            :to="isEdit ? detailPath : '/me'"
            @click.capture="isEdit && toDetailLink($event, detailPath)"
          >
            취소
          </BaseButton>
        </div>
      </div>
    </div>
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

.editor__no-course {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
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

.panel__desc {
  margin-top: 4px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.panel__chips,
.panel__search,
.panel__map,
.panel__photos {
  margin-top: 16px;
}

.place {
  margin-top: 16px;
  padding: 16px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  border-radius: var(--r-md);
  background: var(--c-sage);
}

.place__text {
  min-width: 0;
}

.place__name {
  font-weight: 700;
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
