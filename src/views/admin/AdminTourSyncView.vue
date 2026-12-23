<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { getTourSyncLogs } from '@/api/admin'
import { useAdminStore } from '@/stores/admin'
import { seoulNow, toLocalIsoString } from '@/utils/format'
import AdminListState from '@/components/admin/AdminListState.vue'
import AdminNotice from '@/components/admin/AdminNotice.vue'
import {
  SYNC_STATUS_LABELS,
  SYNC_TYPE_LABELS,
  formatCount,
  formatSyncPeriod,
  formatTargetDate,
  labelOf,
  parsePage,
  syncNotice,
} from '@/components/admin/adminModel'
import { usePagedQuery } from '@/components/admin/usePagedQuery'
import BaseButton from '@/components/common/BaseButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'

const admin = useAdminStore()
const heading = ref(null)
const list = usePagedQuery({
  parse: (query) => ({ page: parsePage(query.page) }),
  // 받은 시각을 응답에 붙여 둔다. 이전 쪽의 보관된 목록이 다시 보일 때도 그 목록의 시각이 나온다
  fetch: async (state) => {
    const page = await getTourSyncLogs(state)
    return { ...page, loadedAt: toLocalIsoString(seoulNow()).slice(11) } // HH:mm:ss. 표의 시각과 같은 한국 시각
  },
})
const { items, result } = list
const notice = computed(() => syncNotice(admin.syncOutcome))
const confirmOpen = ref(false)

const statusBox = ref(null)

/** 새로고침 버튼으로 불러오는 중인지. 쪽 이동이나 동기화 뒤의 자동 갱신은 빼고 버튼에만 보인다 */
const refreshing = ref(false)
/** 지금 보이는 이력을 불러온 시각 */
const refreshedAt = ref('')
watch(result, (page) => {
  if (page) refreshedAt.value = page.loadedAt
})

async function refresh(event) {
  const target = event.currentTarget
  refreshing.value = true
  await list.reload()
  refreshing.value = false
  await nextTick()
  // 불러오는 동안 버튼이 꺼져 잃은 포커스를 되돌린다
  if (document.activeElement === document.body) target.focus()
}

async function run() {
  confirmOpen.value = false // 오래 걸리므로 창은 닫고 버튼에 진행 중을 보인다
  admin.runSync()
  // 시작 버튼은 실행 중에 꺼져 포커스를 잃으므로 진행 상태로 옮긴다
  await nextTick()
  statusBox.value?.focus()
}

watch(
  () => admin.syncRunning,
  (running) => {
    if (running || !admin.isAdmin) return
    if (document.activeElement === statusBox.value) heading.value?.focus() // 진행 문구가 비워진다
    list.reload()
  },
)
</script>

