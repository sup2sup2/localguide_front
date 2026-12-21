<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getTourSpot } from '@/api/tourSpots'
import { contentTypeName } from '@/utils/contentTypes'
import { extractFirstUrl, stripHtml } from '@/utils/text'
import BaseButton from '@/components/common/BaseButton.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import MapView from '@/components/map/MapView.vue'
import { isValidLatLng } from '@/components/map/geo'
import { useLoader } from '@/components/mypage/useLoader'

const props = defineProps({
  spotId: { type: String, required: true },
})

const router = useRouter()

// 응답이 어느 장소의 것인지 함께 보관한다(주소의 spotId가 바뀌는 경우)
const loader = useLoader(async () => {
  const id = props.spotId
  return { id, spot: await getTourSpot(id) }
})

const spot = computed(() => {
  const d = loader.data.value
  return d && d.id === props.spotId ? d.spot : null
})
const error = computed(() => loader.error.value)
// 없는 장소(404)와 형식이 틀린 주소(400)는 "찾는 장소가 없어요"로 안내한다
const notFound = computed(() => {
  const e = error.value
  if (!e) return false
  return e.code === 'PLACE_NOT_FOUND' || e.code === 'NOT_FOUND' || e.status === 404 || e.code === 'INVALID_REQUEST'
})

watch(() => props.spotId, () => loader.load(), { immediate: true })

const meta = computed(() => {
  const s = spot.value
  if (!s) return ''
  return [contentTypeName(s.contentTypeId), s.regionName].filter(Boolean).join(', ')
})

const imageFailed = ref(false)
const imageUrl = computed(() => {
  const url = spot.value?.firstImage
  if (imageFailed.value) return ''
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : ''
})
watch(
  () => spot.value?.firstImage,
  () => {
    imageFailed.value = false
  },
)

const overviewParagraphs = computed(() => {
  const text = stripHtml(spot.value?.overview)
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
})

const address = computed(() => {
  const s = spot.value
  if (!s) return ''
  return [stripHtml(s.addr1), stripHtml(s.addr2)].filter(Boolean).join(' ')
})

const telText = computed(() => stripHtml(spot.value?.tel))
// 첫 번호만 링크로 만든다. "(02)123-4567"처럼 괄호 안 지역번호도 살리고, 숫자와 맨 앞 +만 남긴다.
// 쉼표·슬래시·물결 등으로 이어진 다음 번호, 번호 뒤 "(내선 2)" 같은 글은 포함하지 않는다.
const telHref = computed(() => {
  const m = /\+?\(?\d[\d\s().-]*\d/.exec(telText.value)
  if (!m) return ''
  const digits = m[0].replace(/\D/g, '')
  if (digits.length < 3) return ''
  return `tel:${m[0].startsWith('+') ? '+' : ''}${digits}`
})

const homepageUrl = computed(() => extractFirstUrl(spot.value?.homepage))
const homepageText = computed(() => {
  const url = homepageUrl.value
  if (!url) return ''
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '')
})

const hasInfo = computed(() => !!(address.value || telText.value || homepageUrl.value))

const marker = computed(() => {
  const s = spot.value
  if (!s || !isValidLatLng(s.mapy, s.mapx)) return null
  return { lat: s.mapy, lng: s.mapx, title: s.title }
})
const markers = computed(() => (marker.value ? [marker.value] : []))

const courseLink = computed(() => ({ path: '/courses/new', query: { spotId: props.spotId } }))

function goBack() {
  if (typeof window !== 'undefined' && window.history.state?.back) router.back()
  else router.push('/explore')
}

// 탭 제목을 장소 이름으로 맞춘다(라우터가 이동 때 넣는 기본 제목을 덮어쓴다)
watch(
  [spot, notFound],
  ([s, nf]) => {
    if (s?.title) document.title = `${s.title} | Masil`
    else if (nf) document.title = '찾는 장소가 없어요 | Masil'
  },
  { immediate: true },
)
</script>

