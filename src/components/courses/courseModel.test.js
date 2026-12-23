import { describe, expect, it } from 'vitest'
import {
  applyStopOrder,
  buildCourseRequest,
  buildMarkers,
  buildRouteRequest,
  courseLegs,
  courseRoute,
  hasCoords,
  isRouteConsistent,
  isSavedCourse,
  moveItem,
  nextHour,
  parseInputValue,
  routeKey,
  stopProblem,
  toInputValue,
  toPoint,
  toStop,
  totalText,
  travelTimeText,
  validateCourse,
  withObject,
  withTopic,
} from './courseModel'

const dep = { name: '부암동 주민센터', lat: 37.592, lng: 126.963 }
const arr = { name: '능금나무길 빵집', lat: 37.596, lng: 126.958 }
const stopA = toStop({ sourceType: 'TMAP', externalPlaceId: 'p1', placeName: '백석동천 터', address: '서울 종로구', lat: 37.594, lng: 126.961 })
const stopB = toStop({ sourceType: 'TOUR_API', externalPlaceId: '126508', placeName: '백사실계곡', address: null, lat: '37.595', lng: '126.960' })
const time = new Date(2026, 11, 21, 9, 0, 0)

describe('buildRouteRequest', () => {
  it('RouteReq 모양으로 만들고 경유지는 좌표만 보낸다', () => {
    expect(buildRouteRequest({ departure: dep, arrival: arr, departureTime: time, travelMode: 'WALK', stops: [stopA, stopB] })).toEqual({
      departure: { name: '부암동 주민센터', lat: 37.592, lng: 126.963 },
      arrival: { name: '능금나무길 빵집', lat: 37.596, lng: 126.958 },
      departureTime: '2026-12-21T09:00:00',
      travelMode: 'WALK',
      stops: [
        { lat: 37.594, lng: 126.961 },
        { lat: 37.595, lng: 126.96 },
      ],
    })
  })
})

describe('buildCourseRequest', () => {
  const route = {
    totalDistanceM: 1600,
    totalDurationSec: 2100,
    legs: [
      { distanceM: 700, durationSec: 600 },
      { distanceM: 400, durationSec: 900 },
      { distanceM: 500, durationSec: 600 },
    ],
    routePolyline: [
      [126.963, 37.592],
      [126.961, 37.594],
      [126.958, 37.596],
    ],
  }

  it('legs[i]를 i번째 경유지 구간으로 넣고 마지막 leg(도착지까지)는 보내지 않는다', () => {
    const body = buildCourseRequest({
      title: '  부암동 아침 산책 ',
      departure: dep,
      arrival: arr,
      departureTime: time,
      travelMode: 'CAR',
      stops: [stopA, stopB],
      route,
    })
    expect(body.title).toBe('부암동 아침 산책')
    expect(body.departureTime).toBe('2026-12-21T09:00:00')
    expect(body.travelMode).toBe('CAR')
    expect(body.stops).toEqual([
      {
        sourceType: 'TMAP',
        externalPlaceId: 'p1',
        placeName: '백석동천 터',
        address: '서울 종로구',
        lat: 37.594,
        lng: 126.961,
        legDistanceM: 700,
        legDurationSec: 600,
      },
      {
        sourceType: 'TOUR_API',
        externalPlaceId: '126508',
        placeName: '백사실계곡',
        address: null,
        lat: 37.595,
        lng: 126.96,
        legDistanceM: 400,
        legDurationSec: 900,
      },
    ])
    expect(body.totalDistanceM).toBe(1600)
    expect(body.totalDurationSec).toBe(2100)
  })

  it('routePolyline은 백엔드 순서 [lng, lat] 그대로 보낸다', () => {
    const body = buildCourseRequest({ title: 't', departure: dep, arrival: arr, departureTime: time, stops: [stopA, stopB], route })
    expect(body.routePolyline).toEqual(route.routePolyline)
    expect(body.routePolyline[0]).toEqual([126.963, 37.592])
  })

  it('화면용 uid는 보내지 않는다', () => {
    const body = buildCourseRequest({ title: 't', departure: dep, arrival: arr, departureTime: time, stops: [stopA], route: { ...route, legs: route.legs.slice(1) } })
    expect(body.stops[0]).not.toHaveProperty('uid')
  })
})

