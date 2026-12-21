<script setup>
// 추천 글의 댓글과 1단계 답글. 보기는 누구나, 쓰기는 회원, 지우기는 쓴 사람만 할 수 있다.
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { createComment, deleteComment, getComments } from '@/api/localPosts'
import { useAuthStore } from '@/stores/auth'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import { useLoader } from '@/components/mypage/useLoader'
import CommentForm from './CommentForm.vue'
import CommentItem from './CommentItem.vue'
import { countComments } from './postModel'

const props = defineProps({
  postId: { type: String, required: true },
})

const auth = useAuthStore()
const route = useRoute()
const heading = ref(null)

const loader = useLoader(() => getComments(props.postId))
const comments = computed(() => (Array.isArray(loader.data.value) ? loader.data.value : []))
const loaded = computed(() => loader.data.value !== null)
const count = computed(() => countComments(comments.value))
const loginTo = computed(() => ({ path: '/login', query: { redirect: route.fullPath } }))

// 결과 알림(role=status)
const announcement = ref('')
function say(message) {
  announcement.value = ''
  nextTick(() => {
    announcement.value = message
  })
}

// ---- 쓰기 ----
/** 답글을 쓰고 있는 댓글 ID */
const replyingTo = ref(null)
const replyButtons = new Map()

function setReplyButton(id, button) {
  if (button) replyButtons.set(id, button)
  else replyButtons.delete(id)
}

async function closeReply(id) {
  replyingTo.value = null
  await nextTick()
  replyButtons.get(id)?.$el?.focus()
}

async function addComment(content) {
  await createComment(props.postId, { content })
  await loader.load()
  say('댓글을 남겼어요.')
}

async function addReply(parentCommentId, content) {
  await createComment(props.postId, { content, parentCommentId })
  await loader.load()
  await closeReply(parentCommentId)
  say('답글을 남겼어요.')
}

// ---- 지우기 ----
const target = ref(null)
const confirmOpen = ref(false)
const deleting = ref(false)
const deleteError = ref(null)
const deleteMessage = computed(() => {
  const replies = target.value?.replies?.length || 0
  return replies ? `이 댓글에 달린 답글 ${replies}개도 함께 지워지고, 되돌릴 수 없어요.` : '지우면 되돌릴 수 없어요.'
})

function askDelete(comment) {
  target.value = comment
  deleteError.value = null
  confirmOpen.value = true
}

async function onDelete() {
  if (deleting.value) return
  deleting.value = true
  try {
    await deleteComment(target.value.commentId)
    await loader.load()
    confirmOpen.value = false
    say('지웠어요.')
    // 눌렀던 "지우기" 버튼이 사라졌으므로 제목으로 포커스를 옮긴다
    await nextTick()
    heading.value?.focus()
  } catch (e) {
    confirmOpen.value = false
    deleteError.value = e
  } finally {
    deleting.value = false
  }
}

onMounted(loader.load)
</script>

<template>
  <section class="comments" aria-labelledby="comments-title" :aria-busy="loader.loading.value ? 'true' : undefined">
    <h2 id="comments-title" ref="heading" class="comments__title" tabindex="-1">
      {{ loaded ? `댓글 ${count.toLocaleString('ko-KR')}` : '댓글' }}
    </h2>

    <ErrorNotice
      v-if="loader.error.value"
      class="comments__notice"
      :error="loader.error.value"
      retry
      :retrying="loader.loading.value"
      @retry="loader.load"
    />
    <LoadingBlock v-else-if="!loaded" class="comments__notice" :lines="3" label="댓글을 불러오는 중" />
    <ErrorNotice v-if="deleteError" class="comments__notice" :error="deleteError" />

    <p v-if="loaded && !comments.length" class="comments__empty">
      아직 댓글이 없어요. 가 본 이야기나 궁금한 점을 남겨 보세요.
    </p>
    <ul v-else-if="comments.length" class="comments__list" role="list">
      <li v-for="c in comments" :key="c.commentId" class="comments__item">
        <CommentItem :comment="c">
          <template #actions>
            <BaseButton
              v-if="auth.isLoggedIn && !c.hidden && replyingTo !== c.commentId"
              :ref="(button) => setReplyButton(c.commentId, button)"
              variant="ghost"
              size="sm"
              :aria-label="`${c.nickname}님 댓글에 답글 쓰기`"
              @click="replyingTo = c.commentId"
            >
              답글
            </BaseButton>
            <BaseButton
              v-if="c.deletable"
              variant="ghost"
              size="sm"
              :aria-label="`${c.nickname}님 댓글 지우기`"
              @click="askDelete(c)"
            >
              지우기
            </BaseButton>
          </template>
        </CommentItem>

        <ul v-if="c.replies?.length" class="comments__replies" role="list" :aria-label="`${c.nickname}님 댓글의 답글`">
          <li v-for="r in c.replies" :key="r.commentId">
            <CommentItem :comment="r">
              <template #actions>
                <BaseButton
                  v-if="r.deletable"
                  variant="ghost"
                  size="sm"
                  :aria-label="`${r.nickname}님 답글 지우기`"
                  @click="askDelete(r)"
                >
                  지우기
                </BaseButton>
              </template>
            </CommentItem>
          </li>
        </ul>

        <CommentForm
          v-if="auth.isLoggedIn && replyingTo === c.commentId"
          class="comments__reply-form"
          :label="`${c.nickname}님에게 답글 쓰기`"
          submit-label="답글 남기기"
          :submit="(content) => addReply(c.commentId, content)"
          cancelable
          focus-on-mount
          @cancel="closeReply(c.commentId)"
        />
      </li>
    </ul>

    <CommentForm
      v-if="auth.isLoggedIn"
      class="comments__form"
      label="댓글 쓰기"
      submit-label="댓글 남기기"
      :submit="addComment"
    />
    <p v-else class="comments__login"><RouterLink :to="loginTo">로그인</RouterLink>하면 댓글을 남길 수 있어요.</p>

    <ConfirmDialog
      v-model:open="confirmOpen"
      :title="target?.parentCommentId ? '이 답글을 지울까요?' : '이 댓글을 지울까요?'"
      :message="deleteMessage"
      confirm-label="지우기"
      danger
      :loading="deleting"
      @confirm="onDelete"
    />
    <p class="sr-only" role="status">{{ announcement }}</p>
  </section>
</template>

<style scoped>
.comments__title {
  font-size: 22px;
}

.comments__notice {
  margin-top: 14px;
}

.comments__empty {
  margin-top: 12px;
  color: var(--c-muted);
}

.comments__list,
.comments__replies {
  margin: 0;
  padding: 0;
  list-style: none;
}

.comments__list {
  margin-top: 12px;
}

.comments__item {
  padding-block: 16px;
  border-top: 1px solid var(--c-line);
}

.comments__item:last-child {
  border-bottom: 1px solid var(--c-line);
}

.comments__replies {
  margin: 12px 0 0 24px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  border-radius: var(--r-md);
  background: var(--c-sage);
}

.comments__reply-form {
  margin: 12px 0 0 24px;
}

.comments__form {
  margin-top: 24px;
}

.comments__login {
  margin-top: 20px;
  padding: 16px;
  border-radius: var(--r-md);
  background: var(--c-sage);
}

@media (max-width: 640px) {
  .comments__replies,
  .comments__reply-form {
    margin-left: 12px;
  }
}
</style>
