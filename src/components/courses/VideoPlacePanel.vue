<script setup>
// 유튜브 여행 영상에 나온 장소로 코스를 바로 등록한다. 장소는 서버가 AI로 뽑고 TMAP에서 찾은 것이다.
// - 지도에서 찾은 곳을 모두 골라 둔다. AI가 틀릴 수 있으므로 등록하기 전에 뺄 수 있다.
// - 첫 장소는 출발지, 마지막 장소는 도착지, 나머지는 영상 순서대로 경유지가 된다.
// - 지도에서 찾지 못한 곳은 장소 찾기 패널로 넘겨 직접 고르게 한다.
import { computed, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import { findVideoPlaces } from '@/api/courses'
import { isCanceled } from '@/api/http'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import { MAX_COURSE_PLACES, clock, defaultPicks, sceneUrl, youtubeId } from './videoModel'

defineProps({
  /** 바로 등록할 수 있는지(코스 만들기). 고칠 때는 경유지에 넣기만 한다 */
  canRegister: { type: Boolean, default: false },
  registering: { type: Boolean, default: false },
  /** 등록하지 못한 이유(ApiError) */
  registerError: { type: [Object, String], default: null },
})

const emit = defineEmits([
  'register', // ({ title, places }) 이 장소들로 코스를 만들어 저장
  'add', // (places) 지금 코스의 경유지에 넣기
  'search', // (keyword) 장소 찾기에서 직접 찾을 이름
])

const uid = useId()
const inputId = `video-link-${uid}`
const hintId = `video-link-hint-${uid}`
const errorId = `video-link-error-${uid}`
const pickHintId = `video-pick-hint-${uid}`

const link = ref('')
const loading = ref(false)
const localError = ref('')
const error = ref(null)
const result = ref(null)
const resultTitle = ref(null)
/** 고른 장소의 위치(places의 인덱스) */
const picks = ref([])
let controller = null

const places = computed(() => result.value?.places ?? [])
const chosen = computed(() => [...picks.value].sort((a, b) => a - b))
const chosenPlaces = computed(() => chosen.value.map((i) => places.value[i].place))
const missing = computed(() => places.value.filter((p) => !p.place).length)
const summary = computed(() => {
  if (!places.value.length) return '이 영상에서 국내 장소를 찾지 못했어요. 장소 이름이 나오는 다른 영상으로 해 보세요.'
  const text = `장소 ${places.value.length}곳을 찾았어요.`
  return missing.value ? `${text} 이 중 ${missing.value}곳은 지도에서 찾지 못했어요.` : text
})
/** 이대로 등록할 수 없는 이유. 할 수 있으면 빈 문자열 */
const pickProblem = computed(() => {
  if (chosen.value.length < 2) return '코스를 등록하려면 출발지와 도착지가 될 장소를 2곳 이상 골라 주세요.'
  if (chosen.value.length > MAX_COURSE_PLACES) return `한 코스에는 ${MAX_COURSE_PLACES}곳까지 담을 수 있어요. 몇 곳을 빼 주세요.`
  return ''
})

/** 등록하면 이 장소가 맡을 자리 */
function roleOf(index) {
  const at = chosen.value.indexOf(index)
  if (at < 0) return ''
  if (at === 0) return '출발지'
  return at === chosen.value.length - 1 ? '도착지' : `경유지 ${at}`
}

async function find() {
  if (loading.value) return
  error.value = null
  localError.value = ''
  if (!youtubeId(link.value)) {
    localError.value = '유튜브 영상 링크를 넣어 주세요. 예: https://youtu.be/…'
    return
  }
  const ctrl = new AbortController()
  controller = ctrl
  loading.value = true
  result.value = null
  picks.value = []
  try {
    const found = await findVideoPlaces(link.value.trim(), { signal: ctrl.signal })
    result.value = found
    picks.value = defaultPicks(found?.places ?? [])
    await nextTick()
    resultTitle.value?.focus()
  } catch (e) {
    if (!isCanceled(e)) error.value = e
  } finally {
    loading.value = false
  }
}

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <section class="video" aria-labelledby="video-places-title">
    <h2 id="video-places-title" class="video__title">유튜브 영상으로 {{ canRegister ? '만들기' : '장소 찾기' }}</h2>
    <p :id="hintId" class="video__hint">
      여행 영상 링크를 넣으면 영상에 나온 장소를 찾아 {{ canRegister ? '코스로 만들어' : '' }} 드려요. 긴 영상은 앞 20분까지 봐요.
    </p>

    <form class="video__form" novalidate @submit.prevent="find">
      <label :for="inputId" class="video__label">유튜브 링크</label>
      <div class="video__row">
        <input
          :id="inputId"
          v-model="link"
          type="url"
          inputmode="url"
          class="input video__input"
          placeholder="https://youtu.be/…"
          autocomplete="off"
          maxlength="500"
          :aria-invalid="localError ? 'true' : undefined"
          :aria-describedby="localError ? `${errorId} ${hintId}` : hintId"
        />
        <BaseButton type="submit" :loading="loading" :disabled="registering">장소 뽑기</BaseButton>
      </div>
    </form>

    <ErrorNotice v-if="localError" :id="errorId" class="video__error" :message="localError" />
    <ErrorNotice v-else-if="error" class="video__error" :error="error" />
    <p class="video__status" role="status">
      {{ loading ? '영상을 보고 있어요. 1분 넘게 걸릴 수 있어요.' : '' }}
    </p>

    <div v-if="result" class="found">
      <h3 ref="resultTitle" class="found__title" tabindex="-1">{{ result.title || '영상에 나온 장소' }}</h3>
      <p class="found__note">{{ summary }}</p>
      <template v-if="places.length">
        <p class="found__note">AI가 영상을 보고 뽑아서 틀릴 수 있어요. 잘못 뽑힌 곳은 체크를 풀어 주세요.</p>
        <ol class="places">
          <li v-for="(p, i) in places" :key="i" class="place">
            <label class="place__pick">
              <input v-model="picks" type="checkbox" class="place__check" :value="i" :disabled="!p.place || registering" />
              <span class="place__text">
                <span class="place__name">{{ p.place ? p.place.placeName : p.name }}</span>
                <span v-if="canRegister && roleOf(i)" class="place__role">{{ roleOf(i) }}</span>
                <span class="place__detail">{{ p.place ? p.place.address : '지도에서 찾지 못했어요.' }}</span>
                <span v-if="p.place && p.place.placeName !== p.name" class="place__detail">영상 속 이름: {{ p.name }}</span>
              </span>
            </label>
            <div class="place__side">
              <a
                v-if="clock(p.seconds)"
                class="place__scene"
                :href="sceneUrl(result.videoId, p.seconds)"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="`${p.name} 나오는 장면 ${clock(p.seconds)}, 유튜브 새 창`"
              >
                영상 {{ clock(p.seconds) }}
              </a>
              <BaseButton
                v-if="!p.place"
                size="sm"
                variant="ghost"
                :aria-label="`${p.name} 직접 찾기`"
                @click="emit('search', p.name)"
              >
                직접 찾기
              </BaseButton>
            </div>
          </li>
        </ol>

        <ErrorNotice v-if="registerError && !registering" :error="registerError" />
        <div class="found__actions">
          <BaseButton
            v-if="canRegister"
            :loading="registering"
            :disabled="!!pickProblem"
            :aria-describedby="pickHintId"
            @click="emit('register', { title: result.title, places: chosenPlaces })"
          >
            {{ chosen.length }}곳으로 코스 등록
          </BaseButton>
          <BaseButton
            :variant="canRegister ? 'ghost' : 'primary'"
            :disabled="!chosen.length || registering"
            @click="emit('add', chosenPlaces)"
          >
            경유지에{{ canRegister ? '만' : '' }} 넣기
          </BaseButton>
        </div>
        <p v-if="canRegister" :id="pickHintId" class="found__note">
          {{ pickProblem || '첫 장소는 출발지, 마지막 장소는 도착지가 돼요. 등록한 뒤에도 고칠 수 있어요.' }}
        </p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.video {
  padding: 20px;
  border-radius: var(--r-xl);
  background: var(--c-sage);
}

.video__title {
  font-size: 21px;
}

.video__hint,
.video__status,
.found__note {
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.video__hint {
  margin-top: 6px;
}

.video__form {
  margin-top: 14px;
}

.video__label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--fs-sub);
  font-weight: 700;
}

