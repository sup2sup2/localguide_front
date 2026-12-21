/**
 * 쿼리 파라미터에서 빈 값(undefined, null, '')을 뺀다.
 * @param {Record<string, any>} params
 * @returns {Record<string, any>}
 */
export function compactParams(params = {}) {
  const out = {}
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    out[k] = v
  }
  return out
}
