<script setup>
// 고른 추천 글의 댓글과 대댓글. 숨기고 지우는 일은 부모가 한다.
import { computed, onMounted, ref } from 'vue'
import { getComments, getLocalPost } from '@/api/localPosts'
import BaseButton from '@/components/common/BaseButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import CommentItem from '@/components/posts/CommentItem.vue'
import { countComments } from '@/components/posts/postModel'
import { useLoader } from '@/components/mypage/useLoader'

const props = defineProps({
  postId: { type: String, required: true },
  /** 앞선 작업이 끝날 때까지 작업 버튼을 막는다 */
  disabled: { type: Boolean, default: false },
})

defineEmits(['toggle', 'remove', 'back'])

const loader = useLoader(async () => {
  const [post, comments] = await Promise.all([getLocalPost(props.postId), getComments(props.postId)])
  return { post, comments: comments || [] }
})
const post = computed(() => loader.data.value?.post)
const comments = computed(() => loader.data.value?.comments ?? [])
/** 댓글 바로 뒤에 그 대댓글을 이어 한 줄로 편다 */
const rows = computed(() => comments.value.flatMap((c) => [c, ...(c.replies || [])]))
const kindOf = (c) => (c.parentCommentId ? '대댓글' : '댓글')

onMounted(loader.load)
const heading = ref(null)
defineExpose({ reload: loader.load, focus: () => heading.value?.focus() })
</script>

<template>
  <div :aria-busy="loader.loading.value ? 'true' : undefined">
    <BaseButton variant="ghost" size="sm" @click="$emit('back')">다른 글 고르기</BaseButton>
    <h3 ref="heading" class="gap" tabindex="-1">
      <RouterLink v-if="post" :to="`/posts/${encodeURIComponent(postId)}`">{{ post.title }}</RouterLink>
      <template v-else>고른 글의 댓글</template>
    </h3>
    <ErrorNotice
      v-if="loader.error.value"
      class="gap"
      :error="loader.error.value"
      retry
      :retrying="loader.loading.value"
      @retry="loader.load"
    />
    <LoadingBlock v-else-if="!post" class="gap" label="댓글을 불러오는 중" />
    <template v-else>
      <p class="muted">댓글 {{ countComments(comments) }}개</p>
      <EmptyState v-if="!rows.length" message="이 글에는 보이는 댓글이 없어요." />
      <ul v-else class="list" role="list">
        <li v-for="c in rows" :key="c.commentId" :class="['item', { 'item--reply': c.parentCommentId }]">
          <span v-if="c.parentCommentId" class="tag tag--tour">대댓글</span>
          <CommentItem :comment="c">
            <template #actions>
              <BaseButton
                variant="ghost"
                size="sm"
                :disabled="disabled"
                :aria-label="`${c.nickname}님 ${kindOf(c)} ${c.hidden ? '복구' : '숨김'}`"
                @click="$emit('toggle', c)"
              >
                {{ c.hidden ? '복구' : '숨김' }}
              </BaseButton>
              <BaseButton
                variant="ghost"
                size="sm"
                :disabled="disabled"
                :aria-label="`${c.nickname}님 ${kindOf(c)} 삭제`"
                @click="$emit('remove', c)"
              >
                삭제
              </BaseButton>
            </template>
          </CommentItem>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.gap {
  margin-top: 12px;
}

.list {
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.item {
  padding-block: 14px;
  border-top: 1px solid var(--c-line);
}

.item--reply {
  margin-left: 24px;
}
</style>
