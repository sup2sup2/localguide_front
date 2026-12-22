// 콘텐츠 숨김·복구·삭제. 결과 안내를 돌려주고 "이 브라우저에서 숨긴 항목" 기록을 맞춘다.
import { deleteContent, toggleContentHidden } from '@/api/admin'
import { CONTENT_LABELS, isOutcomeUnknown } from './adminModel'
import {
  findHiddenRecord,
  putHiddenRecord,
  removeDeletedRecords,
  removeHiddenRecord,
  saveHiddenRecord,
} from './hiddenRecords'

/** @typedef {{type: 'post'|'recruit'|'comment', id: string, title: string, postId?: string, parentId?: string}} ContentTarget */

const NOT_SAVED = ' 이 브라우저에 기록을 저장하지 못했어요. 새로고침하면 아래 목록의 내용이 실제와 다를 수 있어요.'

function notice(tone, text, saved) {
  return saved ? { tone, text } : { tone: 'warn', text: text + NOT_SAVED }
}

function gone(adminId, item) {
  const saved = removeDeletedRecords(adminId, item)
  return notice('warn', `이미 지워진 ${CONTENT_LABELS[item.type]}이에요.`, saved)
}

/**
 * 요청 전에 "확인 필요"로 적어 둔다. 응답 전에 새로고침하거나 탭을 닫아도 무엇을 바꾸려 했는지 남는다.
 * @returns {() => void} 요청 전 기록으로 되돌리는 함수. 그사이 다른 탭이 바꾼 기록은 건드리지 않는다
 */
function markPending(adminId, item) {
  const before = findHiddenRecord(adminId, item)
  saveHiddenRecord(adminId, item, { uncertain: true })
  const pendingAt = findHiddenRecord(adminId, item)?.hiddenAt
  return () => {
    const now = findHiddenRecord(adminId, item)
    if (!now?.uncertain || now.hiddenAt !== pendingAt) return
    if (before) putHiddenRecord(adminId, before)
    else removeHiddenRecord(adminId, item)
  }
}

/**
 * 숨기거나 복구한다. API가 토글이라 다른 관리자가 먼저 바꿨으면 의도와 반대가 될 수 있으므로
 * 응답의 hidden으로만 상태를 정하고, 다시 보내지 않는다.
 * @param {string} adminId 요청을 시작한 관리자
 * @param {ContentTarget} item
 * @param {boolean} wantHidden 숨기려는지(true), 복구하려는지(false)
 */
export async function changeHidden(adminId, item, wantHidden) {
  const undoPending = markPending(adminId, item)
  let hidden
  try {
    hidden = (await toggleContentHidden(item.type, item.id))?.hidden
  } catch (e) {
    if (e?.status === 404) return gone(adminId, item)
    if (!isOutcomeUnknown(e)) {
      undoPending() // 서버가 처리하지 않았다
      throw e
    }
  }
  if (typeof hidden !== 'boolean') {
    // 실제로 숨겨졌다면 여기 말고는 되돌릴 길이 없으므로 확인이 필요한 항목으로 남긴다
    const saved = saveHiddenRecord(adminId, item, { uncertain: true })
    const text = `응답을 받지 못해 ${wantHidden ? '숨겨졌는지' : '복구됐는지'} 알 수 없어요. 다시 누르기 전에 공개 목록에 보이는지 확인해 주세요.`
    return notice('warn', text, saved)
  }
  const saved = hidden ? saveHiddenRecord(adminId, item) : removeHiddenRecord(adminId, item)
  if (hidden === wantHidden) {
    if (hidden) return notice('ok', '숨겼어요.', saved)
    // 댓글은 달린 글이나 원래 댓글이 숨겨져 있으면 복구해도 보이지 않는다
    const text =
      item.type === 'comment'
        ? '댓글을 복구했어요. 달린 글이나 원래 댓글이 숨겨져 있으면 그것도 복구해야 보여요.'
        : '복구해서 다시 공개됐어요.'
    return notice('ok', text, saved)
  }
  return hidden
    ? notice('warn', '이미 복구된 항목이라 이번 요청으로 다시 숨겨졌어요. 공개하려면 한 번 더 복구해 주세요.', saved)
    : notice('warn', '이미 숨겨진 항목이라 이번 요청으로 다시 공개됐어요. 숨기려면 한 번 더 숨겨 주세요.', saved)
}

/** 영구 삭제한다. @param {string} adminId @param {ContentTarget} item */
export async function removeContent(adminId, item) {
  try {
    await deleteContent(item.type, item.id)
  } catch (e) {
    if (e?.status === 404) return gone(adminId, item)
    throw e
  }
  return notice('ok', `${CONTENT_LABELS[item.type]}을 지웠어요.`, removeDeletedRecords(adminId, item))
}

/** 서버에 보내지 않고 이 브라우저의 기록만 지운다. */
export function forgetRecord(adminId, item) {
  return notice('ok', '기록만 지웠어요. 숨김 상태는 바뀌지 않았어요.', removeHiddenRecord(adminId, item))
}
