// 에러 코드 → 사용자 안내 문구.
// 원칙: 무엇이 잘못됐고 어떻게 하면 되는지를 짧게. 사과하지 않는다.

export const ERROR_MESSAGES = {
  // 공통·요청 형식
  INVALID_REQUEST: '입력값을 확인해 주세요. 빠졌거나 형식이 맞지 않는 값이 있어요.',
  INVALID_PAGE_REQUEST: '목록 조건이 올바르지 않아요. 조건을 바꿔 다시 찾아 주세요.',
  KEYWORD_TOO_LONG: '검색어는 100자 이내로 입력해 주세요.',
  INVALID_NICKNAME: '닉네임은 한글, 영문, 숫자로 2~12자까지 쓸 수 있어요.',
  EMPTY_FILE: '빈 파일은 올릴 수 없어요. 내용이 있는 파일을 골라 주세요.',
  UNSUPPORTED_FILE_TYPE: '올릴 수 없는 파일 형식이에요. jpg, png, gif, webp, pdf, txt, zip 파일만 올릴 수 있어요.',
  PLACE_REGION_MISMATCH: '고른 장소가 글을 쓰는 동네 밖이에요. 그 동네 안에 있는 장소를 골라 주세요.',
  REGION_MISMATCH: '지금 위치가 고른 동네와 달라요. 그 동네에 있을 때 다시 인증해 주세요.',

  // 인증
  UNAUTHORIZED: '로그인이 필요해요. 다시 로그인해 주세요.',
  INVALID_REFRESH_TOKEN: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  REFRESH_TOKEN_REUSED: '보안을 위해 로그아웃됐어요. 다시 로그인해 주세요.',
  SIGNUP_SESSION_EXPIRED: '가입 시간이 지났어요. 소셜 로그인부터 다시 진행해 주세요.',
  FORBIDDEN: '이 작업을 할 권한이 없어요.',
  INVALID_ORIGIN: '허용되지 않은 주소에서 보낸 요청이에요. http://localhost:5173 으로 접속해 주세요.',
  LOCAL_VERIFICATION_REQUIRED: '현지인 인증이 필요해요. 마이페이지에서 동네를 인증해 주세요.',
  MEMBER_MISMATCH: '다른 계정으로 로그인된 상태예요. 새로고침한 뒤 다시 시도해 주세요.',

  // 없음
  PLACE_NOT_FOUND: '관광지 정보를 찾을 수 없어요. 목록에서 다시 골라 주세요.',
  WALK_ROUTE_NOT_FOUND: '걸어서 갈 수 있는 길을 찾지 못했어요. 장소를 바꾸거나 이동 수단을 자동차로 바꿔 보세요.',
  ROUTE_NOT_FOUND: '경로를 찾을 수 없어요. 출발지, 도착지, 경유지를 바꿔 보세요.',
  NOT_FOUND: '찾는 내용이 없어요. 삭제됐거나 볼 수 없는 항목이에요.',
  VIDEO_NOT_AVAILABLE: '볼 수 없는 영상이에요. 공개된 유튜브 영상인지 확인해 주세요.',
  FILE_NOT_FOUND: '파일을 찾을 수 없어요. 삭제됐거나 볼 수 없는 파일이에요.',

  // 상태 충돌
  DUPLICATE_NICKNAME: '이미 쓰고 있는 닉네임이에요. 다른 닉네임을 입력해 주세요.',
  NICKNAME_GENERATION_FAILED: '닉네임을 만들지 못했어요. 처음부터 다시 가입해 주세요.',
  COURSE_IN_USE: '글에 연결된 코스라 지울 수 없어요. 글에서 코스를 먼저 빼 주세요.',
  RECRUIT_NOT_OPEN: '마감됐거나, 취소됐거나, 이미 시작한 투어예요. 새로고침해 지금 상태를 확인해 주세요.',
  RECRUIT_FULL: '정원이 가득 찼어요.',
  RECRUIT_EDIT_RESTRICTED: '승인한 참여자가 있어 투어 일시, 모이는 곳, 참가비를 바꾸거나 정원을 승인 인원보다 줄일 수 없어요.',
  ALREADY_APPLIED: '이미 신청한 투어예요. 거절된 신청은 다시 할 수 없어요.',
  APPLICATION_NOT_PENDING: '이미 처리했거나 신청자가 취소한 신청이에요.',
  PAYMENT_NOT_ALLOWED: '결제할 수 있는 신청이 아니에요. 승인된 신청인지, 참가비가 있는 투어인지 확인해 주세요.',
  ALREADY_PAID: '이미 참가비를 결제했어요.',
  PAYMENT_IN_PROGRESS: '결제 결과를 확인하고 있어요. 새로 결제하지 말고 잠시 뒤 다시 확인해 주세요.',
  PAYMENT_REJECTED: '결제가 승인되지 않았어요. 카드 상태를 확인하거나 다른 카드로 결제해 주세요.',
  CHAT_ROOM_READ_ONLY: '읽기 전용 대화방이라 메시지를 보낼 수 없어요.',
  CHAT_PARTNER_LEFT:
    '상대가 대화방을 나가 메시지를 보낼 수 없어요. 문의한 회원이 투어 화면에서 "가이드에게 문의하기"를 다시 누르면 이어서 대화할 수 있어요.',
  ADMIN_ACCOUNT_PROTECTED: '관리자 계정은 강제 탈퇴할 수 없어요.',
  TOUR_SYNC_UNAVAILABLE:
    '지금은 동기화를 실행할 수 없어요. 이미 실행 중이면 끝난 뒤에 다시 하고, 아니면 서버의 API 키와 최초 적재 여부를 확인해 주세요.',

  // 요청 형식(드묾)
  METHOD_NOT_ALLOWED: '지원하지 않는 요청이에요. 새로고침한 뒤 다시 시도해 주세요.',
  NOT_ACCEPTABLE: '지원하지 않는 요청이에요. 새로고침한 뒤 다시 시도해 주세요.',
  PAYLOAD_TOO_LARGE: '파일이 너무 커요. 10MB 이하 파일을 올려 주세요.',
  UNSUPPORTED_MEDIA_TYPE: '지원하지 않는 형식으로 보냈어요. 새로고침한 뒤 다시 시도해 주세요.',

  // 서버·외부
  TMAP_UNAVAILABLE: '지도 서비스를 지금 쓸 수 없어요. 잠시 뒤 다시 시도해 주세요.',
  PLACE_GUIDE_UNAVAILABLE: 'AI 소개를 지금 볼 수 없어요. 잠시 뒤 다시 시도해 주세요.',
  VIDEO_ANALYSIS_LIMITED:
    '지금은 영상을 더 볼 수 없어요. 다른 영상을 보는 중이면 끝난 뒤에, 하루 10번을 다 썼으면 내일 다시 해 주세요.',
  VIDEO_ANALYSIS_UNAVAILABLE: '영상 분석을 지금 쓸 수 없어요. 잠시 뒤 다시 시도해 주세요.',
  CHAT_SUMMARY_LIMITED:
    '지금은 대화를 더 요약할 수 없어요. 요약하는 중이면 끝난 뒤에, 하루 10번을 다 썼으면 내일 다시 해 주세요.',
  CHAT_SUMMARY_UNAVAILABLE: '대화 요약을 지금 쓸 수 없어요. 잠시 뒤 다시 시도해 주세요.',
  PAYMENT_UNAVAILABLE: '결제 서비스를 지금 쓸 수 없어요. 잠시 뒤 다시 시도해 주세요.',
  INTERNAL_ERROR: '서버에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.',

  // 프런트에서 만드는 코드
  SESSION_ENDED: '로그아웃된 상태예요. 다시 로그인해 주세요.',
  ACCOUNT_CHANGED:
    '이 브라우저에서 다른 계정으로 로그인해 요청을 보내지 않았어요. 쓰던 내용이 있으면 복사해 두고, 새로고침한 뒤 다시 해 주세요.',
  // 계정이 바뀐 것을 알게 된 요청이 그 화면의 것이 아닐 때(auth.signedOutError). 그 화면이 보낸 요청은 처리됐을 수 있다
  ACCOUNT_SWITCHED: '이 브라우저에서 다른 계정으로 로그인해 이 화면은 로그아웃됐어요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 인터넷 연결을 확인하고 다시 시도해 주세요.',
  TIMEOUT: '응답이 늦어지고 있어요. 잠시 뒤 다시 시도해 주세요.',
  OUTCOME_UNKNOWN: '서버의 답을 제대로 받지 못해 저장됐는지 알 수 없어요. 다시 누르면 저장됐는지 먼저 확인해요.',
  SAVED_POST_GONE: '앞에서 저장된 것이 그사이 지워졌어요. 다시 누르면 새로 저장해요.',
  SAVED_POST_TYPE:
    '앞에서 보낸 노트가 이미 저장됐고, 저장된 노트는 추천 종류를 바꿀 수 없어요. 종류를 되돌려 저장하거나, 저장된 노트를 지운 뒤 다시 눌러 주세요.',
  COMMENT_SAVED_BEFORE: '앞에서 보낸 글은 저장됐어요. 이 글도 남기려면 다시 눌러 주세요.',
  PAYMENT_WINDOW_FAILED: '결제창에서 결제를 마치지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  REJECT_CARD_COMPANY: '카드사가 결제를 거절했어요. 카드 상태를 확인하거나 다른 카드로 결제해 주세요.', // 토스가 보내는 코드
  CANCELED: '요청을 취소했어요.',
  UNKNOWN: '요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
}

