<script setup>
import { ref } from 'vue'
import { getAdminUsers, revokeUserVerification, withdrawUser } from '@/api/admin'
import { formatDate } from '@/utils/format'
import AdminConfirm from '@/components/admin/AdminConfirm.vue'
import AdminListState from '@/components/admin/AdminListState.vue'
import AdminNotice from '@/components/admin/AdminNotice.vue'
import AdminRow from '@/components/admin/AdminRow.vue'
import {
  NICKNAME_QUERY_MAX,
  PROVIDER_LABELS,
  VERIFICATION_LABELS,
  VERIFICATION_OPTIONS,
  clipNickname,
  formatCount,
  labelOf,
  parseUserQuery,
} from '@/components/admin/adminModel'
import { useAdminAction } from '@/components/admin/useAdminAction'
import { usePagedQuery } from '@/components/admin/usePagedQuery'
import BaseButton from '@/components/common/BaseButton.vue'

const heading = ref(null)
const nickname = ref('')
const list = usePagedQuery({
  parse: parseUserQuery,
  fetch: getAdminUsers,
  onMove: (s) => {
    nickname.value = s.nickname
  },
})
const action = useAdminAction({ reload: list.reload, heading })
const { state, items, total, result } = list

// 인증 상태는 고르는 즉시 찾으므로 같은 폼에 쓰던 닉네임도 함께 적용한다
function onStatus(verificationStatus) {
  list.update({ nickname: clipNickname(nickname.value), verificationStatus })
}

function askRevoke(user) {
  action.ask({
    subject: `${user.nickname}님 인증 해제`,
    title: `${user.nickname}님의 현지인 인증을 해제할까요?`,
    lines: ['다시 인증하기 전까지 추천 글과 모집 글을 새로 쓸 수 없어요. 이미 쓴 글은 그대로 남아요.'],
    confirmLabel: '인증 해제',
    danger: true,
    notFoundText: '이미 인증 기록이 없는 회원이에요.',
    run: async () => {
      await revokeUserVerification(user.userId)
      return { tone: 'ok', text: `${user.nickname}님의 현지인 인증을 해제했어요.` }
    },
  })
}

function askWithdraw(user) {
  action.ask({
    subject: `${user.nickname}님 강제 탈퇴`,
    title: `${user.nickname}님을 강제 탈퇴시킬까요?`,
    lines: [
      '되돌릴 수 없어요.',
      '일반 탈퇴와 똑같이 회원 정보와 쓴 글, 댓글, 코스 등이 지워져요. 채팅방과 메시지는 "탈퇴한 회원"으로 남아요.',
      '모임 전인 모집 글은 취소되고, 이 회원이 내거나 받은 모임 전 참가비는 전액 환불돼요.',
    ],
    confirmLabel: '강제 탈퇴',
    danger: true,
    notFoundText: '이미 탈퇴한 회원이에요.',
    run: async () => {
      await withdrawUser(user.userId)
      return { tone: 'ok', text: `${user.nickname}님을 탈퇴시켰어요.` }
    },
  })
}
</script>

<template>
  <section class="section" aria-labelledby="admin-users-title">
    <h2 id="admin-users-title" ref="heading" tabindex="-1">
      회원 관리<span v-if="result" class="section__count">{{ formatCount(total) }}명</span>
    </h2>

    <form
      class="filters"
      role="search"
      aria-label="회원 찾기"
      @submit.prevent="list.update({ nickname: clipNickname(nickname) })"
    >
      <div class="filters__find">
        <label class="filters__field">
          <span>닉네임</span>
          <input v-model="nickname" class="input" type="search" :maxlength="NICKNAME_QUERY_MAX" autocomplete="off" />
        </label>
        <BaseButton type="submit" size="sm">찾기</BaseButton>
      </div>
      <label class="filters__field">
        <span>인증 상태</span>
        <select
          class="input"
          :value="state.verificationStatus"
          @change="onStatus($event.target.value)"
        >
          <option v-for="o in VERIFICATION_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </label>
    </form>

    <AdminNotice :notice="action.notice.value" />

    <AdminListState class="section__list" :list="list" empty-message="조건에 맞는 회원이 없어요." @paged="heading?.focus()">
      <ul class="rows" role="list">
        <AdminRow v-for="u in items" :key="u.userId">
          <template #head>
            {{ u.nickname }}
            <span v-if="u.role === 'ADMIN'" class="tag tag--local">관리자</span>
            <span class="tag tag--tour">{{ labelOf(VERIFICATION_LABELS, u.verificationStatus) }}</span>
          </template>
          <span>{{ labelOf(PROVIDER_LABELS, u.provider) }} 계정</span>
          <span>{{ formatDate(u.createdAt) }} 가입</span>
          <span v-if="u.verification">
            {{ u.verification.regionName }}, {{ formatDate(u.verification.expiresAt) }}
            {{ u.verificationStatus === 'EXPIRED' ? '만료됨' : '만료 예정' }}
          </span>
          <template #actions>
            <BaseButton
              v-if="u.verification"
              variant="secondary"
              size="sm"
              :disabled="action.blocked.value"
              :aria-label="`${u.nickname}님 인증 해제`"
              @click="askRevoke(u)"
            >
              인증 해제
            </BaseButton>
            <BaseButton
              v-if="u.role !== 'ADMIN'"
              variant="danger"
              size="sm"
              :disabled="action.blocked.value"
              :aria-label="`${u.nickname}님 강제 탈퇴`"
              @click="askWithdraw(u)"
            >
              강제 탈퇴
            </BaseButton>
          </template>
        </AdminRow>
      </ul>
    </AdminListState>

    <AdminConfirm :action="action" />
  </section>
</template>

<style scoped>
.section {
  margin-top: 36px;
}

.section__count {
  margin-left: 10px;
  font-family: var(--font-body);
  font-size: 17px;
}

.section__list {
  margin-top: 16px;
}

.filters {
  margin-top: 16px;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px;
}

/* "찾기"가 옆의 "인증 상태"에 붙지 않고, 좁은 화면에서 입력칸이 넘치지 않게 한다 */
.filters__find {
  max-width: 100%;
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.filters__find .filters__field {
  flex: 0 1 260px;
  min-width: 0;
}

.filters__find .input {
  width: 100%;
}

.filters__find .btn {
  flex: none;
}

.filters__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--fs-sub);
}

.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
