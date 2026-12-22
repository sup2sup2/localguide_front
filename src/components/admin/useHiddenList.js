import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getHiddenContents } from '@/api/admin'
import { PAGE_MAX } from '@/components/contents/exploreQuery'
import { useLoader } from '@/components/mypage/useLoader'
import { useAdminStore } from '@/stores/admin'

/**
 * 지금 탭 종류의 숨긴 콘텐츠 목록. AdminListState에 넘길 수 있게 usePagedQuery와 같은 모양으로 돌려준다.
 * - 쪽은 공개 목록의 URL 쿼리(page)와 섞이지 않게 여기에만 둔다.
 * - 종류가 바뀌면 1쪽부터 보이고, 늦게 온 이전 종류의 응답은 버린다.
 * - 복구하거나 지워서 마지막 쪽이 비었으면 있는 쪽으로 옮긴다.
 * @param {import('vue').Ref<import('@/api/admin').AdminContentType>} type
 */
export function useHiddenList(type) {
  const route = useRoute()
  const admin = useAdminStore()
  const ownPath = route.path

  const state = ref({ page: 1 })
  const key = computed(() => `${type.value}-${state.value.page}`)

  const loader = useLoader(async () => {
    const requested = key.value
    const page = await admin.guard(() => getHiddenContents(type.value, { page: state.value.page }))
    return { requested, page }
  })

  const result = computed(() => (loader.data.value?.requested === key.value ? loader.data.value.page : null))
  const items = computed(() => (Array.isArray(result.value?.content) ? result.value.content : []))
  const totalPages = computed(() => Math.min(result.value?.totalPages ?? 0, PAGE_MAX))

  function update({ page }) {
    state.value = { page }
    loader.load()
  }

  watch(
    type,
    () => {
      if (route.path !== ownPath) return // 다른 화면으로 떠나는 중
      loader.error.value = null // 이전 종류의 오류다
      update({ page: 1 })
    },
    { immediate: true },
  )

  watch(result, (r) => {
    if (!r) return
    const last = Math.max(totalPages.value, 1)
    if (state.value.page > last) update({ page: last })
  })

  return { state, result, items, totalPages, loading: loader.loading, error: loader.error, update, reload: loader.load }
}
