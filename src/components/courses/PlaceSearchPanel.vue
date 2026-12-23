<script setup>
// TMAP 장소 검색 패널. 고른 장소를 어디에 넣을지(출발지, 도착지, 경유지)를 패널 안에서 정한다.
// - 버튼(또는 Enter)으로 검색한다. 새 검색은 이전 요청을 끊고, 늦게 온 응답은 버린다.
// - 20개씩 받고 "더 보기"로 다음 쪽을 붙인다.
// - 새로 찾은 결과가 화면 아래에 가리면 결과가 보이게 옮긴다. 고른 뒤에는 이어서 고를 수 있게 그대로 둔다.
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { searchTmapPlaces } from '@/api/courses'
import { isCanceled } from '@/api/http'
import { messageOf } from '@/api/errors'
import BaseButton from '@/components/common/BaseButton.vue'
import ChipGroup from '@/components/common/ChipGroup.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import { MAX_STOPS, textLength } from './courseModel'

const KEYWORD_MAX = 100
const PAGE_MAX = 200

const props = defineProps({
  /** v-model:target 'departure' | 'arrival' | 'stop' */
  target: { type: String, default: 'stop' },
  /** 경유지가 가득 찼는지 */
  stopsFull: { type: Boolean, default: false },
  /** 넣을 곳 [{ value, label }]. 하나뿐이면 고르는 칩을 숨긴다. 주지 않으면 코스 편집용 세 곳 */
  targets: { type: Array, default: null },
  /** 마지막으로 고른 장소를 넣은 결과 { text, error }. 누른 줄에 보인다. 읽어 주는 알림은 부모가 맡는다 */
  feedback: { type: Object, default: null },
})

const emit = defineEmits(['update:target', 'pick'])

const TARGETS = [
  { value: 'departure', label: '출발지로' },
  { value: 'arrival', label: '도착지로' },
  { value: 'stop', label: '경유지에 추가' },
]

const uid = useId()
const inputId = `place-search-${uid}`
const errorId = `place-search-error-${uid}`
const resultId = `place-search-result-${uid}`

const input = ref(null)
const keyword = ref('')
const searchedKeyword = ref('')
const items = ref([])
const page = ref(0)
const totalPages = ref(0)
const totalElements = ref(0)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref(null)
const localError = ref('')
const form = ref(null)
const countLine = ref(null)
const resultList = ref(null)
/** 결과 문구로 포커스를 옮기는 중인지. 포커스가 갈 때 읽히므로 알림으로 또 읽지 않게 한다 */
const focusingCount = ref(false)
/** 마지막으로 누른 줄(placeKey) */
const pickedKey = ref('')

let seq = 0
let controller = null
/** 찾는 중인 검색어 */
let searchingFor = ''

const targetOptions = computed(() => props.targets ?? TARGETS)
const targetLabel = computed(() => targetOptions.value.find((t) => t.value === props.target)?.label || '넣기')
const pickDisabled = computed(() => props.target === 'stop' && props.stopsFull)
const hasMore = computed(() => page.value > 0 && page.value < Math.min(totalPages.value, PAGE_MAX))
const errorText = computed(() => localError.value || (error.value ? messageOf(error.value) : ''))
const resultText = computed(() => {
  if (!searchedKeyword.value || loading.value) return ''
  if (!items.value.length) return `"${searchedKeyword.value}" 검색 결과가 없어요. 다른 이름으로 찾아 보세요.`
  return `"${searchedKeyword.value}" 검색 결과 ${totalElements.value}곳`
})

function abortPending() {
  seq += 1
  controller?.abort()
  controller = null
}

const matches = (query) => !!window.matchMedia?.(query).matches

/** 기다리는 동안 글자를 바꾸거나 다른 칸으로 갔는지. 그러면 화면도 포커스도 옮기지 않는다 */
function movedOn(word) {
  const el = document.activeElement
  return input.value?.value.trim() !== word || (!!el && el !== document.body && !form.value?.contains(el))
}