describe('applyStopOrder', () => {
  it('stopOrder(0부터 인덱스)대로 다시 놓는다', () => {
    expect(applyStopOrder(['a', 'b', 'c'], [2, 0, 1])).toEqual(['c', 'a', 'b'])
  })

  it('순열이 아니면 에러', () => {
    expect(() => applyStopOrder(['a', 'b'], [0, 0])).toThrow()
    expect(() => applyStopOrder(['a', 'b'], [0])).toThrow()
    expect(() => applyStopOrder(['a', 'b'], [1, 2])).toThrow()
  })
})

describe('moveItem', () => {
  it('한 칸 옮긴 새 배열을 돌려준다', () => {
    const list = ['a', 'b', 'c']
    expect(moveItem(list, 1, 0)).toEqual(['b', 'a', 'c'])
    expect(moveItem(list, 1, 2)).toEqual(['a', 'c', 'b'])
    expect(moveItem(list, 0, -1)).toEqual(['a', 'b', 'c'])
    expect(list).toEqual(['a', 'b', 'c'])
  })
})

describe('저장된 코스 읽기', () => {
  const course = {
    totalDistanceM: 1600,
    totalDurationSec: 2100,
    routePolyline: [[126.9, 37.5]],
    stops: [
      { stopOrder: 2, placeName: 'B', legDistanceM: 400, legDurationSec: 900 },
      { stopOrder: 1, placeName: 'A', legDistanceM: 700, legDurationSec: 600 },
    ],
  }

  it('마지막 구간(도착지까지)은 총합에서 경유지 구간을 뺀 값이다', () => {
    expect(courseLegs(course)).toEqual([
      { distanceM: 700, durationSec: 600 },
      { distanceM: 400, durationSec: 900 },
      { distanceM: 500, durationSec: 600 },
    ])
  })

  it('경유지 구간 값이 없으면 마지막 구간도 모른다', () => {
    const legs = courseLegs({ ...course, stops: [{ stopOrder: 1, legDistanceM: null, legDurationSec: 60 }] })
    expect(legs[1]).toEqual({ distanceM: null, durationSec: 2040 })
  })

  it('경유지가 없으면 구간 하나가 전체다', () => {
    expect(courseLegs({ totalDistanceM: 900, totalDurationSec: 300, stops: [] })).toEqual([{ distanceM: 900, durationSec: 300 }])
  })

  it('courseRoute는 총합이 없으면 null', () => {
    expect(courseRoute({ ...course, totalDistanceM: null })).toBe(null)
    const r = courseRoute(course)
    expect(isRouteConsistent(r, 2)).toBe(true)
  })
})

describe('routeKey', () => {
  it('출발지·도착지가 없으면 null', () => {
    expect(routeKey({ departure: null, arrival: arr, departureTime: time, stops: [] })).toBe(null)
  })

  it('순서가 바뀌면 키가 달라지고 이름은 상관없다', () => {
    const k1 = routeKey({ departure: dep, arrival: arr, departureTime: time, stops: [stopA, stopB] })
    const k2 = routeKey({ departure: dep, arrival: arr, departureTime: time, stops: [stopB, stopA] })
    const k3 = routeKey({ departure: { ...dep, name: '다른 이름' }, arrival: arr, departureTime: time, stops: [stopA, stopB] })
    expect(k1).not.toBe(k2)
    expect(k1).toBe(k3)
  })

  it('이동 수단이 바뀌면 키가 달라지고, 출발 시각은 자동차에서만 본다', () => {
    const key = (travelMode, departureTime) => routeKey({ departure: dep, arrival: arr, departureTime, travelMode, stops: [stopA] })
    const later = new Date(2026, 11, 21, 18, 0, 0)
    expect(key('WALK', time)).not.toBe(key('CAR', time))
    expect(key('WALK', time)).toBe(key('WALK', later))
    expect(key('CAR', time)).not.toBe(key('CAR', later))
  })
})

