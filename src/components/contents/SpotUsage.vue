<script setup>
// 이용 정보: 축제 기간, 주소, 유형마다 다른 관광공사 이용 정보, 전화, 홈페이지. 없는 항목은 줄을 만들지 않는다.
import { computed, reactive, watch } from 'vue'
import { formatDate, parseLocalDateTime, seoulNow } from '@/utils/format'
import { extractFirstUrl, stripHtml } from '@/utils/text'
import { phoneParts } from './phone'

const props = defineProps({
  /** TourSpot */
  spot: { type: Object, required: true },
})

/** 이보다 길거나 줄이 많은 값은 접어 둔다 */
const LONG_TEXT = 120
const LONG_LINES = 4

/** 걸 수 있는 번호가 있으면 번호와 글자로 나눈 목록, 없으면 null */
function phonesIn(text) {
  const parts = phoneParts(text)
  return parts.some((part) => part.href) ? parts : null
}

const period = computed(() => {
  const { startDate, endDate } = props.spot.usage || {}
  const start = parseLocalDateTime(startDate)
  const end = parseLocalDateTime(endDate)
  if (!start || !end) return null
  const today = seoulNow()
  today.setHours(0, 0, 0, 0)
  const state = today < start ? '예정' : today > end ? '끝났어요' : '진행 중'
  const dates = startDate === endDate ? formatDate(start) : `${formatDate(start)} ~ ${formatDate(end)}`
  return { label: '기간', value: dates, state, over: today > end }
})

const rows = computed(() => {
  const { spot } = props
  const list = period.value ? [period.value] : []
  const address = [stripHtml(spot.addr1), stripHtml(spot.addr2)].filter(Boolean).join(' ')
  if (address) list.push({ label: '주소', value: address })
  for (const { label, value } of spot.usage?.items || []) {
    const long = value.length > LONG_TEXT || value.split('\n').length > LONG_LINES
    list.push({ label, value, long, phones: label === '문의' ? phonesIn(value) : null })
  }
  const tel = stripHtml(spot.tel)
  // 문의 줄에 같은 번호가 있으면 되풀이하지 않는다
  if (tel && !list.some((row) => row.label === '문의' && row.value.includes(tel))) {
    list.push({ label: '전화', value: tel, phones: phonesIn(tel) })
  }
  const homepage = extractFirstUrl(spot.homepage)
  if (homepage) {
    const text = homepage.replace(/^https?:\/\//i, '').replace(/\/$/, '')
    list.push({ label: '홈페이지', value: text, href: homepage, external: true })
  }
  return list
})

/** 펼친 줄의 이름 */
const opened = reactive(new Set())
watch(
  () => props.spot.spotId,
  () => opened.clear(),
)
function toggle(label) {
  if (!opened.delete(label)) opened.add(label)
}
</script>

<template>
  <section v-if="rows.length" aria-labelledby="usage-title">
    <h2 id="usage-title" class="usage__title">이용 정보</h2>
    <dl class="usage">
      <div v-for="row in rows" :key="row.label" class="usage__row">
        <dt>{{ row.label }}</dt>
        <dd>
          <a v-if="row.external" :href="row.href" target="_blank" rel="noopener noreferrer" class="usage__link">
            {{ row.value }}<span class="sr-only"> (새 창)</span>
          </a>
          <span v-else-if="row.phones" class="usage__value">
            <template v-for="(part, i) in row.phones" :key="i">
              <a v-if="part.href" :href="part.href" class="usage__link">{{ part.text }}</a>
              <template v-else>{{ part.text }}</template>
            </template>
          </span>
          <span v-else :class="['usage__value', { 'usage__value--closed': row.long && !opened.has(row.label) }]">{{
            row.value
          }}</span>
          <span v-if="row.state" :class="['usage__state', { 'usage__state--over': row.over }]">{{ row.state }}</span>
          <button
            v-if="row.long"
            type="button"
            class="usage__more"
            :aria-expanded="opened.has(row.label)"
            @click="toggle(row.label)"
          >
            <span class="sr-only">{{ row.label }} </span>{{ opened.has(row.label) ? '접기' : '더 보기' }}
          </button>
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.usage__title {
  font-size: 26px;
}

/* 사실 정보라 바탕을 깐 상자 하나로 묶는다 */
.usage {
  margin: 14px 0 0;
  padding: 14px 20px;
  border-radius: var(--r-lg);
  background: var(--c-sage);
}

.usage__row {
  display: grid;
  grid-template-columns: 5.5em minmax(0, 1fr);
  gap: 4px 12px;
  padding-block: 7px;
}

.usage__row dt {
  padding-top: 1px;
  color: var(--c-muted);
  font-size: var(--fs-sub);
}

.usage__row dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.usage__value {
  white-space: pre-line;
  margin-right: 8px;
}

.usage__value--closed {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
}

.usage__link {
  display: inline-block;
  padding-block: 7px;
  margin-block: -7px;
}

.usage__state {
  display: inline-block;
  padding: 1px 10px;
  border-radius: var(--r-pill);
  background: var(--c-pine);
  color: var(--c-white);
  font-size: var(--fs-small);
}

.usage__state--over {
  background: var(--c-white);
  color: var(--c-muted);
}

.usage__more {
  display: block;
  min-height: var(--tap);
  margin-bottom: -7px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--c-pine);
  font: inherit;
  font-size: var(--fs-sub);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
</style>
