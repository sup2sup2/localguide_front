// 콘텐츠 숨김·복구·삭제. 실행하고 결과 안내를 돌려준다.
import { deleteContent, toggleContentHidden } from '@/api/admin'
import { CONTENT_LABELS, isOutcomeUnknown } from './adminModel'

/** @typedef {{type: import('@/api/admin').AdminContentType, id: string, title: string}} ContentTarget */

const gone = (item) => ({ tone: 'warn', text: `이미 지워진 ${CONTENT_LABELS[item.type]}이에요.` })

/**
 * 숨기거나 복구한다. API가 토글이라 다른 관리자가 먼저 바꿨으면 의도와 반대가 될 수 있으므로
 * 응답의 hidden으로만 상태를 정하고, 다시 보내지 않는다.
 * @param {ContentTarget} item
 * @param {boolean} wantHidden 숨기려는지(true), 복구하려는지(false)
 */
export async function changeHidden(item, wantHidden) {
  let hidden
  try {
    hidden = (await toggleContentHidden(item.type, item.id))?.hidden
  } catch (e) {
    if (e?.status === 404) return gone(item)
    if (!isOutcomeUnknown(e)) throw e // 서버가 처리하지 않았다
  }
  if (typeof hidden !== 'boolean') {
    return {
      tone: 'warn',
      text:
        `응답을 받지 못해 ${wantHidden ? '숨겨졌는지' : '복구됐는지'} 알 수 없어요. ` +
        `다시 누르기 전에 새로고침해 "숨긴 ${CONTENT_LABELS[item.type]}"에 있는지 확인해 주세요.`,
    }
  }
  if (hidden === wantHidden) {
    if (hidden) return { tone: 'ok', text: '숨겼어요.' }
    // 댓글은 달린 글이나 원래 댓글이 숨겨져 있으면 복구해도 보이지 않는다
    const text =
      item.type === 'comment'
        ? '댓글을 복구했어요. 달린 글이나 원래 댓글이 숨겨져 있으면 그것도 복구해야 보여요.'
        : '복구해서 다시 공개됐어요.'
    return { tone: 'ok', text }
  }
  return {
    tone: 'warn',
    text: hidden
      ? '이미 복구된 항목이라 이번 요청으로 다시 숨겨졌어요. 공개하려면 한 번 더 복구해 주세요.'
      : '이미 숨겨진 항목이라 이번 요청으로 다시 공개됐어요. 숨기려면 한 번 더 숨겨 주세요.',
  }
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
