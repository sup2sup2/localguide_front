// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// jsdom은 :focus-visible을 브라우저처럼 정하지 못하므로 규칙이 고르는 요소만 확인한다
it('스크립트로만 포커스를 받는 제목과 문구는 Tab 키를 쓰지 않는 동안 포커스 링을 그리지 않는다', () => {
  const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8')
  const [, tags, body] = css.match(/html:not\(\[data-keyboard\]\) :is\(([^)]*)\)\[tabindex='-1'\]:focus-visible \{([^}]*)\}/)
  expect(tags.split(', ')).toEqual(['h1', 'h2', 'h3', 'p'])
  expect(body).toMatch(/outline: none;\s*box-shadow: none;/)
})
