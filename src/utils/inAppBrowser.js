// 카카오톡, 네이버, 인스타그램, 페이스북, 라인, 다음 앱과 일반 안드로이드 웹 화면("; wv)")
const IN_APP = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN\/|FBAV\/|FB_IAB|\bLine\/|DaumApps|; wv\)/i

/**
 * 앱 안에서 열린 웹 화면인지. 앱이 남긴 표시만 보므로 표시가 없는 앱은 알아보지 못한다.
 * @param {string} [userAgent]
 */
export function isInAppBrowser(userAgent = navigator.userAgent) {
  return IN_APP.test(userAgent)
}
