// 닉네임 규칙. 백엔드 UserService의 정규식 [가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9]{2,12} 와 같게 맞춘다.
// 한글은 완성된 글자와 낱자(ㅋ, ㅠ)만 받는다. 보이지 않는 채움 문자와 겉모습이 같은 조합용 자모는 받지 않는다.

export const NICKNAME_MIN = 2
export const NICKNAME_MAX = 12
const ALLOWED = /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9]+$/

/** 화면에 보여 줄 규칙 안내 */
export const NICKNAME_RULE = '한글, 영문, 숫자로 2~12자까지 쓸 수 있어요. 띄어쓰기와 기호는 쓸 수 없어요.'

/**
 * 규칙에 맞는지.
 * @param {string|null|undefined} value
 */
export function isValidNickname(value) {
  return nicknameProblem(value) === null
}

/**
 * 규칙에 어긋나는 점을 짧은 문구로 돌려준다. 맞으면 null.
 * @param {string|null|undefined} value
 * @returns {string|null}
 */
export function nicknameProblem(value) {
  const v = typeof value === 'string' ? value : ''
  if (!v) return '닉네임을 입력해 주세요.'
  if (!ALLOWED.test(v)) return '한글, 영문, 숫자만 쓸 수 있어요. 띄어쓰기와 기호는 빼 주세요.'
  if (v.length < NICKNAME_MIN) return `${NICKNAME_MIN}자 이상 입력해 주세요.`
  if (v.length > NICKNAME_MAX) return `${NICKNAME_MAX}자까지 쓸 수 있어요.`
  return null
}
