import { expect, it } from 'vitest'
import { isInAppBrowser } from './inAppBrowser'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S928N'
const WEBKIT = 'AppleWebKit/537.36 (KHTML, like Gecko)'
const WEBVIEW = `${ANDROID} Build/AP3A; wv) ${WEBKIT} Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36`

const IN_APP_AGENTS = [
  ['카카오톡 iPhone', `${IPHONE} Mobile/15E148 KAKAOTALK 11.5.0`],
  ['카카오톡 Android', `${WEBVIEW} KAKAOTALK/11.5.0 (INAPP)`],
  ['네이버 iPhone', `${IPHONE} Version/18.1 Mobile/15E148 Safari/605.1 NAVER(inapp; search; 2000; 12.8.1; 15PRO)`],
  ['네이버 Android', `${WEBVIEW} NAVER(inapp; search; 2000; 12.8.1)`],
  ['인스타그램 iPhone', `${IPHONE} Mobile/22B83 Instagram 360.0.0.30.109 (iPhone16,1; iOS 18_1; ko_KR)`],
  ['페이스북 iPhone', `${IPHONE} Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.54.108;FBBV/1;FBLC/ko_KR]`],
  ['페이스북 Android', `${WEBVIEW} [FB_IAB/FB4A;FBAV/490.0.0.62.82;]`],
  ['라인 iPhone', `${IPHONE} Mobile/15E148 Safari Line/14.20.0`],
  ['Android 웹 화면', WEBVIEW],
]
const BROWSER_AGENTS = [
  ['Chrome Windows', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} Chrome/131.0.0.0 Safari/537.36`],
  ['Chrome Android', `Mozilla/5.0 (Linux; Android 10; K) ${WEBKIT} Chrome/131.0.0.0 Mobile Safari/537.36`],
  ['Chrome iPhone', `${IPHONE} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`],
  ['Safari iPhone', `${IPHONE} Version/18.1 Mobile/15E148 Safari/604.1`],
  ['Safari Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'],
  ['삼성 인터넷', `${ANDROID}) ${WEBKIT} SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36`],
  ['Firefox', 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'],
  ['웨일', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} Chrome/130.0.0.0 Whale/4.29.282.14 Safari/537.36`],
]

it.each(IN_APP_AGENTS)('앱 안: %s', (_, agent) => expect(isInAppBrowser(agent)).toBe(true))
it.each(BROWSER_AGENTS)('일반 브라우저: %s', (_, agent) => expect(isInAppBrowser(agent)).toBe(false))