describe('validateCourse', () => {
  const ok = { title: '코스', departure: dep, arrival: arr, departureTime: time, stops: [stopA] }

  it('문제가 없으면 빈 객체', () => {
    expect(validateCourse(ok)).toEqual({})
  })

  it('제목, 출발지, 도착지, 시각을 확인한다', () => {
    const e = validateCourse({ ...ok, title: ' ', departure: null, arrival: null, departureTime: null })
    expect(Object.keys(e).sort()).toEqual(['arrival', 'departure', 'departureTime', 'title'])
  })

  it('제목 100자, 이름 150자, 경유지 10곳', () => {
    expect(validateCourse({ ...ok, title: '가'.repeat(101) }).title).toBeTruthy()
    expect(validateCourse({ ...ok, title: '가'.repeat(100) }).title).toBeUndefined()
    expect(validateCourse({ ...ok, departure: { ...dep, name: '가'.repeat(151) } }).departure).toBeTruthy()
    expect(validateCourse({ ...ok, stops: Array.from({ length: 11 }, () => stopA) }).stops).toBeTruthy()
  })
})

describe('이동 수단 문구', () => {
  it('시간 앞에 이동 수단을 붙이고, 모르면 시간만 보인다', () => {
    expect(travelTimeText({ travelMode: 'WALK', totalDurationSec: 2100 })).toBe('도보 약 35분')
    expect(travelTimeText({ travelMode: 'CAR', totalDurationSec: 2100 })).toBe('자동차 약 35분')
    expect(travelTimeText({ totalDurationSec: 2100 })).toBe('약 35분')
    expect(travelTimeText({ travelMode: 'WALK', totalDurationSec: null })).toBe('')
  })

  it('totalText는 거리와 시간을 잇고, 없는 값은 뺀다', () => {
    expect(totalText({ travelMode: 'WALK', totalDistanceM: 1600, totalDurationSec: 2100 })).toBe('1.6km, 도보 약 35분')
    expect(totalText({ travelMode: 'WALK', totalDistanceM: null, totalDurationSec: null })).toBe('')
    expect(totalText(null)).toBe('')
  })
})

describe('기타', () => {
  it('nextHour는 다음 정시', () => {
    expect(toInputValue(nextHour(new Date(2026, 11, 21, 10, 20)))).toBe('2026-12-21T11:00')
    expect(toInputValue(nextHour(new Date(2026, 11, 21, 23, 0)))).toBe('2026-12-22T00:00')
  })

  it('연도를 치는 중인 값은 아직 비어 있는 것으로 본다', () => {
    for (const v of ['', '0002-12-21T09:00', '0020-12-21T09:00', '0202-12-21T09:00']) expect(parseInputValue(v)).toBeNull()
    expect(toInputValue(parseInputValue('2026-12-21T09:00'))).toBe('2026-12-21T09:00')
  })

  it('withObject는 받침에 맞춰 을/를을 붙인다', () => {
    expect(withObject('백석동천 터')).toBe('백석동천 터를')
    expect(withObject('남산공원')).toBe('남산공원을')
    expect(withObject('N서울타워')).toBe('N서울타워를')
    expect(withObject('Cafe')).toBe('Cafe을(를)')
  })

  it('toPoint는 검색 결과의 placeName도 받는다', () => {
    expect(toPoint({ placeName: '카페', lat: '37.1', lng: '127.2' })).toEqual({ name: '카페', lat: 37.1, lng: 127.2 })
  })

  it('buildMarkers는 출발 start, 경유지 번호, 도착 end', () => {
    const m = buildMarkers({ departure: dep, arrival: arr, stops: [stopA, stopB] })
    expect(m.map((x) => [x.variant, x.label, x.name])).toEqual([
      ['start', '출발', '부암동 주민센터'],
      ['default', '1', '백석동천 터'],
      ['default', '2', '백사실계곡'],
      ['end', '도착', '능금나무길 빵집'],
    ])
    expect(m[3].title).toBe('도착: 능금나무길 빵집')
  })

  it('buildMarkers는 출발지로 돌아오는 코스의 핀을 하나로 합친다', () => {
    const m = buildMarkers({ departure: dep, arrival: { ...dep }, stops: [stopA] })
    expect(m.map((x) => [x.variant, x.label])).toEqual([
      ['start', '출발·도착'],
      ['default', '1'],
    ])
    expect(buildMarkers({ departure: null, arrival: arr, stops: [] }).map((x) => x.label)).toEqual(['도착'])
  })
})

