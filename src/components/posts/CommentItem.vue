<script setup>
// 댓글·답글 한 건. 버튼은 부모가 actions 슬롯으로 넣는다.
import { formatDateTime } from '@/utils/format'

defineProps({
  /** PostComment */
  comment: { type: Object, required: true },
})
</script>

<template>
  <article class="comment">
    <p class="comment__head">
      <strong>{{ comment.nickname }}</strong>
      <time class="comment__time" :datetime="comment.createdAt">{{ formatDateTime(comment.createdAt) }}</time>
      <span v-if="comment.hidden" class="comment__hidden">숨김 처리됨</span>
    </p>
    <p class="comment__content">{{ comment.content }}</p>
    <div class="comment__actions"><slot name="actions" /></div>
  </article>
</template>

<style scoped>
.comment__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 10px;
}

.comment__time {
  font-size: var(--fs-small);
  color: var(--c-muted);
}

.comment__hidden {
  padding: 1px 8px;
  border-radius: 6px;
  background: var(--c-chip);
  font-size: var(--fs-small);
  font-weight: 700;
}

.comment__content {
  margin-top: 4px;
  white-space: pre-line;
}

.comment__actions {
  display: flex;
  gap: 4px;
  margin-left: -14px; /* 바탕 없는 버튼의 글자를 본문 왼쪽 끝에 맞춘다 */
}
</style>
