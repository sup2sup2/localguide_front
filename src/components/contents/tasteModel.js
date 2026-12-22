// 추천도: 관광지가 회원이 담거나 좋아한 곳과 얼마나 비슷한지. 계산은 서버가 하고 여기서는 문구만 만든다.

const LABELS = {
  GOOD: '잘 맞아요',
  SIMILAR: '조금 비슷해요',
  DIFFERENT: '평소와 달라요',
  UNKNOWN: '아직 몰라요',
}

/** 추천도 눈금에서 채울 칸 수(3칸) */
const STEPS = { GOOD: 3, SIMILAR: 2, DIFFERENT: 1, UNKNOWN: 0 }

/** 서버가 판단하는 데 필요한 장소 수(SpotTasteService.MIN_PLACES) */
const MIN_PLACES = 3

function unknownReason({ placeCount, feature }) {
  if (placeCount < MIN_PLACES) {
    return '코스를 저장하거나 현지인 노트에 좋아요를 누르면, 내 취향에 맞는 곳인지 알려 드려요.'
  }
  if (!feature) return '이 장소가 어떤 곳인지 알 만한 정보가 아직 부족해요.'
  return '지금까지 고른 곳만으로는 취향을 알기 어려워요. 코스를 더 저장하면 알려 드려요.'
}

function reason(taste) {
  const { level, placeCount, saved, feature, shared, usual, region } = taste
  if (saved) return '이미 코스에 담거나 좋아한 곳이에요.'
  if (level === 'UNKNOWN') return unknownReason(taste)
  if (level === 'DIFFERENT') return `평소에는 ${usual.name} 쪽을 많이 골랐는데, 이곳은 ${feature} 쪽이에요.`
  if (shared) {
    const same = `지금까지 고른 ${placeCount}곳 가운데 ${shared.count}곳이 이곳처럼 ${shared.name} 쪽이에요.`
    return region ? `${same} ${region.name}에서는 ${region.count}곳을 골랐어요.` : same
  }
  const near = `지금까지 고른 ${placeCount}곳 가운데 ${region.count}곳이 이곳처럼 ${region.name}에 있어요.`
  return feature && usual ? `${near} 다만 평소에는 ${usual.name} 쪽을 더 많이 골랐어요.` : near
}

/**
 * @param {import('@/api/tourSpots').SpotTaste|null|undefined} taste
 * @returns {{label: string, steps: number, reason: string, known: boolean}|null} 모르는 단계면 null
 */
export function describeTaste(taste) {
  if (!taste || !LABELS[taste.level]) return null
  return {
    label: LABELS[taste.level],
    steps: STEPS[taste.level],
    reason: reason(taste),
    known: taste.level !== 'UNKNOWN',
  }
}
