<script setup>
// 관리자 화면의 공통 틀. 관리자로 확인됐을 때만 요약과 하위 화면을 그려,
// 관리자가 아니면 관리자 데이터를 요청하지 않는다. 실제 권한은 서버가 요청마다 검사한다.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAdminStore } from '@/stores/admin'
import { useAuthStore } from '@/stores/auth'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import AdminSummary from '@/components/admin/AdminSummary.vue'

const MENU = [
  { to: '/admin/users', label: '회원 관리' },
  { to: '/admin/contents', label: '콘텐츠 관리' },
  { to: '/admin/tour-sync', label: 'TourAPI 동기화' },
]

const route = useRoute()
const auth = useAuthStore()
const admin = useAdminStore()
const summary = ref(null)

const loginTo = computed(() => ({ path: '/login', query: { redirect: route.fullPath } }))

watch(
  () => auth.user?.userId,
  (userId) => {
    if (userId) admin.check()
  },
  { immediate: true },
)

// 변경 작업과 동기화는 다른 관리 화면을 보는 동안에도 끝날 수 있다.
// 동기화하는 동안 다른 작업이 끝나면 숫자만 다시 읽고, 동기화 상태는 끝났을 때 읽는다.
watch([() => admin.taskDone, () => admin.syncRunning], ([done, running], [doneBefore]) => {
  if (!admin.isAdmin) return
  if (!running) summary.value?.load()
  else if (done !== doneBefore) summary.value?.load({ sync: false })
})
</script>

<template>
  <div class="container page">
    <PageHeader title="관리자" />

    <div v-if="admin.isAdmin" class="admin">
      <nav class="admin__nav" aria-label="관리자 메뉴">
        <RouterLink v-for="m in MENU" :key="m.to" :to="m.to" class="admin__link">{{ m.label }}</RouterLink>
      </nav>
      <div class="admin__body">
        <AdminSummary ref="summary" />
        <RouterView />
      </div>
    </div>

    <EmptyState
      v-else-if="!auth.isLoggedIn"
      message="로그인이 필요해요."
      action-label="로그인하기"
      :action-to="loginTo"
    />
    <EmptyState
      v-else-if="admin.status === 'denied'"
      message="관리자만 볼 수 있는 화면이에요."
      description="관리자 계정으로 로그인했는지 확인해 주세요."
      action-label="마이페이지로 가기"
      action-to="/me"
    />
    <ErrorNotice
      v-else-if="admin.error"
      class="admin__state"
      :error="admin.error"
      retry
      :retrying="admin.status === 'checking'"
      @retry="admin.check"
    />
    <LoadingBlock v-else class="admin__state" label="관리자 권한을 확인하는 중" />
  </div>
</template>

<style scoped>
.admin {
  margin-top: 24px;
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  align-items: start;
  gap: 28px;
}

.admin__state {
  margin-top: 24px;
}

.admin__nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border-radius: var(--r-lg);
  background: var(--c-sage);
}

.admin__link {
  display: flex;
  align-items: center;
  min-height: var(--tap);
  padding: 0 14px;
  border-radius: var(--r-sm);
  color: var(--c-ink);
  font-weight: 500;
  text-decoration: none;
}
.admin__link:hover {
  background: var(--c-line);
}
.admin__link[aria-current='page'] {
  background: var(--c-pine);
  color: var(--c-white);
  font-weight: 700;
}

@media (max-width: 860px) {
  .admin {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }
  .admin__nav {
    flex-direction: row;
    flex-wrap: wrap;
    padding: 6px;
  }
}
</style>
