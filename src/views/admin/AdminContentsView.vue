<script setup>
// 추천 글·모집 글·댓글의 숨김, 복구, 삭제.
// 관리자용 목록 API가 없어 공개 목록을 쓰므로, 숨긴 항목은 이 브라우저의 기록으로만 다시 찾을 수 있다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { getRecruitsForAdmin } from '@/api/admin'
import { getContents } from '@/api/contents'
import { useAuthStore } from '@/stores/auth'
import { formatDate, formatDateTime } from '@/utils/format'
import AdminComments from '@/components/admin/AdminComments.vue'
import AdminConfirm from '@/components/admin/AdminConfirm.vue'
import AdminListState from '@/components/admin/AdminListState.vue'
import AdminNotice from '@/components/admin/AdminNotice.vue'
import AdminRow from '@/components/admin/AdminRow.vue'
import {
  CONTENT_LABELS,
  RECRUIT_STATUS_LABELS,
  TAB_OPTIONS,
  labelOf,
  parseContentQuery,
} from '@/components/admin/adminModel'
import { changeHidden, forgetRecord, removeContent } from '@/components/admin/contentActions'
import { canSaveRecords, hiddenRecordsKey, readHiddenRecords } from '@/components/admin/hiddenRecords'
import { useAdminAction } from '@/components/admin/useAdminAction'
import { usePagedQuery } from '@/components/admin/usePagedQuery'
import BaseButton from '@/components/common/BaseButton.vue'
import ChipGroup from '@/components/common/ChipGroup.vue'
import { KEYWORD_MAX, clipKeyword } from '@/components/contents/exploreQuery'

function deleteLines({ type, parentId }) {
  if (type === 'post') return ['사진, 댓글, 좋아요도 함께 지워지고, 되돌릴 수 없어요.']
  if (type === 'recruit') {
    return [
      '아직 모임 전이면 참가비를 전액 환불하고, 연결된 채팅방에 취소 안내가 나가요.',
      '참여 신청도 함께 지워지고, 되돌릴 수 없어요.',
    ]
  }
  return [parentId ? '지우면 되돌릴 수 없어요.' : '달린 대댓글도 함께 지워지고, 되돌릴 수 없어요.']
}

function hideLines({ type, parentId }) {
  return [
    type === 'comment' && !parentId
      ? '쓴 사람 말고는 볼 수 없게 되고, 달린 대댓글도 다른 사람에게 보이지 않아요.'
      : '쓴 사람 말고는 볼 수 없게 돼요.',
    canSaveRecords()
      ? '아래 "이 브라우저에서 숨긴 항목"에서 복구할 수 있어요.'
      : '지금 이 브라우저에는 숨긴 기록을 저장할 수 없어요. 숨긴 뒤 새로고침하거나 창을 닫으면 이 화면에서 복구할 길이 없어요.',
  ]
}

const auth = useAuthStore()
const heading = ref(null)
const commentPanel = ref(null)

const list = usePagedQuery({
  parse: parseContentQuery,
  fetch: ({ tab, keyword, page }) =>
    tab === 'recruit' ? getRecruitsForAdmin({ page }) : getContents({ source: 'LOCAL', keyword, page }),
  skip: ({ postId }) => !!postId,
})
const { state, items } = list
const tab = computed(() => state.value.tab)

const keyword = ref('')
watch(
  () => state.value.keyword,
  (v) => {
    keyword.value = v
  },
  { immediate: true },
)

// ---- 이 브라우저에서 숨긴 항목 ----
const adminId = computed(() => auth.user?.userId ?? '')
const records = ref([])
function loadRecords() {
  records.value = readHiddenRecords(adminId.value)
}
watch(adminId, loadRecords, { immediate: true })

// 다른 탭에서 숨기거나 복구한 내용을 맞춘다(key가 null이면 저장소 전체가 지워진 것)
function onStorage(e) {
  if (e.key === null || e.key === hiddenRecordsKey(adminId.value)) loadRecords()
}
onMounted(() => window.addEventListener('storage', onStorage))
onBeforeUnmount(() => window.removeEventListener('storage', onStorage))

// ---- 작업 ----
const action = useAdminAction({
  heading,
  reload: () => {
    loadRecords()
    return Promise.all([list.reload(), commentPanel.value?.reload()])
  },
})
watch(tab, () => {
  action.clearNotice()
})

const targetOf = (item) =>
  tab.value === 'recruit'
    ? { type: 'recruit', id: item.recruitId, title: item.title }
    : { type: 'post', id: item.id, title: item.title }

