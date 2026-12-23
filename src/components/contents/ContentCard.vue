<script setup>
// 통합 목록 카드(6안 그리드 카드).
// - 제목 링크를 카드 전체로 넓혀(::after) 카드 어디를 눌러도 상세로 간다. 링크 이름은 제목이다.
// - TOUR는 /places/:id, LOCAL은 /posts/:id로 간다. LOCAL은 좋아요·댓글 수도 보여 준다.
// - 이미지는 장식(alt="")이다. 없거나 못 불러오면 틴트 위에 "사진 없음"을 보인다(불러오는 동안에는 틴트만).
import { computed, ref, watch } from 'vue'
import NoPhoto from '@/components/common/NoPhoto.vue'
import { contentTypeName, isNotePhotoUrl, SOURCE_TAG } from '@/utils/contentTypes'

const props = defineProps({
  /** ContentItem */
  item: { type: Object, required: true },
  /** 제목 태그 수준 */
  headingLevel: { type: Number, default: 3 },
})

const isLocal = computed(() => props.item.source === 'LOCAL')

const imageFailed = ref(false)
watch(
  () => props.item.thumbnailUrl,
  () => {
    imageFailed.value = false
  },
)

const imageUrl = computed(() => {
  if (imageFailed.value) return ''
  const url = props.item.thumbnailUrl
  if (isLocal.value) return isNotePhotoUrl(url) ? url : ''
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : ''
})

const typeName = computed(() => contentTypeName(props.item.contentTypeId))
const tag = computed(() => SOURCE_TAG[props.item.source] || '')

const meta = computed(() => {
  if (isLocal.value) {
    const parts = []
    if (props.item.regionName) parts.push(props.item.regionName)
    if (typeof props.item.likeCount === 'number') parts.push(`좋아요 ${props.item.likeCount.toLocaleString('ko-KR')}`)
    if (typeof props.item.commentCount === 'number') {
      parts.push(`댓글 ${props.item.commentCount.toLocaleString('ko-KR')}`)
    }
    return parts.join(', ')
  }
  return props.item.address || props.item.regionName || ''
})

const headingTag = computed(() => `h${Math.min(Math.max(props.headingLevel, 2), 6)}`)
const to = computed(() => `/${isLocal.value ? 'posts' : 'places'}/${encodeURIComponent(props.item.id)}`)
</script>

<template>
  <article class="content-card">
    <div
      :class="['content-card__media', isLocal ? 'content-card__media--local' : 'content-card__media--tour']"
      aria-hidden="true"
    >
      <img
        v-if="imageUrl"
        class="content-card__img"
        :src="imageUrl"
        alt=""
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        @error="imageFailed = true"
      />
      <NoPhoto v-else />
    </div>
    <p class="content-card__kind">
      <span v-if="tag" :class="['tag', isLocal ? 'tag--local' : 'tag--tour']">{{ tag }}</span>
      <span v-if="typeName" class="content-card__type">{{ typeName }}</span>
    </p>
    <component :is="headingTag" class="content-card__title">
      <RouterLink :to="to" class="content-card__link">{{ item.title }}</RouterLink>
    </component>
    <p v-if="meta" class="content-card__meta">{{ meta }}</p>
  </article>
</template>

<style scoped>
.content-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  color: var(--c-ink);
}

.content-card__media {
  /* 원본: 4:3, 반경 12px */
  aspect-ratio: 4 / 3;
  border-radius: var(--r-md);
  overflow: hidden;
}

.content-card__media--tour {
  background: var(--c-tint-1);
}

.content-card__media--local {
  background: var(--c-tint-local);
}

.content-card__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.content-card__kind {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: var(--fs-small);
}

.content-card__type {
  color: var(--c-muted);
}

.content-card__title {
  font-family: var(--font-body);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0;
}

.content-card__link {
  color: var(--c-ink);
  text-decoration: none;
}

/* 제목 링크를 카드 전체로 넓힌다 */
.content-card__link::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--r-md);
}

.content-card:hover .content-card__link {
  color: var(--c-pine);
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* 포커스 링은 글자 대신 카드 전체에 그린다 */
.content-card__link:focus-visible {
  outline: none;
  box-shadow: none;
}
.content-card__link:focus-visible::after {
  outline: 3px solid var(--c-mustard);
  outline-offset: var(--focus-inner);
  box-shadow: 0 0 0 var(--focus-inner) var(--c-pine);
}

.content-card__meta {
  font-size: var(--fs-small);
  color: var(--c-muted);
}
</style>