/** 첫 결과가 화면(자판이 가리지 않은 부분) 아래로 벗어났으면 결과 문구를 화면 위쪽으로 옮긴다 */
async function showResults() {
  await nextTick()
  const line = countLine.value
  if (!line) return
  const view = window.visualViewport
  const bottom = view ? view.offsetTop + view.height : window.innerHeight
  const hidden = line.parentElement.querySelector('.result').getBoundingClientRect().bottom > bottom
  // 입력칸에서 포커스가 빠져야 휴대폰의 자판이 내려간다
  if (focusingCount.value) line.focus({ preventScroll: true })
  if (hidden) {
    line.scrollIntoView?.({ block: 'start', behavior: matches('(prefers-reduced-motion: reduce)') ? 'auto' : 'smooth' })
  }
}

async function fetchPage(word, nextPage) {
  abortPending()
  const id = seq
  const ctrl = new AbortController()
  controller = ctrl
  let show = false
  try {
    const data = await searchTmapPlaces({ keyword: word, page: nextPage }, { signal: ctrl.signal })
    if (id !== seq) return
    const content = Array.isArray(data?.content) ? data.content : []
    if (nextPage === 1) {
      pickedKey.value = ''
      show = content.length > 0 && !movedOn(word)
      focusingCount.value = show && matches('(pointer: coarse)')
    }
    items.value = nextPage === 1 ? content : [...items.value, ...content]
    page.value = nextPage
    totalPages.value = data?.totalPages ?? 0
    totalElements.value = data?.totalElements ?? items.value.length
    searchedKeyword.value = word
    error.value = null
  } catch (e) {
    if (id !== seq || isCanceled(e)) return
    error.value = e
  } finally {
    if (id === seq) {
      loading.value = false
      loadingMore.value = false
      controller = null
    }
  }
  if (show) showResults()
}

function search() {
  const word = keyword.value.trim()
  localError.value = ''
  error.value = null
  if (!word) {
    localError.value = '찾을 장소 이름을 입력해 주세요.'
    return
  }
  if (textLength(word) > KEYWORD_MAX) {
    localError.value = messageOf('KEYWORD_TOO_LONG')
    return
  }
  if (loading.value && word === searchingFor) return // 이미 찾고 있다. 하루에 찾을 수 있는 횟수가 정해져 있다
  searchingFor = word
  loading.value = true
  loadingMore.value = false
  fetchPage(word, 1)
}

function more() {
  if (!hasMore.value || loading.value) return
  loadingMore.value = true
  fetchPage(searchedKeyword.value, page.value + 1)
}

function pick(place, key) {
  if (pickDisabled.value) return
  pickedKey.value = key
  emit('pick', place, props.target)
}

// 화면 아래쪽의 결과를 누르거나, 위의 코스 순서가 늘어나 밀리면 안내가 화면 밖에 생긴다. 안 보일 때만 조금 옮긴다
watch(
  () => props.feedback,
  () => resultList.value?.querySelector('.result__note')?.scrollIntoView?.({ block: 'nearest' }),
  { flush: 'post' },
)

function placeKey(p, i) {
  return `${p.externalPlaceId}-${i}`
}

function focus() {
  input.value?.focus()
}

/** 밖에서 받은 이름으로 바로 찾는다. */
function searchFor(word) {
  keyword.value = word
  focus()
  search()
}

onBeforeUnmount(abortPending)

defineExpose({ focus, searchFor })
</script>

