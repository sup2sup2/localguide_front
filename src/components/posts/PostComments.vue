<script setup>
// 추천 글의 댓글과 1단계 답글. 보기는 누구나, 쓰기는 회원, 지우기는 쓴 사람만 할 수 있다.
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import { useRoute } from 'vue-router'
import { isCommitUnknown, messageOf } from '@/api/errors'
import { ApiError } from '@/api/http'
import { createComment, deleteComment, getComments } from '@/api/localPosts'
import { useAuthStore } from '@/stores/auth'
import { useLeaveDraft, useMemberForm } from '@/components/auth/useSignedOutDraft'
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
const orphanId = `reply-orphan-${useId()}`

const loader = useLoader(() => getComments(props.postId))
const comments = computed(() => (Array.isArray(loader.data.value) ? loader.data.value : []))
const loaded = computed(() => loader.data.value !== null)
const count = computed(() => countComments(comments.value))
const loginTo = computed(() => ({ path: '/login', query: { redirect: route.fullPath } }))

// 결과 알림(role=status)
const announcement = ref('')
/** @param {string} userId 요청을 보낸 회원. 그사이 로그아웃했으면 알리지 않는다 */
function say(message, userId) {
  if (auth.user?.userId !== userId) return
  announcement.value = ''
  nextTick(() => {
    announcement.value = message
  })
}

// ---- 쓰기 ----
/** 답글을 쓰고 있는 댓글 ID */
const replyingTo = ref(null)
const replyButtons = new Map()
const draft = ref('')
const replyDraft = ref('')
const showForm = useMemberForm(() => draft.value)
const showReplyForm = useMemberForm(() => replyDraft.value)
useLeaveDraft(() => !auth.isLoggedIn && !!(draft.value.trim() || (replyingTo.value && replyDraft.value.trim())))

function setReplyButton(id, button) {
  if (button) replyButtons.set(id, button)
  else replyButtons.delete(id)
}

function openReply(id) {
  replyDraft.value = ''
  replyingTo.value = id
}

/** 답글을 달던 댓글이 목록에서 없어졌는지. 답글 칸은 그 댓글 아래에 있어 함께 사라지므로 쓰던 글을 따로 보인다 */
const orphanReply = computed(
  () =>
    loaded.value &&
    !!replyingTo.value &&
    !!replyDraft.value.trim() &&
    !comments.value.some((c) => c.commentId === replyingTo.value),
)

async function closeReply(id) {
  replyingTo.value = null
  replyDraft.value = ''
  await nextTick()
  ;(replyButtons.get(id)?.$el || heading.value)?.focus() // 로그아웃된 상태면 답글 버튼이 없다
}

/**
 * 결과를 모르는 등록(응답 끊김, 시간 초과). 답글을 달던 댓글 ID별로 두고, 새 댓글은 ''이다.
 * before는 처음 보내기 전에 있던 댓글 ID. 목록을 읽지 못한 채 보냈으면 null이다
 * @type {Map<string, {sent: string[], before: Set<string>|null}>}
 */
const unsure = new Map()
/** 이 화면에서 남긴 댓글. 남긴 뒤 목록을 다시 읽지 못했으면 목록에 없다 */
const written = []
const idsOf = (list) =>
  new Set([...written, ...list.flatMap((c) => [c.commentId, ...(c.replies || []).map((r) => r.commentId)])])

/** 다시 보낼지 묻는 창 @type {import('vue').ShallowRef<{same: boolean, answer: (again: boolean) => void}|null>} */
const question = shallowRef(null)
function askAgain(same) {
  question.value?.answer(false)
  return new Promise((resolve) => {
    question.value = {
      same,
      answer: (again) => {
        question.value = null
        resolve(again)
      },
    }
  })
}
onBeforeUnmount(() => question.value?.answer(false))

/** 앞에서 보낸 것이 저장됐는지 목록을 다시 읽어 확인한다. @returns {Promise<boolean>} 이 글이 이미 저장됐는지 */
async function alreadySaved(last, content, parentCommentId) {
  const userId = auth.user?.userId
  let list
  try {
    list = await getComments(props.postId)
  } catch (e) {
    if (e && e.status !== 401) e.notice = `앞에서 보낸 것이 저장됐는지 확인하지 못했어요. ${messageOf(e)}`
    throw e
  }
  if (auth.user?.userId !== userId) throw new ApiError(401, 'UNAUTHORIZED')
  loader.data.value = list
  const parent = list.find((c) => c.commentId === parentCommentId)
  if (parentCommentId && !parent) throw new ApiError(404, 'NOT_FOUND')
  const mine = (parent ? parent.replies || [] : list).filter(
    (c) => c.deletable && !last.before?.has(c.commentId) && last.sent.includes(c.content),
  )
  if (mine.length && last.before) {
    unsure.delete(parentCommentId || '')
    if (mine.some((c) => c.content === content)) return true
    throw new ApiError(0, 'COMMENT_SAVED_BEFORE')
  }
  const again = await askAgain(mine.length > 0)
  if (!again) throw new ApiError(0, 'OUTCOME_UNKNOWN')
  return false
}

