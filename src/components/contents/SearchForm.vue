<script setup>
// 동네(시/도 → 시/군/구) + 키워드 검색 폼. sage 바탕 위에 흰 입력(원본 6안 히어로 폼).
// 지역 값은 부모가 가진다. 키워드는 제출할 때 submit 이벤트로, 지역을 바꿀 때 region-change에 함께 넘긴다
// (바꾸는 순간 새로 찾는 화면에서 쓰던 검색어가 빠지지 않게).
import { ref, useId, watch } from 'vue'
import RegionSelect from './RegionSelect.vue'
import { KEYWORD_MAX, clipKeyword } from './exploreQuery'

const props = defineProps({
  sidoCode: { type: String, default: '' },
  sigunguCode: { type: String, default: '' },
  /** 입력칸에 채워 둘 키워드(쿼리와 맞출 때) */
  keyword: { type: String, default: '' },
  /** 검색 영역 이름 */
  label: { type: String, default: '동네와 키워드로 찾기' },
})

const emit = defineEmits(['region-change', 'region-invalid', 'region-names', 'submit'])

const kwId = `search-keyword-${useId()}`
const kw = ref(props.keyword)

watch(
  () => props.keyword,
  (v) => {
    kw.value = v
  },
)

/** 적용된 검색어로 칸을 되돌린다. keyword가 그대로면 watch가 돌지 않아 쓰다 만 글자가 남는다 */
function fill(keyword) {
  kw.value = keyword
}
defineExpose({ fill })

function onSubmit() {
  // maxlength는 UTF-16 단위라 코드 포인트 기준 100자보다 짧거나 같다. 제출할 때 한 번 더 코드 포인트로 맞춘다.
  emit('submit', { keyword: clipKeyword(kw.value) })
}
</script>

<template>
  <form role="search" class="search-form" :aria-label="label" novalidate @submit.prevent="onSubmit">
    <RegionSelect
      :sido-code="sidoCode"
      :sigungu-code="sigunguCode"
      @change="emit('region-change', { ...$event, keyword: clipKeyword(kw) })"
      @invalid="emit('region-invalid', $event)"
      @names="emit('region-names', $event)"
    />
    <label :for="kwId" class="sr-only">키워드</label>
    <div class="search-form__row">
      <input
        :id="kwId"
        v-model="kw"
        class="search-form__input"
        type="search"
        :maxlength="KEYWORD_MAX"
        placeholder="골목, 가게 이름, 주소"
        enterkeyhint="search"
        autocomplete="off"
      />
      <button type="submit" class="search-form__submit">찾기</button>
    </div>
  </form>
</template>

<style scoped>
.search-form {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-width: 640px;
}

/* 버튼만 다음 줄에 혼자 남지 않게 입력칸과 한 묶음으로 둔다 */
.search-form__row {
  flex: 1 1 310px;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 크게 확대해 정말 좁으면 버튼이 아래로 내려가 그 줄을 채운다 */
.search-form__input {
  flex: 1000 1 100px;
  min-width: 0;
  min-height: 52px;
  padding: 0 16px;
  /* 6안 원본은 테두리가 없지만 sage 바탕 위 흰 칸의 경계 대비가 1.12:1이라 접근성(비텍스트 대비 3:1)을 위해 넣는다.
     #76877f: 흰 바탕 3.79:1, sage 바탕 3.37:1 */
  border: 1px solid var(--c-field-border);
  border-radius: var(--r-md);
  background: var(--c-white);
  color: var(--c-ink);
  font-size: 16px;
}

.search-form__input::placeholder {
  color: var(--c-muted);
}

.search-form__submit {
  flex: 1 0 auto;
  min-height: 52px;
  padding: 0 26px;
  border: 0;
  border-radius: var(--r-md);
  background: var(--c-pine);
  color: var(--c-white);
  font-weight: 700;
}

.search-form__submit:hover {
  background: var(--c-pine-dark);
}
</style>