function commentTarget(c) {
  const text = Array.from(c.content.replace(/\s+/g, ' ').trim())
  return {
    type: 'comment',
    id: c.commentId,
    title: text.length > 40 ? `${text.slice(0, 40).join('')}…` : text.join(''),
    postId: state.value.postId,
    ...(c.parentCommentId && { parentId: c.parentCommentId }),
  }
}

const subjectOf = (target) => `${CONTENT_LABELS[target.type]} "${target.title || target.id}"`

function askHide(target) {
  const owner = adminId.value
  action.ask({
    subject: subjectOf(target),
    title: `이 ${CONTENT_LABELS[target.type]}을 숨길까요?`,
    lines: [target.title, ...hideLines(target)],
    confirmLabel: '숨기기',
    run: () => changeHidden(owner, target, true),
  })
}

function askRestore(target) {
  const owner = adminId.value
  const warning = target.uncertain
    ? '실제로 숨겨졌는지 확인되지 않은 항목이에요. 숨겨지지 않았다면 이 요청으로 숨겨져요.'
    : '다른 관리자가 이미 복구했다면 이 요청으로 다시 숨겨질 수 있어요.'
  action.ask({
    subject: subjectOf(target),
    title: `이 ${CONTENT_LABELS[target.type]}을 복구할까요?`,
    lines: [target.title, warning],
    confirmLabel: '복구',
    run: () => changeHidden(owner, target, false),
  })
}

function askDelete(target) {
  const owner = adminId.value
  action.ask({
    subject: subjectOf(target),
    title: `이 ${CONTENT_LABELS[target.type]}을 삭제할까요?`,
    lines: [target.title, ...deleteLines(target)],
    confirmLabel: '삭제',
    danger: true,
    run: () => removeContent(owner, target),
  })
}

function askForget(target) {
  const owner = adminId.value
  action.ask({
    subject: subjectOf(target),
    title: '이 기록만 지울까요?',
    lines: [
      target.title,
      '숨김 상태는 바꾸지 않고 이 목록에서만 빼요.',
      '아직 숨겨진 상태라면 이 화면에서 복구할 길을 잃어요. 공개 목록에 보이는지 먼저 확인해 주세요.',
    ],
    confirmLabel: '기록만 지우기',
    danger: true,
    run: async () => forgetRecord(owner, target),
  })
}

// 눌렀던 버튼이 화면에서 사라지므로 새로 보이는 쪽의 제목으로 포커스를 옮긴다
async function openComments(postId) {
  await list.update({ postId, page: state.value.page })
  await nextTick()
  commentPanel.value?.focus()
}

async function closeComments() {
  await list.update({ postId: '', page: state.value.page })
  await nextTick()
  heading.value?.focus()
}

function onCommentToggle(c) {
  if (c.hidden) askRestore(commentTarget(c))
  else askHide(commentTarget(c))
}
</script>