<template>
  <section class="search" aria-labelledby="place-search-title">
    <h2 id="place-search-title" class="search__title">장소 찾기</h2>

    <div v-if="targetOptions.length > 1" class="search__target">
      <p class="search__target-label" aria-hidden="true">고른 장소를 넣을 곳</p>
      <ChipGroup
        :model-value="target"
        :options="targetOptions"
        label="고른 장소를 넣을 곳"
        @update:model-value="emit('update:target', $event)"
      />
    </div>

    <form ref="form" class="search__form" role="search" @submit.prevent="search">
      <label :for="inputId" class="search__label">장소 이름이나 주소</label>
      <div class="search__row">
        <input
          :id="inputId"
          ref="input"
          v-model="keyword"
          type="search"
          class="input search__input"
          placeholder="예: 백사실계곡, 부암동 카페"
          autocomplete="off"
          :aria-invalid="errorText ? 'true' : undefined"
          :aria-describedby="errorText ? errorId : undefined"
        />
        <!-- 끄면 포커스가 빠지고, 찾는 동안 다른 이름으로 바꿔 Enter를 눌러도 찾지 않는다 -->
        <BaseButton type="submit" :aria-busy="loading ? 'true' : undefined">{{ loading ? '찾는 중' : '찾기' }}</BaseButton>
      </div>
    </form>

    <ErrorNotice v-if="errorText" :id="errorId" class="search__error" :message="errorText" />

    <p v-if="pickDisabled" class="search__hint">경유지는 {{ MAX_STOPS }}곳까지 넣을 수 있어요. 하나를 빼면 더 넣을 수 있어요.</p>

    <p
      :id="resultId"
      ref="countLine"
      class="search__count"
      role="status"
      :aria-live="focusingCount ? 'off' : undefined"
      tabindex="-1"
    >
      {{ resultText }}
    </p>

    <ul
      v-if="items.length"
      ref="resultList"
      class="results"
      :aria-labelledby="resultId"
      :aria-busy="loading ? 'true' : undefined"
    >
      <li v-for="(p, i) in items" :key="placeKey(p, i)" class="result">
        <div class="result__text">
          <p class="result__name">{{ p.placeName }}</p>
          <p v-if="p.address" class="result__address">{{ p.address }}</p>
        </div>
        <BaseButton
          size="sm"
          variant="secondary"
          :disabled="pickDisabled"
          :aria-label="`${p.placeName} ${targetLabel}`"
          @click="pick(p, placeKey(p, i))"
        >
          {{ targetLabel }}
        </BaseButton>
        <p v-if="feedback && pickedKey === placeKey(p, i)" :class="['result__note', { 'is-error': feedback.error }]">
          {{ feedback.text }}
        </p>
      </li>
    </ul>

    <div v-if="hasMore" class="search__more">
      <BaseButton variant="secondary" pill :loading="loadingMore" @click="more">결과 더 보기</BaseButton>
    </div>
  </section>
</template>

<style scoped>
.search {
  padding: 20px;
  border-radius: var(--r-xl);
  background: var(--c-sage);
}

.search__title {
  font-size: 21px;
}

.search__target {
  margin-top: 12px;
}

.search__target-label,
.search__label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--fs-sub);
  font-weight: 700;
}

.search__form {
  margin-top: 14px;
}

.search__row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 버튼만 다음 줄에 혼자 남지 않게 한다. 크게 확대해 정말 좁으면 버튼이 아래로 내려가 그 줄을 채운다 */
.search__input {
  flex: 1000 1 100px;
  min-width: 0;
  min-height: 48px;
}

.search__row .btn {
  flex: 1 0 auto;
  min-width: 92px; /* "찾는 중"으로 바뀌어도 폭이 그대로다 */
}

.search__error {
  margin-top: 12px;
}

.search__hint {
  margin-top: 12px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.search__count {
  margin-top: 12px;
  scroll-margin-top: 16px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}
.search__count:empty {
  margin-top: 0;
}
.search__count:focus {
  outline: none;
}
.search__count:focus-visible {
  outline: 3px solid var(--c-mustard);
}

.results {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.result {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 12px 14px;
  border-radius: var(--r-md);
  background: var(--c-white);
}

.result__text {
  flex: 1 1 180px;
  min-width: 0;
}

.result__name {
  font-weight: 700;
}

.result__address {
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.result__note {
  flex: 1 0 100%;
  scroll-margin: 16px;
  font-size: var(--fs-sub);
  font-weight: 700;
  color: var(--c-pine);
}
.result__note.is-error {
  color: var(--c-error);
}

.search__more {
  margin-top: 14px;
  display: flex;
  justify-content: center;
}

@media (max-width: 640px) {
  .search {
    padding: 16px;
  }
}
</style>
