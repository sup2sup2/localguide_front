<script setup>
// usePagedQuery 목록의 공통 상태: 오류, 불러오는 중, 비었음, 목록(기본 슬롯)과 쪽 이동
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorNotice from '@/components/common/ErrorNotice.vue'
import LoadingBlock from '@/components/common/LoadingBlock.vue'
import PaginationNav from '@/components/contents/PaginationNav.vue'

defineProps({
  /** usePagedQuery()의 반환값 */
  list: { type: Object, required: true },
  emptyMessage: { type: String, required: true },
  /** 한 화면에 목록이 둘이면 쪽 이동을 구분할 이름 */
  pagerLabel: { type: String, default: undefined },
})

const emit = defineEmits(['paged'])

async function go(list, page) {
  await list.update({ page })
  emit('paged')
}
</script>

<template>
  <div :aria-busy="list.loading.value ? 'true' : undefined">
    <ErrorNotice
      v-if="list.error.value"
      :error="list.error.value"
      retry
      :retrying="list.loading.value"
      @retry="list.reload"
    />
    <LoadingBlock v-else-if="!list.result.value" :lines="5" label="목록을 불러오는 중" />
    <EmptyState v-else-if="!list.items.value.length" :message="emptyMessage" />
    <template v-else>
      <slot />
      <PaginationNav
        class="pager"
        :label="pagerLabel"
        :page="list.state.value.page"
        :total-pages="list.totalPages.value"
        :disabled="list.loading.value"
        @change="go(list, $event)"
      />
    </template>
  </div>
</template>

<style scoped>
.pager {
  margin-top: 28px;
}
</style>
