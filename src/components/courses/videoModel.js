// 유튜브 영상으로 경유지를 찾을 때 쓰는 순수 함수.
import { MAX_STOPS } from './courseModel'

const HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com']

/**
 * 유튜브 영상 링크에서 영상 ID를 꺼낸다. 영상 링크가 아니면 빈 문자열.
 * 받는 주소는 백엔드 YoutubeLink와 같다(watch, youtu.be, shorts, live, embed).
 */
export function youtubeId(link) {
  const text = typeof link === 'string' ? link.trim() : ''
  if (!text) return ''
  let url
  try {
    url = new URL(text.includes('://') ? text : `https://${text}`)
  } catch {
    return ''
  }
  if (!['http:', 'https:'].includes(url.protocol)) return ''
  let id = ''
  if (url.hostname === 'youtu.be') id = url.pathname.replace(/^\/|\/$/g, '')
  else if (HOSTS.includes(url.hostname)) {
    id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)\/?$/)?.[1]
  }
  return /^[\w-]{11}$/.test(id || '') ? id : ''
}

/** 125 → "2:05", 3725 → "1:02:05". 모르면 빈 문자열 */
export function clock(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0) return ''
  const two = (n) => String(n).padStart(2, '0')
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h ? `${h}:${two(m)}:${two(seconds % 60)}` : `${m}:${two(seconds % 60)}`
}

/** 그 장면부터 재생하는 유튜브 주소 */
export function sceneUrl(videoId, seconds) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${seconds}s`
}

/** 코스 하나에 담을 수 있는 장소 수(출발지 + 경유지 + 도착지) */
export const MAX_COURSE_PLACES = MAX_STOPS + 2

/** 처음에 골라 둘 장소의 위치. 지도에서 찾은 곳을 앞에서부터 코스에 담을 수 있는 만큼 고른다. */
export function defaultPicks(places) {
  return places.flatMap((p, i) => (p.place ? [i] : [])).slice(0, MAX_COURSE_PLACES)
}