/** 댓글을 보낸다. 앞에서 보낸 결과를 모르면 먼저 확인해 같은 댓글을 두 번 남기지 않는다. */
async function post(content, parentCommentId) {
  const key = parentCommentId || ''
  const last = unsure.get(key)
  if (last && (await alreadySaved(last, content, parentCommentId))) return
  const before = last ? last.before : loaded.value ? idsOf(comments.value) : null
  const online = navigator.onLine !== false // 인터넷이 끊긴 채 보낸 요청은 서버에 닿지 않는다
  try {
    const created = await createComment(props.postId, parentCommentId ? { content, parentCommentId } : { content })
    written.push(created?.commentId)
  } catch (e) {
    if (!online || !isCommitUnknown(e)) throw e
    unsure.set(key, { sent: [...(last?.sent || []), content], before })
    throw new ApiError(e.status, 'OUTCOME_UNKNOWN', '', e)
  }
  unsure.delete(key)
  await loader.load()
}

async function addComment(content) {
  const userId = auth.user?.userId
  await post(content)
  say('댓글을 남겼어요.', userId)
}

async function addReply(parentCommentId, content) {
  const userId = auth.user?.userId
  await post(content, parentCommentId)
  await closeReply(parentCommentId)
  say('답글을 남겼어요.', userId)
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
  const userId = auth.user?.userId
  try {
    try {
      await deleteComment(target.value.commentId)
    } catch (e) {
      if (e?.status !== 404) throw e // 없으면 이미 지워진 것이다(응답을 놓쳤거나 다른 창에서 지움)
    }
    await loader.load()
    confirmOpen.value = false
    say('지웠어요.', userId)
    // 눌렀던 "지우기" 버튼이 사라졌으므로 제목으로 포커스를 옮긴다
    await nextTick()
    heading.value?.focus()
  } catch (e) {
    if (auth.user?.userId !== userId && e?.status !== 401) return // 앞 회원의 오류다. 401은 로그인이 풀린 이유라 남긴다
    confirmOpen.value = false
    deleteError.value = e
  } finally {
    deleting.value = false
  }
}

// 로그아웃하면 앞 회원의 알림, 오류, 확인 창을 치운다. 쓰던 댓글과 답글은 남긴다.
// 세션이 끝나며 실패한 요청의 오류는 토큰을 비운 뒤에 오므로, 바로(sync) 비워야 그 이유가 지워지지 않는다.
watch(
  () => auth.user?.userId,
  () => {
    announcement.value = ''
    deleteError.value = null
    confirmOpen.value = false
    question.value?.answer(false)
  },
  { flush: 'sync' },
)

// 지울 수 있는지, 숨긴 댓글이 보이는지는 보는 사람에 따라 다르므로 로그인·로그아웃하면 다시 읽는다
watch(() => auth.user?.userId, loader.load, { immediate: true })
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
              @click="openReply(c.commentId)"
            >
              답글
            </BaseButton>
            <BaseButton
              v-if="auth.isLoggedIn && c.deletable"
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
                  v-if="auth.isLoggedIn && r.deletable"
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
          v-if="showReplyForm && replyingTo === c.commentId"
          v-model="replyDraft"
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

    <div v-if="orphanReply" class="comments__orphan">
      <p :id="orphanId" role="status">
        답글을 달던 댓글이 지워졌거나 볼 수 없게 됐어요. 쓰던 글이 필요하면 복사해 두세요.
      </p>
      <textarea class="input comments__orphan-text" rows="3" readonly :value="replyDraft" :aria-labelledby="orphanId"></textarea>
      <BaseButton variant="secondary" size="sm" @click="closeReply(replyingTo)">닫기</BaseButton>
    </div>

    <CommentForm
      v-if="showForm"
      v-model="draft"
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
    <ConfirmDialog
      :open="!!question"
      title="다시 보낼까요?"
      :message="
        question?.same
          ? '내용이 같은 내 글이 이미 있어요. 앞에서 보낸 것이 저장된 것일 수 있으니 목록에서 확인해 주세요. 다시 보내면 같은 글이 두 개가 될 수 있어요.'
          : '아직 저장된 글이 보이지 않아요. 앞에서 보낸 것이 늦게 저장될 수 있어, 다시 보내면 같은 글이 두 개가 될 수 있어요.'
      "
      confirm-label="다시 보내기"
      @cancel="question?.answer(false)"
      @confirm="question?.answer(true)"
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

.comments__orphan {
  margin-top: 16px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  border-radius: var(--r-md);
  background: var(--c-tag-local-bg);
}

.comments__orphan-text {
  width: 100%;
  padding: 12px 14px;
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
