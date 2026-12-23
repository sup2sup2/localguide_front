<script setup>
// 근처에 함께 갈 곳. 고른 곳을 지금 장소와 함께 코스 만들기로 넘긴다.
import { computed, ref, watch } from 'vue'
import BaseButton from '@/components/common/BaseButton.vue'
import NoPhoto from '@/components/common/NoPhoto.vue'
import { contentTypeName } from '@/utils/contentTypes'
import { formatDistance } from '@/utils/format'

const props = defineProps({
  spotId: { type: String, required: true },
  /** NearbySpot[] */
  sights: { type: Array, default: () => [] },
  foods: { type: Array, default: () => [] },
})

const groups = computed(() =>
  [
    { name: '관광지', spots: props.sights },
    { name: '맛집', spots: props.foods },
  ].filter((group) => group.spots.length),
)

/** 고른 순서대로 담은 spotId */
const picked = ref([])
watch(
  () => props.spotId,
  () => {
    picked.value = []
  },
)
function toggle(id) {
  picked.value = picked.value.includes(id) ? picked.value.filter((p) => p !== id) : [...picked.value, id]
}

/** 받지 못한 사진 주소. 깨진 그림 대신 "사진 없음"을 보인다 */
const failed = ref(new Set())
function drop(url) {
  failed.value = new Set(failed.value).add(url)
}

const courseLink = computed(() => ({ path: '/courses/new', query: { spotId: [props.spotId, ...picked.value] } }))
</script>

<template>
  <section v-if="groups.length" aria-labelledby="nearby-title">
    <h2 id="nearby-title" class="nearby__title">근처에 함께 갈 곳</h2>

    <template v-for="group in groups" :key="group.name">
      <h3 class="nearby__group">{{ group.name }}</h3>
      <ul class="nearby__list">
        <li v-for="near in group.spots" :key="near.spotId" class="nearby__item">
          <RouterLink :to="`/places/${encodeURIComponent(near.spotId)}`" class="nearby__link">
            <span class="nearby__photo">
              <img
                v-if="near.firstImage && !failed.has(near.firstImage)"
                :src="near.firstImage"
                alt=""
                class="nearby__img"
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
                @error="drop(near.firstImage)"
              />
              <NoPhoto v-else />
            </span>
            <span class="nearby__name">{{ near.title }}</span>
          </RouterLink>
          <p class="nearby__meta">
            {{ [contentTypeName(near.contentTypeId), formatDistance(near.distance)].filter(Boolean).join(', ') }}
          </p>
          <button
            type="button"
            class="nearby__pick"
            :aria-pressed="picked.includes(near.spotId)"
            :aria-label="`${near.title} 코스에 담기`"
            @click="toggle(near.spotId)"
          >
            {{ picked.includes(near.spotId) ? '담았어요' : '코스에 담기' }}
          </button>
        </li>
      </ul>
    </template>

    <p class="nearby__note">거리는 직선으로 잰 값이에요.</p>
    <div v-if="picked.length" class="nearby__go">
      <BaseButton :to="courseLink">이곳과 고른 {{ picked.length }}곳으로 코스 만들기</BaseButton>
    </div>
  </section>
</template>

<style scoped>
.nearby__title {
  font-size: 26px;
}

.nearby__group {
  margin-top: 16px;
  font-family: var(--font-body);
  font-size: 16px;
  font-weight: 700;
}

.nearby__list {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 16px 12px;
}

.nearby__item {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.nearby__link {
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: inherit;
  text-decoration: none;
}

.nearby__link:hover .nearby__name {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.nearby__photo {
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: var(--r-md);
  background: var(--c-tint-1);
  overflow: hidden;
}

.nearby__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.nearby__name {
  font-weight: 700;
  line-height: 1.4;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.nearby__meta {
  margin-bottom: 8px;
  color: var(--c-muted);
  font-size: var(--fs-small);
}

.nearby__pick {
  /* 이름 길이가 달라도 버튼 줄을 맞춘다 */
  margin-top: auto;
  min-height: var(--tap);
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-pill);
  background: var(--c-white);
  color: var(--c-ink);
  font: inherit;
  font-size: var(--fs-sub);
  cursor: pointer;
}

.nearby__pick:hover {
  background: var(--c-sage);
}

.nearby__pick[aria-pressed='true'] {
  border-color: var(--c-pine);
  background: var(--c-pine);
  color: var(--c-white);
}

.nearby__note {
  margin-top: 12px;
  color: var(--c-muted);
  font-size: var(--fs-small);
}

.nearby__go {
  margin-top: 12px;
}
</style>
