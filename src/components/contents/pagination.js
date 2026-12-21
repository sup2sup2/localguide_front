/**
 * 쪽 번호 목록. 처음·끝 쪽과 현재 쪽 앞뒤(siblings)만 보이고, 사이는 생략 표시로 줄인다.
 * 생략 표시가 숨길 쪽이 하나뿐이면 그 번호를 그대로 보인다.
 * @param {number} current 1부터
 * @param {number} total 전체 쪽 수
 * @param {number} [siblings]
 * @returns {Array<number|'gap-start'|'gap-end'>}
 */
export function pageItems(current, total, siblings = 1) {
  if (!Number.isInteger(total) || total < 1) return []
  const cur = Math.min(Math.max(1, Math.trunc(current) || 1), total)
  // 처음, 끝, 현재, 앞뒤 siblings, 생략 표시 2개
  const slots = siblings * 2 + 5
  if (total <= slots) return Array.from({ length: total }, (_, i) => i + 1)

  let start = Math.max(2, cur - siblings)
  let end = Math.min(total - 1, cur + siblings)
  // 가장자리 가까이에서도 같은 개수가 보이도록 넓힌다
  const span = siblings * 2 + 2
  if (cur - siblings <= 3) {
    start = 2
    end = Math.max(end, 1 + span)
  }
  if (cur + siblings >= total - 2) {
    end = total - 1
    start = Math.min(start, total - span)
  }

  const items = [1]
  if (start > 2) items.push('gap-start')
  for (let p = start; p <= end; p++) items.push(p)
  if (end < total - 1) items.push('gap-end')
  items.push(total)
  return items
}
