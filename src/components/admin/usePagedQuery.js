import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PAGE_MAX, sameQuery } from '@/components/contents/exploreQuery'
import { useLoader } from '@/components/mypage/useLoader'
import { useAdminStore } from '@/stores/admin'
import { toAdminQuery } from './adminModel'

/**
 * 조건을 URL 쿼리에 두는 관리자 목록.
 * - 잘못된 쿼리는 바로잡고(replace), 늦게 온 이전 조건의 응답은 버린다.
 * - 지워서 마지막 쪽이 비었으면 있는 쪽으로 옮긴다.
 * @template {{page: number}} S
 * @param {{parse: (query: object) => S, fetch: (state: S) => Promise<object>, skip?: (state: S) => boolean}} options
 *   skip이 true인 조건에서는 목록을 불러오지 않는다
 */
export function usePagedQuery({ parse, fetch, skip = () => false }) {
  const route = useRoute()
  const router = useRouter()
  const admin = useAdminStore()
  const ownPath = route.path

  const state = computed(() => parse(route.query))
  const key = computed(() => JSON.stringify(state.value))

  const loader = useLoader(async () => {
    const requested = key.value
    const page = await admin.guard(() => fetch(state.value))
    return { requested, page }
  })

  const result = computed(() => (loader.data.value?.requested === key.value ? loader.data.value.page : null))
  const items = computed(() => (Array.isArray(result.value?.content) ? result.value.content : []))
  const total = computed(() => result.value?.totalElements ?? 0)
  const totalPages = computed(() => Math.min(result.value?.totalPages ?? 0, PAGE_MAX))

  /** 조건을 바꾼다. page를 주지 않으면 1쪽으로 돌린다. */
  function update(patch, { replace = false } = {}) {
    const location = { path: ownPath, query: toAdminQuery({ ...state.value, page: 1, ...patch }) }
    return replace ? router.replace(location) : router.push(location)
  }

  async function reload() {
    if (!skip(state.value)) await loader.load()
  }

  watch(
    () => route.query,
    (query) => {
      if (route.path !== ownPath) return // 다른 화면으로 떠나는 중
      const canonical = toAdminQuery(parse(query))
      if (sameQuery(canonical, query)) reload()
      else router.replace({ path: ownPath, query: canonical })
    },
    { immediate: true },
  )

  watch(result, (r) => {
    if (!r || skip(state.value)) return
    const last = Math.max(totalPages.value, 1)
    if (state.value.page > last) update({ page: last }, { replace: true })
  })

  return { state, result, items, total, totalPages, loading: loader.loading, error: loader.error, update, reload }
}