<template>
  <section class="section" aria-labelledby="admin-sync-title">
    <div class="section__head">
      <h2 id="admin-sync-title" ref="heading" tabindex="-1">TourAPI 동기화</h2>
      <div class="section__side">
        <div class="section__refreshed" role="status">
          <template v-if="refreshedAt">마지막 새로고침 {{ refreshedAt }}</template>
        </div>
        <div class="section__actions">
          <BaseButton variant="secondary" size="sm" :loading="refreshing" @click="refresh">이력 새로고침</BaseButton>
          <BaseButton size="sm" :loading="admin.syncRunning" @click="confirmOpen = true">
            {{ admin.syncRunning ? '동기화하는 중' : '지금 동기화' }}
          </BaseButton>
        </div>
      </div>
    </div>
    <p class="muted">서버에 정해 둔 시각에 자동으로도 실행돼요.</p>
    <!-- 알림 영역은 항상 두고 내용만 바꿔야 보조기기가 읽는다 -->
    <p ref="statusBox" class="muted" role="status" tabindex="-1">
      <template v-if="admin.syncRunning">동기화하고 있어요. 몇 분 걸릴 수 있고, 다른 관리 화면을 봐도 계속돼요.</template>
    </p>

    <AdminNotice :notice="notice" />

    <AdminListState class="section__list" :list="list" empty-message="동기화 이력이 없어요." @paged="heading?.focus()">
      <!-- 좁은 화면에서는 표만 가로로 넘긴다. 키보드로도 넘길 수 있게 포커스를 받는다 -->
      <p class="scroll-hint">표를 옆으로 밀면 나머지 항목이 보여요.</p>
      <div class="scroll" role="region" aria-label="동기화 이력 표" tabindex="0">
        <table class="logs">
          <thead>
            <tr>
              <th scope="col">유형</th>
              <th scope="col">기준일</th>
              <th scope="col">신규 / 수정 / 비노출</th>
              <th scope="col">상태</th>
              <th scope="col">시작 ~ 종료</th>
              <th scope="col">오류·참고 메시지</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="log in items" :key="log.syncId">
              <td>{{ labelOf(SYNC_TYPE_LABELS, log.syncType) }}</td>
              <td class="logs__date">{{ formatTargetDate(log.targetDate) }}</td>
              <td>
                {{ formatCount(log.insertedCount) }} / {{ formatCount(log.updatedCount) }} /
                {{ formatCount(log.hiddenCount) }}
              </td>
              <td>
                <span :class="['status', { 'status--failed': log.status === 'FAILED' }]">
                  {{ labelOf(SYNC_STATUS_LABELS, log.status) }}
                </span>
              </td>
              <td>{{ formatSyncPeriod(log) }}</td>
              <td class="logs__message">{{ log.errorMessage || '없음' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </AdminListState>

    <ConfirmDialog
      v-model:open="confirmOpen"
      title="지금 동기화할까요?"
      message="마지막 동기화 뒤에 바뀐 관광 정보를 받아 반영해요. 끝날 때까지 몇 분 걸릴 수 있어요."
      confirm-label="동기화 시작"
      @confirm="run"
    />
  </section>
</template>

<style scoped>
.section {
  margin-top: 36px;
}

.section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.section__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.section__refreshed {
  min-height: 1.5em; /* 시각이 나올 때 버튼이 밀리지 않게 */
  margin-bottom: 6px;
  font-size: var(--fs-sub);
  line-height: 1.5;
  text-align: right;
  color: var(--c-muted);
}

.section__list {
  container-type: inline-size;
  margin-top: 16px;
}

/* 표가 넘칠 때만 보인다 */
.scroll-hint {
  display: none;
  margin-bottom: 6px;
  font-size: var(--fs-sub);
  color: var(--c-muted);
}

.scroll {
  overflow-x: auto;
}

/* 760px은 아래 .logs의 가장 좁은 폭 */
@container (max-width: 759px) {
  .scroll-hint {
    display: block;
  }

  /* 더 볼 것이 남은 쪽의 가장자리에만 그림자를 보인다 */
  .scroll {
    background:
      linear-gradient(to right, var(--c-white) 30%, transparent) left / 36px 100% no-repeat local,
      linear-gradient(to left, var(--c-white) 30%, transparent) right / 36px 100% no-repeat local,
      linear-gradient(to right, rgb(34 48 43 / 0.22), transparent) left / 14px 100% no-repeat scroll,
      linear-gradient(to left, rgb(34 48 43 / 0.22), transparent) right / 14px 100% no-repeat scroll;
  }
}

.logs {
  width: 100%;
  min-width: 760px;
  border-collapse: collapse;
  font-size: var(--fs-sub);
}

.logs th,
.logs td {
  padding: 12px 10px;
  border-bottom: 1px solid var(--c-line);
  text-align: left;
  vertical-align: top;
}

.logs th {
  background: var(--c-sage);
  white-space: nowrap;
}

.logs__date {
  white-space: nowrap;
}

.logs__message {
  max-width: 260px;
}

.status {
  font-weight: 700;
  white-space: nowrap;
}

.status--failed {
  color: var(--c-error);
}

/* 버튼이 제목 아래로 내려오는 폭에서는 다른 글과 같이 왼쪽에 맞춘다 */
@media (max-width: 640px) {
  .section__refreshed {
    text-align: left;
  }

  .section__head {
    margin-bottom: 10px;
  }
}
</style>
