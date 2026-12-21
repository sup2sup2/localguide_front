<script setup>
// 시/도 → 시/군/구 2단계 선택. 값은 부모가 가지고, 바뀌면 change 이벤트 하나로 알린다.
// - change: 사용자가 고른 새 값 { sidoCode, sigunguCode } (시/도를 바꾸면 시/군/구는 비운다)
// - invalid: 받은 코드가 목록에 없을 때 바로잡은 값 { sidoCode, sigunguCode }
// - names: 고른 지역 이름 { sidoName, sigunguName } (목록을 받기 전에는 빈 문자열)
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { loadSido, loadSigungu } from './regionCache'

const props = defineProps({
  sidoCode: { type: String, default: '' },
  sigunguCode: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['change', 'invalid', 'names'])

const uid = useId()
const sidoId = `region-sido-${uid}`
const sigunguId = `region-sigungu-${uid}`

const sidoList = ref([])
const sidoLoading = ref(false)
const sidoLoaded = ref(false)
const sidoError = ref(null)

const sigunguList = ref([])
const sigunguLoading = ref(false)
const sigunguLoadedFor = ref('')
const sigunguError = ref(null)

let alive = true
let sidoSeq = 0
let sigunguSeq = 0

async function fetchSido() {
  const seq = ++sidoSeq
  sidoLoading.value = true
  try {
    const list = await loadSido()
    if (!alive || seq !== sidoSeq) return
    sidoList.value = list
    sidoLoaded.value = true
    sidoError.value = null
  } catch (e) {
    if (alive && seq === sidoSeq) sidoError.value = e
  } finally {
    if (alive && seq === sidoSeq) sidoLoading.value = false
  }
}

async function fetchSigungu(code) {
  const seq = ++sigunguSeq
  sigunguList.value = []
  sigunguLoadedFor.value = ''
  sigunguError.value = null
  if (!code) {
    sigunguLoading.value = false
    return
  }
  sigunguLoading.value = true
  try {
    const list = await loadSigungu(code)
    if (!alive || seq !== sigunguSeq) return
    sigunguList.value = list
    sigunguLoadedFor.value = code
  } catch (e) {
    if (alive && seq === sigunguSeq) sigunguError.value = e
  } finally {
    if (alive && seq === sigunguSeq) sigunguLoading.value = false
  }
}

function retry() {
  if (sidoError.value) fetchSido()
  if (sigunguError.value) fetchSigungu(props.sidoCode)
}

watch(
  () => props.sidoCode,
  (code) => fetchSigungu(code),
)

onMounted(() => {
  fetchSido()
  fetchSigungu(props.sidoCode)
})

onBeforeUnmount(() => {
  alive = false
})

const sidoName = computed(() => sidoList.value.find((s) => s.sidoCode === props.sidoCode)?.sidoName || '')
const sigunguName = computed(() => {
  if (sigunguLoadedFor.value !== props.sidoCode) return ''
  return sigunguList.value.find((g) => g.sigunguCode === props.sigunguCode)?.sigunguName || ''
})

watch([sidoName, sigunguName], ([s, g]) => emit('names', { sidoName: s, sigunguName: g }), { immediate: true })

// 목록에 없는 코드는 바로잡는다(지원하지 않는 지역, 손으로 고친 주소 등)
watch(
  [sidoLoaded, sigunguLoadedFor, () => props.sidoCode, () => props.sigunguCode],
  () => {
    if (sidoLoaded.value && props.sidoCode && !sidoList.value.some((s) => s.sidoCode === props.sidoCode)) {
      emit('invalid', { sidoCode: '', sigunguCode: '' })
      return
    }
    if (
      props.sigunguCode &&
      sigunguLoadedFor.value &&
      sigunguLoadedFor.value === props.sidoCode &&
      !sigunguList.value.some((g) => g.sigunguCode === props.sigunguCode)
    ) {
      emit('invalid', { sidoCode: props.sidoCode, sigunguCode: '' })
    }
  },
)

function onSidoChange(e) {
  emit('change', { sidoCode: e.target.value, sigunguCode: '' })
}

function onSigunguChange(e) {
  emit('change', { sidoCode: props.sidoCode, sigunguCode: e.target.value })
}

const sidoPlaceholder = computed(() => {
  if (sidoLoading.value && !sidoLoaded.value) return '불러오는 중'
  return '전국'
})

const sigunguPlaceholder = computed(() => {
  if (!props.sidoCode) return '시/군/구'
  if (sigunguLoading.value) return '불러오는 중'
  return '시/군/구 전체'
})

// 목록을 받기 전에도 고른 값이 사라져 보이지 않게, 받은 코드를 임시 항목으로 둔다
const showSidoPending = computed(
  () => !!props.sidoCode && !sidoList.value.some((s) => s.sidoCode === props.sidoCode),
)
const showSigunguPending = computed(
  () => !!props.sigunguCode && !sigunguList.value.some((g) => g.sigunguCode === props.sigunguCode),
)
</script>

<template>
  <div class="region-select">
    <label :for="sidoId" class="sr-only">시/도</label>
    <select
      :id="sidoId"
      class="region-select__control"
      :value="sidoCode"
      :disabled="disabled"
      @change="onSidoChange"
    >
      <option value="">{{ sidoPlaceholder }}</option>
      <option v-if="showSidoPending" :value="sidoCode">선택한 시/도</option>
      <option v-for="s in sidoList" :key="s.sidoCode" :value="s.sidoCode">{{ s.sidoName }}</option>
    </select>

    <label :for="sigunguId" class="sr-only">시/군/구</label>
    <select
      :id="sigunguId"
      class="region-select__control"
      :value="sigunguCode"
      :disabled="disabled || !sidoCode"
      @change="onSigunguChange"
    >
      <option value="">{{ sigunguPlaceholder }}</option>
      <option v-if="showSigunguPending" :value="sigunguCode">선택한 시/군/구</option>
      <option v-for="g in sigunguList" :key="g.sigunguCode" :value="g.sigunguCode">{{ g.sigunguName }}</option>
    </select>

    <p v-if="sidoError || sigunguError" class="region-select__error" role="alert">
      지역 목록을 불러오지 못했어요.
      <button type="button" class="region-select__retry" @click="retry">다시 불러오기</button>
    </p>
  </div>
</template>

<style scoped>
.region-select {
  display: contents;
}

.region-select__control {
  flex: 1 1 130px;
  min-width: 0;
  min-height: 52px;
  padding: 0 12px;
  /* 6안 원본은 테두리가 없지만 경계 대비 3:1을 위해 넣는다(SearchForm 입력칸과 같은 색, 흰 3.79:1, sage 3.37:1) */
  border: 1px solid var(--c-field-border);
  border-radius: var(--r-md);
  background: var(--c-white);
  color: var(--c-ink);
  font-weight: 700;
}

.region-select__control:disabled {
  color: var(--c-muted);
  font-weight: 500;
  cursor: not-allowed;
}

.region-select__error {
  flex: 1 1 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  font-size: var(--fs-sub);
  color: var(--c-error);
}

.region-select__retry {
  min-height: var(--tap);
  padding: 0 12px;
  border: 1px solid var(--c-pine);
  border-radius: var(--r-sm);
  background: var(--c-white);
  color: var(--c-pine);
  font-weight: 700;
}
</style>
