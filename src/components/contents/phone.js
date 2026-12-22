// 관광 정보의 전화 칸(자유 글)에서 걸 수 있는 번호를 찾는다.
// TourAPI 원본은 "033-808-8007033-808-8009"처럼 번호가 붙어 오기도 한다.
// 번호 묶음 전체가 한 가지로만 나뉠 때만 번호로 보고, 그 밖에는 짐작하지 않고 글자로 둔다.

const SEP = '[-.\\s]{0,3}'
const AREA = '0(?:2|3[1-3]|4[1-4]|5[1-5]|6[1-4])'
const area = (code) => `(?:\\(${code}\\)|${code}\\)?)`
// 한 형태에 가운데 3자리와 4자리를 따로 두어 나눌 수 있는 경우를 모두 센다
const FORMS = [
  [`${area(AREA)}${SEP}[1-9]\\d{2}${SEP}\\d{4}`],
  [`${area(AREA)}${SEP}[1-9]\\d{3}${SEP}\\d{4}`],
  [`${area('0(?:10|70)')}${SEP}\\d{4}${SEP}\\d{4}`],
  [`${area('0(?:1[16-9]|80|50\\d)')}${SEP}\\d{3}${SEP}\\d{4}`],
  [`${area('0(?:1[16-9]|80|50\\d)')}${SEP}\\d{4}${SEP}\\d{4}`],
  [`1[568]\\d{2}${SEP}\\d{4}`],
  // +82 뒤에는 0을 뺀 지역번호가 온다. "+82-(0)2", "+82-02"처럼 0을 적기도 한다
  [`\\+82${SEP}(?:\\(0\\)|0)?(?:2|3[1-3]|4[1-4]|5[1-5]|6[1-4])${SEP}[1-9]\\d{2}${SEP}\\d{4}`, true],
  [`\\+82${SEP}(?:\\(0\\)|0)?(?:2|3[1-3]|4[1-4]|5[1-5]|6[1-4])${SEP}[1-9]\\d{3}${SEP}\\d{4}`, true],
  [`\\+82${SEP}(?:\\(0\\)|0)?(?:10|70)${SEP}\\d{4}${SEP}\\d{4}`, true],
].map(([source, international = false]) => ({ pattern: new RegExp(source, 'y'), international }))

const GAP = /[-.\s]*/y
// 숫자와 구분 기호가 이어진 묶음. 괄호는 지역번호를 감쌀 때만 묶음에 넣는다
const CHUNK = /(?:\(0\d{0,3}\)|(?<![\d.-])0\d{1,3}\)|[\d\s.+-])+/g
// 지역번호 없이 거는 번호. 칸에 숫자가 이것뿐일 때만 번호로 본다
const SHORT = ['110', '112', '119', '120', '1330', '1345']
const EXTENSION = /내선|교환|ext/i
const FAX = /(?:팩스|fax)[\s:.)]*$/i

function matchAt(pattern, text, index) {
  pattern.lastIndex = index
  return pattern.exec(text)?.[0] ?? null
}

/** 묶음을 번호로 나누는 방법을 모두 찾는다. 두 가지를 넘으면 더 찾지 않는다. */
function splits(text, index = 0) {
  const start = index + matchAt(GAP, text, index).length
  if (start === text.length) return [[]]
  const found = []
  for (const { pattern, international } of FORMS) {
    const number = matchAt(pattern, text, start)
    if (!number) continue
    for (const rest of splits(text, start + number.length)) {
      found.push([{ start, number, international }, ...rest])
      if (found.length > 1) return found
    }
  }
  return found
}

function numbersIn(chunk) {
  const found = splits(chunk)
  if (found.length === 1) return found[0]
  // 묶음 전체로는 번호가 아니어도 띄어 쓴 조각 하나가 온전한 번호일 수 있다. 다른 나라 번호(+)는 나누지 않는다
  if (found.length || chunk.includes('+')) return []
  return [...chunk.matchAll(/\S+/g)].flatMap((piece) => {
    const inner = splits(piece[0])
    return inner.length === 1 ? inner[0].map((n) => ({ ...n, start: n.start + piece.index })) : []
  })
}

function hrefOf({ number, international }) {
  const digits = number.replace(/\D/g, '')
  return international ? `tel:+82${digits.slice(2).replace(/^0/, '')}` : `tel:${digits}`
}

/**
 * 전화 칸의 글을 링크로 걸 번호와 나머지 글로 나눈다. 붙어 있던 번호 사이에는 쉼표를 넣는다.
 * @param {string} text
 * @returns {{text: string, href: string}[]} href가 빈 문자열이면 그냥 글자
 */
export function phoneParts(text) {
  const numbers = []
  // 하이픈처럼 생긴 여러 글자를 '-'로 맞춘다(글자 수는 그대로다)
  const plain = text.replace(/[\u2010-\u2015\u2212\uFF0D]/g, '-')
  for (const chunk of plain.matchAll(CHUNK)) {
    for (const n of numbersIn(chunk[0])) {
      const start = chunk.index + n.start
      if (!FAX.test(plain.slice(0, start))) numbers.push({ start, end: start + n.number.length, href: hrefOf(n) })
    }
  }
  if (!numbers.length && !EXTENSION.test(plain)) {
    const groups = [...plain.matchAll(/\d+/g)]
    if (groups.length === 1 && SHORT.includes(groups[0][0])) {
      const start = groups[0].index
      numbers.push({ start, end: start + groups[0][0].length, href: `tel:${groups[0][0]}` })
    }
  }

  const parts = []
  let at = 0
  for (const { start, end, href } of numbers) {
    const between = text.slice(at, start) || (at ? ', ' : '')
    if (between) parts.push({ text: between, href: '' })
    parts.push({ text: text.slice(start, end), href })
    at = end
  }
  if (at < text.length) parts.push({ text: text.slice(at), href: '' })
  return parts
}