const DEFAULT_MESSAGE = ERROR_MESSAGES.UNKNOWN

/**
 * 서버가 처리했는지 알 수 없는 실패인지(타임아웃, 연결 끊김, 중간 서버가 만든 5xx).
 * 백엔드가 만든 오류에는 코드가 있고, 500 INTERNAL_ERROR(isCommitUnknown) 말고는 처리하지 않은 것이다.
 */
export function isOutcomeUnknown(error) {
  // 원 요청은 401로 거절됐고 토큰 재발급이 실패한 경우다(http.js가 재발급 오류를 대신 던진다)
  if (error?.cause?.config?.url === '/auth/refresh') return false
  return error?.status === 0 || (error?.status >= 500 && error.code === 'UNKNOWN')
}

/**
 * 다시 보내기 전에 앞의 결과를 알려야 하는 요청(새 글과 댓글의 등록, 탈퇴, 관리자의 변경)이 처리됐는지 알 수 없는 실패인지.
 * 처리를 마치는 순간 서버와 DB의 연결이 끊기면 처리됐어도 500 INTERNAL_ERROR가 오므로 함께 넣는다.
 * 그 밖의 오류 코드는 처리하지 않은 것이다.
 */
export function isCommitUnknown(error) {
  if (error?.cause?.config?.url === '/auth/refresh') return false
  return isOutcomeUnknown(error) || (error?.status === 500 && error.code === 'INTERNAL_ERROR')
}

/**
 * 에러를 화면에 보여 줄 한국어 문구로 바꾼다.
 * @param {*} error ApiError, 일반 Error, 또는 코드 문자열
 * @param {string} [fallback] 매핑이 없을 때 쓸 문구
 * @returns {string}
 */
export function messageOf(error, fallback = DEFAULT_MESSAGE) {
  if (!error) return fallback
  const code = typeof error === 'string' ? error : error.code
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code]
  const status = typeof error === 'object' ? error.status : undefined
  if (status >= 500) return ERROR_MESSAGES.INTERNAL_ERROR
  return fallback
}