describe('stopProblem (백엔드 CourseService.toStops 기준)', () => {
  const base = { sourceType: 'TMAP', externalPlaceId: 'poi-1', placeName: '백석동천 터', lat: 37.594, lng: 126.961 }

  it('문제가 없으면 빈 문자열', () => {
    expect(stopProblem(base)).toBe('')
    expect(stopProblem({ ...base, externalPlaceId: 'x'.repeat(50) })).toBe('')
  })

  it('externalPlaceId가 비었거나 50자를 넘으면 막는다', () => {
    expect(stopProblem({ ...base, externalPlaceId: '' })).toContain('장소 식별 정보')
    expect(stopProblem(toStop({ ...base, externalPlaceId: null }))).toContain('장소 식별 정보')
    expect(stopProblem(toStop({ ...base, externalPlaceId: '   ' }))).toContain('장소 식별 정보')
    expect(stopProblem({ ...base, externalPlaceId: 'x'.repeat(51) })).toContain('장소 식별 정보')
  })

  it('출처, 이름, 좌표도 확인한다', () => {
    expect(stopProblem({ ...base, sourceType: 'KAKAO' })).toContain('출처')
    expect(stopProblem({ ...base, placeName: ' ' })).toContain('이름이 없는')
    expect(stopProblem({ ...base, placeName: '가'.repeat(151) })).toContain('150자')
    expect(stopProblem({ ...base, lat: 0, lng: 0 })).toContain('위치 정보')
  })

  it('validateCourse도 경유지 ID를 본다', () => {
    const e = validateCourse({
      title: '코스',
      departure: dep,
      arrival: arr,
      departureTime: time,
      stops: [{ ...base, externalPlaceId: '' }],
    })
    expect(e.stops).toContain('장소 식별 정보')
    expect(e.stops).toContain('"백석동천 터"는')
  })
})

describe('hasCoords (공용 지도 isValidLatLng 사용)', () => {
  it('(0, 0)과 범위 밖은 빈 좌표로 본다. 문자열 숫자는 받는다', () => {
    expect(hasCoords({ lat: 0, lng: 0 })).toBe(false)
    expect(hasCoords({ lat: 91, lng: 127 })).toBe(false)
    expect(hasCoords({ lat: null, lng: 127 })).toBe(false)
    expect(hasCoords({ lat: '37.5', lng: '127.0' })).toBe(true)
  })

  it('withTopic은 받침에 맞춰 은/는을 붙인다', () => {
    expect(withTopic('남산공원')).toBe('남산공원은')
    expect(withTopic('백석동천 터', { quote: true })).toBe('"백석동천 터"는')
  })
})

it('isSavedCourse: 서버가 반올림한 좌표까지 맞춰 보고, 하나라도 다르면 다른 코스다', () => {
  const body = buildCourseRequest({
    title: '산책', departure: { ...dep, lat: 37.59212345678 }, arrival: arr, departureTime: time, travelMode: 'WALK',
    stops: [stopA, stopB], route: null,
  })
  const saved = {
    title: '산책', departure: { ...dep, lat: 37.5921235 }, arrival: arr, departureTime: '2026-12-21T09:00:00', travelMode: 'WALK',
    stops: [{ ...stopB, stopOrder: 2 }, { ...stopA, stopOrder: 1 }],
  }
  expect(isSavedCourse(saved, body)).toBe(true)
  const others = [
    { title: '다름' }, { travelMode: 'CAR' }, { departureTime: '2026-12-21T09:01:00' }, { arrival: dep }, { stops: [] },
    { stops: [{ ...stopA, stopOrder: 2 }, { ...stopB, stopOrder: 1 }] },
  ]
  for (const other of others) expect(isSavedCourse({ ...saved, ...other }, body)).toBe(false)
})
