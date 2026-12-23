import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import html from '../index.html?raw'

// index.html의 인라인 스크립트: 화면을 시작하는 파일을 받지 못했을 때(새 배포로 옛 파일이 없어짐)의 안내
const inline = new DOMParser().parseFromString(html, 'text/html').querySelector('head script:not([src])')
let listener = null

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
  const add = (type, fn, capture) => {
    listener = [type, fn, capture]
    window.addEventListener(type, fn, capture)
  }
  new Function('addEventListener', inline?.textContent ?? '')(add)
})
afterEach(() => {
  if (listener) window.removeEventListener(...listener)
  listener = null
  document.body.innerHTML = ''
})

const app = () => document.getElementById('app')

/** 받지 못한 파일의 오류 이벤트. 위로 올라오지 않는다 */
function fail(tag, attributes) {
  const el = document.createElement(tag)
  Object.assign(el, attributes)
  document.body.append(el)
  el.dispatchEvent(new Event('error'))
  el.remove()
}
const entry = { type: 'module', src: `${window.location.origin}/assets/index-old.js` }

describe('index.html의 시작 실패 안내', () => {
  it('시작 파일을 받지 못하면 빈 화면 대신 안내와 새로고침 버튼을 보인다', () => {
    fail('script', entry)
    const alert = app().querySelector('[role="alert"]')
    expect(alert.textContent).toContain('화면을 열지 못했어요')
    expect(alert.querySelector('button').textContent).toBe('새로고침')
  })

  it('화면이 이미 떠 있으면 내용을 지우지 않는다', () => {
    app().innerHTML = '<main>쓰던 글</main>'
    fail('script', entry)
    expect(app().innerHTML).toBe('<main>쓰던 글</main>')
  })

  it.each([
    ['토스', 'script', { src: 'https://js.tosspayments.com/v2/standard' }],
    ['확장 프로그램', 'script', { type: 'module', src: 'chrome-extension://abc/inject.js' }],
    ['글꼴', 'link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2' }],
    ['사진', 'img', { src: '/x.png' }],
  ])('%s 오류에는 안내를 띄우지 않는다', (_, tag, attributes) => {
    fail(tag, attributes)
    expect(app().childNodes).toHaveLength(0)
  })

  it('스크립트 실행 오류(window의 error)에도 그대로 둔다', () => {
    window.dispatchEvent(new Event('error'))
    expect(app().childNodes).toHaveLength(0)
  })
})

describe('index.html의 글꼴', () => {
  it('글꼴 CSS는 화면을 막지 않고, 스크립트를 끈 브라우저에서는 그대로 받는다', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const fonts = doc.querySelector('head > link[href^="https://fonts.googleapis.com/css2"]')
    expect(fonts.media).toBe('print')
    expect(fonts.getAttribute('onload')).toContain("this.media='all'")
    expect(doc.querySelector('head noscript').innerHTML).toContain(fonts.getAttribute('href').replaceAll('&', '&amp;'))
  })
})
