// 네이버 검색 화면으로 보내는 링크. 검색 API를 부르지 않으므로 키가 필요 없다.

const SEARCH_URL = 'https://search.naver.com/search.naver'

/** "대전광역시" → "대전", "전남광주통합특별시" → "전남광주", "경기도" → "경기" */
function shortSido(sido) {
  return sido.replace(/(통합)?(특별자치시|특별자치도|특별시|광역시|도)$/, '')
}

/**
 * 같은 이름의 다른 장소를 피하려고 지역을 붙인다. "완도군"처럼 시·군은 그것만으로 충분하고,
 * "동구"처럼 여러 도시에 있는 구에는 도시 이름을 함께 붙인다.
 */
function regionHint(regionName) {
  const [sido, sigungu] = (regionName || '').split(/\s+/).filter(Boolean)
  if (!sido) return ''
  if (!sigungu) return shortSido(sido)
  return sigungu.endsWith('구') ? `${shortSido(sido)} ${sigungu}` : sigungu
}

/**
 * 장소를 네이버에서 찾을 검색어. "[서울둘레길 9코스]" 같은 머리말과 괄호 설명은 결과를 좁혀서 뺀다.
 * @param {string} title
 * @param {string|null} [regionName] "경기도 고양시 일산서구" 형식
 * @returns {string} 이름이 없으면 빈 문자열
 */
export function naverQuery(title, regionName) {
  const full = (title || '').trim()
  if (!full) return ''
  const name = full.replace(/\[[^\]]*\]|\([^)]*\)/g, '').replace(/\s+/g, ' ').trim() || full
  return [name, regionHint(regionName)].filter(Boolean).join(' ')
}

/**
 * @param {string} query naverQuery의 결과
 * @returns {{search: string, blog: string}} 통합검색(장소 정보·홈페이지·방문자 리뷰)과 블로그 검색 주소
 */
export function naverLinks(query) {
  const q = encodeURIComponent(query)
  return { search: `${SEARCH_URL}?query=${q}`, blog: `${SEARCH_URL}?ssc=tab.blog.all&query=${q}` }
}
