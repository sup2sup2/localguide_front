// 관리자 화면의 라벨, 조건 ↔ URL 쿼리, 결과 안내 문구
import { messageOf } from '@/api/errors'
import { PAGE_MAX, clipKeyword } from '@/components/contents/exploreQuery'
import { formatDate, formatDateTime, parseLocalDateTime } from '@/utils/format'

export const NICKNAME_QUERY_MAX = 12

export const PROVIDER_LABELS = { KAKAO: '카카오', GOOGLE: 'Google' }
export const VERIFICATION_LABELS = { NONE: '미인증', VERIFIED: '인증됨', EXPIRED: '기간 만료' }
export const VERIFICATION_OPTIONS = [
  { value: '', label: '전체' },
  ...Object.entries(VERIFICATION_LABELS).map(([value, label]) => ({ value, label })),
]
export const RECRUIT_STATUS_LABELS = { OPEN: '모집 중', CLOSED: '마감', CANCELED: '취소됨' }
export const SYNC_TYPE_LABELS = { INITIAL: '최초 적재', SCHEDULED: '정기', MANUAL: '수동' }
export const SYNC_STATUS_LABELS = { RUNNING: '실행 중', SUCCESS: '성공', FAILED: '실패' }
export const CONTENT_LABELS = { post: '추천 글', recruit: '모집 글', comment: '댓글' }
export const TAB_OPTIONS = Object.entries(CONTENT_LABELS).map(([value, label]) => ({ value, label }))

/** 표에 없는 값이 오면 받은 값을 그대로 보인다. */
export function labelOf(labels, value) {
  return Object.hasOwn(labels, value) ? labels[value] : value || ''
}

export function formatCount(n) {
  return typeof n === 'number' ? n.toLocaleString('ko-KR') : '0'
}

// ---- 쿼리 ----
function first(v) {
  const value = Array.isArray(v) ? v[0] : v
  return typeof value === 'string' ? value : ''
}

export function parsePage(value) {
  const raw = first(value)
  const page = /^\d+$/.test(raw) ? Number(raw) : 1
  return Math.min(Math.max(page, 1), PAGE_MAX)
}

/** 백엔드처럼 코드 포인트로 12자까지만 쓴다. */
export function clipNickname(value) {
  return Array.from(first(value).trim()).slice(0, NICKNAME_QUERY_MAX).join('').trim()
}

export function parseUserQuery(query = {}) {
  const status = first(query.verificationStatus).toUpperCase()
  return {
    nickname: clipNickname(query.nickname),
    verificationStatus: Object.hasOwn(VERIFICATION_LABELS, status) ? status : '',
    page: parsePage(query.page),
  }
}

/** postId는 댓글 탭에서 고른 추천 글이다. 개발용 샘플 글은 번호가 음수다. */
export function parseContentQuery(query = {}) {
  const tab = first(query.tab)
  const validTab = Object.hasOwn(CONTENT_LABELS, tab) ? tab : 'post'
  const postId = first(query.postId)
  return {
    tab: validTab,
    keyword: validTab === 'recruit' ? '' : clipKeyword(first(query.keyword)), // 모집 글 목록에는 검색이 없다
    postId: validTab === 'comment' && /^-?\d{1,19}$/.test(postId) ? postId : '',
    page: parsePage(query.page),
  }
}

/** 조건을 쿼리로. 빈 값과 기본값(1쪽, 추천 글 탭)은 뺀다. */
export function toAdminQuery(state) {
  const query = {}
  for (const [key, value] of Object.entries(state)) {
    if (!value || (key === 'page' && value === 1) || (key === 'tab' && value === 'post')) continue
    query[key] = String(value)
  }
  return query
}

// ---- 요청 결과 ----
/**
 * 서버가 처리했는지 알 수 없는 실패인지(타임아웃, 연결 끊김, 중간 서버가 만든 5xx).
 * 백엔드가 만든 오류에는 코드가 있고, 그때는 처리하지 않은 것이다.
 */
export function isOutcomeUnknown(error) {
  // 원 요청은 401로 거절됐고 토큰 재발급이 실패한 경우다(http.js가 재발급 오류를 대신 던진다)
  if (error?.cause?.config?.url === '/auth/refresh') return false
  return error?.status === 0 || (error?.status >= 500 && error.code === 'UNKNOWN')
}

/**
 * 바꾸는 요청이 실패했을 때의 안내
 * @returns {{tone: 'ok'|'warn'|'error', text: string}}
 */
export function failureNotice(error, notFoundText) {
  if (isOutcomeUnknown(error)) {
    return { tone: 'warn', text: '응답을 받지 못해 처리됐는지 알 수 없어요. 다시 누르기 전에 목록에서 확인해 주세요.' }
  }
  if (error?.status === 404 && notFoundText) return { tone: 'warn', text: notFoundText }
  return { tone: 'error', text: messageOf(error) }
}

/** 수동 동기화 결과 안내 */
export function syncNotice(outcome) {
  if (!outcome) return null
  const { result, error } = outcome
  if (!error) {
    const skipped = result?.skippedCount
      ? ` 지역을 알 수 없는 ${formatCount(result.skippedCount)}건은 저장하지 않았어요.`
      : ' 제외한 항목은 없어요.'
    return {
      tone: 'ok',
      text:
        `동기화를 마쳤어요. 신규 ${formatCount(result?.insertedCount)}건, 수정 ${formatCount(result?.updatedCount)}건, ` +
        `비노출 ${formatCount(result?.hiddenCount)}건이에요.${skipped}`,
    }
  }
  if (isOutcomeUnknown(error)) {
    return {
      tone: 'warn',
      text: '응답을 받지 못해 결과를 알 수 없어요. 서버에서 계속 실행 중일 수 있으니 잠시 뒤 이력에서 확인해 주세요.',
    }
  }
  if (error.code === 'INTERNAL_ERROR') {
    return { tone: 'error', text: '동기화가 도중에 실패했어요. 이력에서 오류 메시지를 확인해 주세요.' }
  }
  return { tone: 'error', text: messageOf(error) }
}

// ---- 동기화 이력 ----
/** "20261222" → "2026.12.22" */
export function formatTargetDate(value) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(value || '')
  return m ? `${m[1]}.${m[2]}.${m[3]}` : '없음'
}

const seconds = (date) => String(date.getSeconds()).padStart(2, '0')

/** 같은 날 끝났으면 끝 시각만 붙인다. 몇 초 만에 끝나기도 하므로 초까지 보인다. */
export function formatSyncPeriod(log) {
  const start = parseLocalDateTime(log.startedAt)
  const end = parseLocalDateTime(log.finishedAt)
  if (!start) return ''
  const from = `${formatDateTime(start)}:${seconds(start)}`
  if (!end) return `${from} ~`
  const to = `${formatDateTime(end)}:${seconds(end)}`
  return `${from} ~ ${formatDate(start) === formatDate(end) ? to.split(' ')[1] : to}`
}
