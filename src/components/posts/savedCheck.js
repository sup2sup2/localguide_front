/** 제목 등이 같은 글 가운데 상세까지 읽을 최근 글 수. 방금 보낸 글은 가장 최근이므로 앞의 몇 개만 본다 */
export const DETAIL_MAX = 5

/**
 * 결과를 모르는 등록 요청이 실제로 저장됐는지 내 글에서 찾는다. 목록 한 번과 비슷한 글의 상세만 읽는다.
 * @template B
 * @param {Object} kind
 * @param {() => Promise<Array<object>>} kind.list 내 글 전체(최신순)
 * @param {(id: string) => Promise<object>} kind.detail
 * @param {(row: object) => string} kind.idOf
 * @param {(row: object, body: B) => boolean} kind.similar 목록의 값만으로 거른다
 * @param {(detail: object, body: B) => boolean} kind.matches
 * @param {B[]} sent 결과를 모르는 요청의 본문
 * @returns {Promise<{ids: string[], found: Array<{id: string, title: string, createdAt: string, saved: object, body: B, sure: boolean}>}>}
 *   ids는 지금 있는 내 글 전체. sure는 이번에 올린 사진이 붙어 있어 틀림없는지(사진은 한 글에만 붙는다)
 */
export async function findSaved(kind, sent) {
  const rows = await kind.list()
  const near = rows.filter((row) => sent.some((body) => kind.similar(row, body))).slice(0, DETAIL_MAX)
  const details = await Promise.all(
    near.map((row) =>
      kind.detail(kind.idOf(row)).catch((e) => {
        if (e?.status === 404) return null // 그사이 지워졌다
        throw e
      }),
    ),
  )
  const found = []
  for (const saved of details) {
    const body = saved && sent.find((b) => kind.matches(saved, b))
    if (!body) continue
    const { title, createdAt } = saved
    found.push({ id: kind.idOf(saved), title, createdAt, saved, body, sure: !!body.fileIds?.length })
  }
  return { ids: rows.map(kind.idOf), found }
}
