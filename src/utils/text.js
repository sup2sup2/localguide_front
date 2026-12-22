// TourAPI overview·homepage처럼 HTML이 섞인 문자열을 v-html 없이 쓰기 위한 함수.

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  times: '×',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  tilde: '~',
}

/**
 * HTML 엔티티(&amp; &#39; &#x27; 등)를 글자로 바꾼다. 모르는 이름은 그대로 둔다.
 * @param {string} text
 * @returns {string}
 */
export function decodeEntities(text) {
  if (!text) return ''
  return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole
      try {
        return String.fromCodePoint(code)
      } catch {
        return whole
      }
    }
    const v = NAMED_ENTITIES[body.toLowerCase()]
    return v === undefined ? whole : v
  })
}

/**
 * HTML 태그를 지우고 엔티티를 복원한 평문. <br>, </p>, </div>, </li>는 줄바꿈으로 바꾼다.
 * 화면에서는 white-space: pre-line 으로 보여 주면 줄바꿈이 살아난다.
 * @param {string|null|undefined} html
 * @returns {string}
 */
export function stripHtml(html) {
  if (!html) return ''
  let s = String(html)
  s = s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
  s = s.replace(/<!--[\s\S]*?-->/g, '')
  s = s.replace(/<br\s*\/?>/gi, '\n')
  s = s.replace(/<\/(p|div|li|h[1-6])\s*>/gi, '\n')
  s = s.replace(/<[^>]*>/g, '')
  s = decodeEntities(s)
  s = s.replace(/\r\n?/g, '\n')
  s = s.replace(/[ \t\u00a0]+/g, ' ')
  s = s.replace(/ *\n */g, '\n')
  s = s.replace(/\n{3,}/g, '\n\n')
  return s.trim()
}

/**
 * HTML 또는 평문을 빈 줄 없는 문단 목록으로 나눈다.
 * @param {string|null|undefined} html
 * @returns {string[]}
 */
export function toParagraphs(html) {
  return stripHtml(html)
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/**
 * HTML 또는 평문에서 첫 http(s) 주소를 꺼낸다. href 속성을 먼저 보고, 없으면 본문 글자에서 찾는다.
 * javascript: 등 다른 스킴은 돌려주지 않는다.
 * @param {string|null|undefined} html
 * @returns {string|null}
 */
export function extractFirstUrl(html) {
  if (!html) return null
  const src = String(html)
  const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(src)
  const candidates = []
  if (href) candidates.push(decodeEntities(href[1] ?? href[2] ?? href[3] ?? '').trim())
  const plain = /https?:\/\/[^\s"'<>]+/i.exec(stripHtml(src))
  if (plain) candidates.push(plain[0])
  const bare = /(?:^|\s)(www\.[^\s"'<>]+)/i.exec(stripHtml(src))
  if (bare) candidates.push(`http://${bare[1]}`)

  for (const c of candidates) {
    try {
      const url = new URL(c)
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.href
    } catch {
      // 다음 후보
    }
  }
  return null
}
