// 이 브라우저에서 숨긴 항목의 기록. 숨긴 글을 조회하는 API가 없어, 복구하려면 무엇을 숨겼는지 알아야 한다.
// 관리자 회원 ID별로 localStorage에 두고, 저장소를 못 쓰면 이 탭의 메모리에만 둔다.
import { CONTENT_LABELS } from './adminModel'

/**
 * @typedef {Object} HiddenRecord
 * @property {'post'|'recruit'|'comment'} type
 * @property {string} id
 * @property {string} title 제목 또는 댓글 앞부분
 * @property {string} hiddenAt ISO 시각
 * @property {boolean} uncertain 응답을 받지 못해 실제로 숨겨졌는지 모름
 * @property {string} [postId] 댓글이 달린 글
 * @property {string} [parentId] 대댓글의 원래 댓글
 */

const PREFIX = 'masil-admin-hidden:'
/**
 * 브라우저에 저장하지 못한 변경. 목록 전체가 아니라 항목별 변경만 두어, 나중에 저장할 때 그사이 다른 탭이
 * 바꾼 기록과 합칠 수 있게 한다. record가 null이면 뺀 것이다.
 * @type {Map<string, Map<string, {record: HiddenRecord|null, at: string}>>}
 */
const unsaved = new Map()

export const hiddenRecordsKey = (adminId) => `${PREFIX}${adminId}`

const isId = (v) => typeof v === 'string' && /^\d+$/.test(v)
const keyOf = (r) => `${r.type}-${r.id}`
const sameItem = (a, b) => keyOf(a) === keyOf(b)

function clean(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  return list.flatMap((r) => {
    if (!r || !Object.hasOwn(CONTENT_LABELS, r.type) || !isId(r.id) || seen.has(keyOf(r))) return []
    seen.add(keyOf(r))
    return [
      {
        type: r.type,
        id: r.id,
        title: typeof r.title === 'string' ? r.title : '',
        hiddenAt: typeof r.hiddenAt === 'string' ? r.hiddenAt : '',
        uncertain: r.uncertain === true,
        ...(isId(r.postId) && { postId: r.postId }),
        ...(isId(r.parentId) && { parentId: r.parentId }),
      },
    ]
  })
}

/** 저장소가 막혔으면 던지고, 값이 깨졌으면 빈 목록으로 본다. */
function readStored(adminId) {
  const raw = localStorage.getItem(hiddenRecordsKey(adminId))
  try {
    return clean(JSON.parse(raw))
  } catch {
    return []
  }
}

/** 저장된 기록에 이 탭의 변경을 얹는다. 변경한 뒤에 다른 탭이 같은 항목을 다시 숨겼으면 그 기록을 따른다. */
function merge(stored, changes) {
  const merged = new Map(stored.map((r) => [keyOf(r), r]))
  for (const [key, { record, at }] of changes ?? []) {
    if (merged.get(key)?.hiddenAt > at) continue
    if (record) merged.set(key, record)
    else merged.delete(key)
  }
  return [...merged.values()].sort((a, b) => b.hiddenAt.localeCompare(a.hiddenAt))
}

/** 최근에 숨긴 것부터. @returns {HiddenRecord[]} */
export function readHiddenRecords(adminId) {
  if (!adminId) return []
  let stored = []
  try {
    stored = readStored(adminId)
  } catch {
    // 저장소를 못 쓰면 이 탭의 변경만 보인다
  }
  return merge(stored, unsaved.get(adminId))
}

export function findHiddenRecord(adminId, item) {
  return readHiddenRecords(adminId).find((r) => sameItem(r, item)) ?? null
}

/** 지금 이 브라우저에 기록을 저장할 수 있는지 */
export function canSaveRecords() {
  const key = `${PREFIX}probe`
  try {
    localStorage.setItem(key, 'x'.repeat(500)) // 용량이 거의 찬 경우도 걸리게 기록 한 건만큼 써 본다
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

/**
 * 항목별 변경을 최신 저장 값과 합쳐 저장한다.
 * @param {Array<[string, HiddenRecord|null]>} changes
 * @returns {boolean} 브라우저에 저장했는지. false면 새로고침할 때 사라진다
 */
function write(adminId, changes) {
  const now = new Date().toISOString()
  const current = new Map(readHiddenRecords(adminId).map((r) => [keyOf(r), r.hiddenAt]))
  const all = new Map(unsaved.get(adminId))
  for (const [key, record] of changes) {
    // 시계가 뒤로 맞춰졌거나 저장된 시각이 깨졌어도, 지금 보이는 기록보다는 이번 변경이 나중이다
    const seenAt = current.get(key) ?? ''
    all.set(key, { record, at: seenAt > now ? seenAt : now })
  }
  try {
    localStorage.setItem(hiddenRecordsKey(adminId), JSON.stringify(merge(readStored(adminId), all)))
    unsaved.delete(adminId)
    return true
  } catch {
    unsaved.set(adminId, all)
    return false
  }
}

/** 같은 항목의 기록이 있으면 바꾼다. @returns {boolean} 브라우저에 저장했는지 */
export function saveHiddenRecord(adminId, item, { uncertain = false } = {}) {
  return putHiddenRecord(adminId, { ...item, uncertain, hiddenAt: new Date().toISOString() })
}

/** 숨긴 시각까지 그대로 넣는다(요청 전 기록으로 되돌릴 때). @returns {boolean} 브라우저에 저장했는지 */
export function putHiddenRecord(adminId, item) {
  const [record] = clean([item])
  return !!record && write(adminId, [[keyOf(record), record]])
}

/** 기록에서 뺀다. @returns {boolean} 브라우저에 저장했는지 */
export function removeHiddenRecord(adminId, item) {
  return removeWhere(adminId, (r) => sameItem(r, item))
}

/** 지운 항목과 함께 사라진 댓글·대댓글까지 기록에서 뺀다. @returns {boolean} 브라우저에 저장했는지 */
export function removeDeletedRecords(adminId, { type, id }) {
  return removeWhere(
    adminId,
    (r) =>
      sameItem(r, { type, id }) ||
      (type === 'post' && r.postId === id) ||
      (type === 'comment' && r.parentId === id),
  )
}

function removeWhere(adminId, match) {
  const removed = readHiddenRecords(adminId).filter(match)
  return !removed.length || write(adminId, removed.map((r) => [keyOf(r), null]))
}