.video__row,
.found__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 버튼만 다음 줄에 혼자 남지 않게 한다. 크게 확대해 정말 좁으면 버튼이 아래로 내려가 그 줄을 채운다 */
.video__input {
  flex: 1000 1 100px;
  min-width: 0;
  min-height: 48px;
}

.video__row .btn {
  flex: 1 0 auto;
}

.video__error,
.video__status {
  margin-top: 12px;
}
.video__status:empty {
  margin-top: 0;
}

.found {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.found__title {
  font-size: 17px;
  overflow-wrap: anywhere;
}

.found__actions {
  margin-top: 4px;
}

.places {
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.place {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  padding: 10px 14px;
  border-radius: var(--r-md);
  background: var(--c-white);
}

.place__pick {
  flex: 1 1 200px;
  min-width: 0;
  min-height: var(--tap);
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}

.place__check {
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  margin: 0;
  accent-color: var(--c-pine);
}

.place__text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.place__name {
  font-weight: 700;
}

.place__role {
  margin-left: 8px;
  font-size: var(--fs-small);
  font-weight: 700;
  color: var(--c-pine);
}

.place__detail {
  display: block;
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.place__side {
  display: flex;
  align-items: center;
  gap: 8px;
}

.place__scene {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  font-size: var(--fs-small);
}

@media (max-width: 640px) {
  .video {
    padding: 16px;
  }
}
</style>