<template>
  <div class="container page place" :aria-busy="loader.loading.value ? 'true' : undefined">
    <template v-if="notFound">
      <div class="place__missing">
        <h1 class="place__title">찾는 장소가 없어요</h1>
        <p class="place__missing-desc">주소가 바뀌었거나 더 이상 보여 주지 않는 장소예요. 둘러보기에서 다시 골라 주세요.</p>
        <BaseButton class="place__missing-action" to="/explore">둘러보기로 가기</BaseButton>
      </div>
    </template>

    <template v-else-if="error">
      <h1 class="sr-only">관광지 정보</h1>
      <ErrorNotice :error="error" retry :retrying="loader.loading.value" @retry="loader.load" />
      <div class="place__actions place__actions--inline">
        <BaseButton variant="secondary" @click="goBack">목록으로</BaseButton>
      </div>
    </template>

    <template v-else-if="!spot">
      <h1 class="sr-only">관광지 정보</h1>
      <LoadingBlock :lines="5" label="관광지 정보를 불러오는 중" />
    </template>

    <article v-else class="place__article" aria-labelledby="place-title">
      <header class="place__head">
        <h1 id="place-title" class="place__title">{{ spot.title }}</h1>
        <p v-if="meta" class="place__meta">{{ meta }}</p>
      </header>

      <div class="place__layout">
        <div class="place__main">
          <div class="place__media" aria-hidden="true">
            <img
              v-if="imageUrl"
              class="place__img"
              :src="imageUrl"
              alt=""
              decoding="async"
              referrerpolicy="no-referrer"
              @error="imageFailed = true"
            />
          </div>

          <section class="place__section" aria-labelledby="place-overview-title">
            <h2 id="place-overview-title" class="place__h2">소개</h2>
            <p v-if="spot.overviewUnavailable && overviewParagraphs.length === 0" class="place__note">
              소개를 불러오지 못했어요. 잠시 뒤 다시 들어와 보세요.
            </p>
            <p v-else-if="overviewParagraphs.length === 0" class="place__note">아직 등록된 소개가 없어요.</p>
            <div v-else class="place__overview">
              <p v-for="(para, i) in overviewParagraphs" :key="i">{{ para }}</p>
            </div>
          </section>
        </div>

        <aside class="place__side" aria-label="장소 정보">
          <section v-if="hasInfo" class="place__section place__section--first" aria-labelledby="place-info-title">
            <h2 id="place-info-title" class="place__h2">정보</h2>
            <dl class="place__info">
              <div v-if="address" class="place__row">
                <dt>주소</dt>
                <dd>{{ address }}</dd>
              </div>
              <div v-if="telText" class="place__row">
                <dt>전화</dt>
                <dd>
                  <a v-if="telHref" :href="telHref" class="place__link">{{ telText }}</a>
                  <template v-else>{{ telText }}</template>
                </dd>
              </div>
              <div v-if="homepageUrl" class="place__row">
                <dt>홈페이지</dt>
                <dd>
                  <a :href="homepageUrl" target="_blank" rel="noopener noreferrer" class="place__link">
                    {{ homepageText }}<span class="sr-only"> (새 창)</span>
                  </a>
                </dd>
              </div>
            </dl>
          </section>

          <section v-if="marker" class="place__section" aria-labelledby="place-map-title">
            <h2 id="place-map-title" class="place__h2">위치</h2>
            <MapView class="place__map" :markers="markers" :height="260" :label="`${spot.title} 위치 지도`" />
          </section>

          <div class="place__actions">
            <BaseButton :to="courseLink" block>이 장소로 코스 만들기</BaseButton>
            <BaseButton variant="secondary" block @click="goBack">목록으로</BaseButton>
          </div>
        </aside>
      </div>
    </article>
  </div>
</template>

<style scoped>
.place__title {
  font-size: clamp(28px, 4vw, 40px);
  line-height: 1.3;
  letter-spacing: -0.5px;
}

.place__meta {
  margin-top: 6px;
  color: var(--c-muted);
}

.place__layout {
  margin-top: 28px;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 32px 40px;
}

.place__main {
  flex: 1 1 520px;
  min-width: 0;
}

.place__side {
  flex: 1 1 320px;
  min-width: 0;
}

.place__media {
  aspect-ratio: 4 / 3;
  max-height: 480px;
  width: 100%;
  border-radius: var(--r-lg);
  overflow: hidden;
  background: var(--c-tint-1);
}

.place__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.place__section {
  margin-top: 28px;
}

.place__section--first {
  margin-top: 0;
}

.place__h2 {
  font-size: 22px;
}

.place__overview {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 68ch;
}

.place__note {
  margin-top: 10px;
  color: var(--c-muted);
}

.place__info {
  margin: 10px 0 0;
}

.place__row {
  display: grid;
  grid-template-columns: 5.5em minmax(0, 1fr);
  gap: 4px 12px;
  padding-block: 10px;
  border-bottom: 1px solid var(--c-line);
}

.place__row:first-child {
  border-top: 1px solid var(--c-line);
}

.place__row dt {
  color: var(--c-muted);
  font-size: var(--fs-sub);
  padding-top: 1px;
}

.place__row dd {
  margin: 0;
  min-width: 0;
}

.place__link {
  display: inline-block;
  padding-block: 10px;
  margin-block: -10px;
  overflow-wrap: anywhere;
}

.place__map {
  margin-top: 10px;
}

.place__actions {
  margin-top: 28px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.place__actions--inline {
  flex-direction: row;
  margin-top: 16px;
}

.place__missing {
  padding-block: 24px;
}

.place__missing-desc {
  margin-top: 10px;
  color: var(--c-muted);
}

.place__missing-action {
  margin-top: 20px;
}
</style>
