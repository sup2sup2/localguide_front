import { describe, expect, it } from 'vitest'
import { decodeEntities, extractFirstUrl, stripHtml } from './text'

describe('decodeEntities', () => {
  it('이름·10진·16진 엔티티를 복원한다', () => {
    expect(decodeEntities('A &amp; B &lt;C&gt; &quot;D&quot; &#39;E&#39; &#x27;F&#x27; &nbsp;G')).toBe(
      `A & B <C> "D" 'E' 'F'  G`,
    )
    expect(decodeEntities('&#54620;&#xAE00;')).toBe('한글')
  })

  it('모르는 엔티티와 잘못된 코드는 그대로 둔다', () => {
    expect(decodeEntities('&unknown; &#0; &#x110000;')).toBe('&unknown; &#0; &#x110000;')
  })

  it('빈 값은 빈 문자열', () => {
    expect(decodeEntities(null)).toBe('')
  })
})

describe('stripHtml', () => {
  it('태그를 지우고 br·p는 줄바꿈으로 바꾼다', () => {
    const html = '<p>경복궁은 <strong>조선</strong>의 법궁이다.</p><p>둘째 줄<br/>셋째 줄</p>'
    expect(stripHtml(html)).toBe('경복궁은 조선의 법궁이다.\n둘째 줄\n셋째 줄')
  })

  it('script·style 내용과 주석은 버린다', () => {
    expect(stripHtml('a<script>alert(1)</script>b<style>p{}</style>c<!-- x -->d')).toBe('abcd')
  })

  it('태그를 지운 뒤 엔티티를 복원하므로 복원된 꺾쇠는 글자로 남는다', () => {
    expect(stripHtml('&lt;b&gt;굵게&lt;/b&gt;')).toBe('<b>굵게</b>')
  })

  it('공백을 정리하고 빈 줄은 최대 하나만 남긴다', () => {
    expect(stripHtml('  가  나 \n\n\n\n 다  ')).toBe('가 나\n\n다')
  })

  it('빈 값은 빈 문자열', () => {
    expect(stripHtml(undefined)).toBe('')
  })
})

describe('extractFirstUrl', () => {
  it('href 속성에서 주소를 꺼낸다', () => {
    expect(extractFirstUrl('<a href="https://www.royalpalace.go.kr" target="_blank">홈페이지</a>')).toBe(
      'https://www.royalpalace.go.kr/',
    )
    expect(extractFirstUrl("<a href='http://a.kr/x?a=1&amp;b=2'>x</a>")).toBe('http://a.kr/x?a=1&b=2')
  })

  it('평문 주소와 www 주소도 찾는다', () => {
    expect(extractFirstUrl('홈페이지 https://example.com/path 참고')).toBe('https://example.com/path')
    expect(extractFirstUrl('www.example.com')).toBe('http://www.example.com/')
  })

  it('http(s)가 아닌 스킴은 돌려주지 않는다', () => {
    expect(extractFirstUrl('<a href="javascript:alert(1)">x</a>')).toBeNull()
  })

  it('주소가 없으면 null', () => {
    expect(extractFirstUrl('전화 문의')).toBeNull()
    expect(extractFirstUrl(null)).toBeNull()
  })
})
