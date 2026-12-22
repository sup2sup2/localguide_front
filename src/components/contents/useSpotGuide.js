import { computed, toValue, watch } from 'vue'
import { getTourSpotGuide } from '@/api/tourSpots'
import { useLoader } from '@/components/mypage/useLoader'

/**
 * AI가 정리한 관광지 소개. wanted가 참이 되면 부른다.
 * @param {import('vue').MaybeRefOrGetter<string>} spotId
 * @param {import('vue').MaybeRefOrGetter<boolean>} wanted
 */
export function useSpotGuide(spotId, wanted) {
  // 응답이 어느 장소의 것인지 함께 보관한다(주소의 spotId가 바뀌는 경우)
  const loader = useLoader(async () => {
    const id = toValue(spotId)
    return { id, guide: await getTourSpotGuide(id) }
  })
  watch(
    [() => toValue(spotId), () => toValue(wanted)],
    ([, want]) => {
      if (want) loader.load()
    },
    { immediate: true },
  )

  const guide = computed(() => {
    const d = loader.data.value
    return toValue(wanted) && d?.id === toValue(spotId) ? d.guide : null
  })
  const loading = computed(() => toValue(wanted) && loader.loading.value)
  // 다시 부르는 동안에는 앞 요청의 오류를 보이지 않는다
  const error = computed(() => (toValue(wanted) && !loader.loading.value ? loader.error.value : null))
  return { guide, loading, error, retry: loader.load }
}
