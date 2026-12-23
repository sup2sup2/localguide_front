// 콘텐츠 숨김·복구·삭제. 실행하고 결과 안내를 돌려준다.
import { deleteContent, setContentHidden } from '@/api/admin'
import { isCommitUnknown } from '@/api/errors'
import { CONTENT_LABELS, unknownReason } from './adminModel'

/** @typedef {{type: import('@/api/admin').AdminContentType, id: string, title: string}} ContentTarget */

const gone = (item) => ({ tone: 'warn', text: `이미 지워진 ${CONTENT_LABELS[item.type]}이에요.` })

/**
 * 숨기거나 복구한다. 이미 그 상태여도 성공한다.
 * @param {ContentTarget} item
 * @param {boolean} hidden 숨기려는지(true), 복구하려는지(false)
 */
export async function changeHidden(item, hidden) {
  try {
    await setContentHidden(item.type, item.id, hidden)
  } catch (e) {
    if (e?.status === 404) return gone(item)
    if (!isCommitUnknown(e)) throw e // 서버가 처리하지 않았다
    return {
      tone: 'warn',
      text:
        `${unknownReason(e)} ${hidden ? '숨겨졌는지' : '복구됐는지'} 알 수 없어요. ` +
        `"숨긴 ${CONTENT_LABELS[item.type]}"을 확인하고, 그대로면 다시 눌러 주세요.`,
    }
  }
  if (hidden) return { tone: 'ok', text: '숨겼어요.' }
  // 댓글은 달린 글이나 원래 댓글이 숨겨져 있으면 복구해도 보이지 않는다
  const text =
    item.type === 'comment'
      ? '댓글을 복구했어요. 달린 글이나 원래 댓글이 숨겨져 있으면 그것도 복구해야 보여요.'
      : '복구해서 다시 공개됐어요.'
  return { tone: 'ok', text }
}

/** 영구 삭제한다. @param {ContentTarget} item */
export async function removeContent(item) {
  try {
    await deleteContent(item.type, item.id)
  } catch (e) {
    if (e?.status === 404) return gone(item)
    throw e
  }
  return { tone: 'ok', text: `${CONTENT_LABELS[item.type]}을 지웠어요.` }
}
