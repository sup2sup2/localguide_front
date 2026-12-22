import { http } from './http'

/**
 * @typedef {Object} TourSpot
 * @property {string} spotId
 * @property {string} contentId
 * @property {number} contentTypeId
 * @property {string} regionCode
 * @property {string} regionName
 * @property {string} title
 * @property {string|null} addr1
 * @property {string|null} addr2
 * @property {number|null} mapx 경도
 * @property {number|null} mapy 위도
 * @property {string|null} firstImage
 * @property {string[]} photos 대표 사진을 포함한 사진 주소. 없으면 빈 배열
 * @property {string|null} overview TourAPI 원본 HTML일 수 있음. v-html 금지, utils/text.js로 정리
 * @property {boolean} overviewUnavailable
 * @property {string|null} tel
 * @property {string|null} homepage HTML일 수 있음. utils/text.js의 extractFirstUrl로 href만 꺼낸다
 * @property {TourSpotUsage|null} usage 이용 정보. 관광공사에서 받지 못했으면 null
 * @property {NearbySpot[]} nearbySights 가까운 관광지·문화시설·레포츠, 최대 4곳
 * @property {NearbySpot[]} nearbyFoods 가까운 음식점, 최대 4곳
 */

/**
 * @typedef {Object} TourSpotUsage
 * @property {string|null} startDate 축제 시작일 "YYYY-MM-DD"
 * @property {string|null} endDate
 * @property {{label: string, value: string}[]} items 보여 줄 순서. value는 줄바꿈이 있을 수 있는 평문
 */

/**
 * @typedef {Object} NearbySpot
 * @property {string} spotId
 * @property {number} contentTypeId
 * @property {string} title
 * @property {string|null} addr1
 * @property {string} firstImage
 * @property {number} distance 직선거리(m)
 */

/**
 * 관광지 상세(공개).
 * @param {string} spotId ContentItem.id (source=TOUR)
 * @returns {Promise<TourSpot>}
 */
export function getTourSpot(spotId) {
  return http.get(`/tour-spots/${encodeURIComponent(spotId)}`)
}

/**
 * @typedef {Object} TourSpotGuide AI가 관광공사 자료를 정리한 소개
 * @property {string} headline
 * @property {{title: string, description: string}[]} highlights 즐길 거리, 1개 이상
 * @property {string[]} recommendedFor 추천 대상, 1개 이상
 * @property {SpotTaste|null} taste 내 취향에 맞는지. 서버가 계산하지 못했으면 null
 */

/**
 * @typedef {Object} SpotTaste 저장한 코스와 좋아요를 누른 현지인 노트로 계산한 추천도. 회원마다 다르다
 * @property {'GOOD'|'SIMILAR'|'DIFFERENT'|'UNKNOWN'} level UNKNOWN은 판단할 수 없음
 * @property {number} placeCount 계산에 쓴 장소 수
 * @property {boolean} saved 이미 코스에 담거나 좋아한 곳인지
 * @property {string|null} feature 이 장소의 대표 특징("바다", "역사", "맛집" 등)
 * @property {{name: string, count: number}|null} shared 이 장소와 겹치는 특징
 * @property {{name: string, count: number}|null} usual 가장 많이 고른 특징
 * @property {{name: string, count: number}|null} region 같은 시/도에서 고른 장소
 */

/**
 * AI가 정리한 소개(회원). 아무도 본 적 없는 관광지는 서버가 그때 만들어서 몇 초 걸린다.
 * 만들 수 없으면 503 PLACE_GUIDE_UNAVAILABLE이다. 이때는 overview 원문을 보여 준다.
 * @param {string} spotId
 * @returns {Promise<TourSpotGuide>}
 */
export function getTourSpotGuide(spotId) {
  return http.get(`/tour-spots/${encodeURIComponent(spotId)}/guide`, { timeout: 45000 })
}

/**
 * 관광지를 코스 경유지 형태로 바꾼다.
 * @param {TourSpot} spot
 */
export function tourSpotToStop(spot) {
  return {
    sourceType: 'TOUR_API',
    externalPlaceId: spot.contentId,
    placeName: spot.title,
    address: spot.addr1 || null,
    lat: spot.mapy,
    lng: spot.mapx,
  }
}