<template>
  <section class="section" aria-labelledby="admin-contents-title">
    <h2 id="admin-contents-title" ref="heading" tabindex="-1">콘텐츠 관리</h2>
    <ChipGroup
      class="section__tabs"
      mode="tabs"
      label="콘텐츠 종류"
      controls="admin-contents-panel"
      :options="TAB_OPTIONS"
      :model-value="tab"
      @change="list.update({ tab: $event, keyword: '', postId: '' })"
    />

    <AdminNotice :notice="action.notice.value" />

    <div id="admin-contents-panel" class="panel" role="tabpanel" :aria-label="CONTENT_LABELS[tab]">
      <AdminComments
        v-if="state.postId"
        ref="commentPanel"
        :key="state.postId"
        :post-id="state.postId"
        :disabled="action.blocked.value"
        @toggle="onCommentToggle"
        @remove="askDelete(commentTarget($event))"
        @back="closeComments"
      />
      <template v-else>
        <p v-if="tab === 'comment'" class="muted">댓글을 관리할 추천 글을 골라 주세요.</p>
        <form
          v-if="tab !== 'recruit'"
          class="search"
          role="search"
          aria-label="추천 글 찾기"
          @submit.prevent="list.update({ keyword: clipKeyword(keyword) })"
        >
          <input
            v-model="keyword"
            class="input search__input"
            type="search"
            aria-label="추천 글 검색어"
            :maxlength="KEYWORD_MAX"
            autocomplete="off"
          />
          <BaseButton type="submit" size="sm">찾기</BaseButton>
        </form>

        <AdminListState
          :list="list"
          :empty-message="tab === 'recruit' ? '공개된 모집 글이 없어요.' : '조건에 맞는 추천 글이 없어요.'"
          @paged="heading?.focus()"
        >
          <ul class="rows" role="list">
            <template v-if="tab === 'recruit'">
              <AdminRow v-for="r in items" :key="`recruit-${r.recruitId}`">
                <template #head>
                  {{ r.title }}
                  <span class="tag tag--tour">{{ labelOf(RECRUIT_STATUS_LABELS, r.status) }}</span>
                </template>
                <span>{{ r.nickname }}</span>
                <span>{{ r.regionName }}</span>
                <span>모임 {{ formatDateTime(r.meetingAt) }}</span>
                <template #actions>
                  <BaseButton
                    variant="secondary"
                    size="sm"
                    :disabled="action.blocked.value"
                    :aria-label="`${r.title} 숨김`"
                    @click="askHide(targetOf(r))"
                  >
                    숨김
                  </BaseButton>
                  <BaseButton
                    variant="danger"
                    size="sm"
                    :disabled="action.blocked.value"
                    :aria-label="`${r.title} 삭제`"
                    @click="askDelete(targetOf(r))"
                  >
                    삭제
                  </BaseButton>
                </template>
              </AdminRow>
            </template>
            <template v-else>
              <AdminRow v-for="p in items" :key="`post-${p.id}`">
                <template #head>
                  <RouterLink :to="`/posts/${encodeURIComponent(p.id)}`">{{ p.title }}</RouterLink>
                </template>
                <span>{{ p.regionName }}</span>
                <span>{{ formatDate(p.sortAt) }}</span>
                <span>댓글 {{ p.commentCount ?? 0 }}개</span>
                <template #actions>
                  <BaseButton
                    v-if="tab === 'comment'"
                    variant="secondary"
                    size="sm"
                    :aria-label="`${p.title} 댓글 보기`"
                    @click="openComments(p.id)"
                  >
                    댓글 보기
                  </BaseButton>
                  <template v-else>
                    <BaseButton
                      variant="secondary"
                      size="sm"
                      :disabled="action.blocked.value"
                      :aria-label="`${p.title} 숨김`"
                      @click="askHide(targetOf(p))"
                    >
                      숨김
                    </BaseButton>
                    <BaseButton
                      variant="danger"
                      size="sm"
                      :disabled="action.blocked.value"
                      :aria-label="`${p.title} 삭제`"
                      @click="askDelete(targetOf(p))"
                    >
                      삭제
                    </BaseButton>
                  </template>
                </template>
              </AdminRow>
            </template>
          </ul>
        </AdminListState>
      </template>
    </div>

    <section class="hidden-items" aria-labelledby="admin-hidden-title">
      <h3 id="admin-hidden-title">이 브라우저에서 숨긴 항목</h3>
      <p class="muted">다른 브라우저나 다른 관리자가 숨긴 항목은 여기에 보이지 않아요.</p>
      <ul v-if="records.length" class="rows" role="list">
        <AdminRow v-for="r in records" :key="`${r.type}-${r.id}`">
          <template #head>
            <span class="tag tag--tour">{{ CONTENT_LABELS[r.type] }}</span>
            {{ r.title || `번호 ${r.id}` }}
            <span v-if="r.uncertain" class="tag tag--local">숨김 여부 확인 필요</span>
          </template>
          <span>{{ formatDateTime(r.hiddenAt) }}에 {{ r.uncertain ? '요청함' : '숨김' }}</span>
          <template #actions>
            <BaseButton
              variant="secondary"
              size="sm"
              :disabled="action.blocked.value"
              :aria-label="`${CONTENT_LABELS[r.type]} ${r.title} 복구`"
              @click="askRestore(r)"
            >
              복구
            </BaseButton>
            <BaseButton
              variant="danger"
              size="sm"
              :disabled="action.blocked.value"
              :aria-label="`${CONTENT_LABELS[r.type]} ${r.title} 삭제`"
              @click="askDelete(r)"
            >
              삭제
            </BaseButton>
            <BaseButton
              variant="ghost"
              size="sm"
              :disabled="action.blocked.value"
              :aria-label="`${CONTENT_LABELS[r.type]} ${r.title} 기록만 지우기`"
              @click="askForget(r)"
            >
              기록만 지우기
            </BaseButton>
          </template>
        </AdminRow>
      </ul>
      <p v-else class="hidden-items__empty">숨긴 항목이 없어요.</p>
    </section>

    <AdminConfirm :action="action" />
  </section>
</template>

<style scoped>
.section {
  margin-top: 36px;
}

.section__tabs,
.panel {
  margin-top: 16px;
}

.search {
  display: flex;
  gap: 8px;
  margin-block: 8px;
}

.search__input {
  flex: 0 1 320px;
  min-width: 0;
}

.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}

.hidden-items {
  margin-top: 48px;
}

.hidden-items__empty {
  margin-top: 12px;
}
</style>
