<script setup>
// TMAP 장소 검색 패널. 고른 장소를 어디에 넣을지(출발지, 도착지, 경유지)를 패널 안에서 정한다.
// - 버튼(또는 Enter)으로 검색한다. 새 검색은 이전 요청을 끊고, 늦게 온 응답은 버린다.
// - 20개씩 받고 "더 보기"로 다음 쪽을 붙인다.
import { computed, onBeforeUnmount, ref, useId } from 'vue'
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

let seq = 0
let controller = null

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

async function fetchPage(word, nextPage) {
  abortPending()
  const id = seq
  const ctrl = new AbortController()
  controller = ctrl
  try {
    const data = await searchTmapPlaces({ keyword: word, page: nextPage }, { signal: ctrl.signal })
    if (id !== seq) return
    const content = Array.isArray(data?.content) ? data.content : []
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
  loading.value = true
  loadingMore.value = false
  fetchPage(word, 1)
}

function more() {
  if (!hasMore.value || loading.value) return
  loadingMore.value = true
  fetchPage(searchedKeyword.value, page.value + 1)
}

function pick(place) {
  if (pickDisabled.value) return
  emit('pick', place, props.target)
}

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

    <form class="search__form" role="search" @submit.prevent="search">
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
        <BaseButton type="submit" :loading="loading">찾기</BaseButton>
      </div>
    </form>

    <ErrorNotice v-if="errorText" :id="errorId" class="search__error" :message="errorText" />

    <p v-if="pickDisabled" class="search__hint">경유지는 {{ MAX_STOPS }}곳까지 넣을 수 있어요. 하나를 빼면 더 넣을 수 있어요.</p>

    <p :id="resultId" class="search__count" role="status">{{ resultText }}</p>

    <ul v-if="items.length" class="results" :aria-labelledby="resultId" :aria-busy="loading ? 'true' : undefined">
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
          @click="pick(p)"
        >
          {{ targetLabel }}
        </BaseButton>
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

.search__input {
  flex: 1 1 200px;
  min-width: 0;
  min-height: 48px;
  border: 0;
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
  font-size: var(--fs-sub);
  color: var(--c-muted);
}
.search__count:empty {
  margin-top: 0;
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
