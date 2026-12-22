import { describe, expect, it } from 'vitest'
import { MAX_COURSE_PLACES, clock, defaultPicks, sceneUrl, youtubeId } from './videoModel'

const ID = 'Rs6KqKhL_7k'

describe('youtubeId', () => {
  it('공유 링크에서 영상 ID를 꺼낸다', () => {
    for (const link of [
      `https://www.youtube.com/watch?v=${ID}&pp=ygUM6rWt64K07Jes7ZaJ`,
      `http://m.youtube.com/watch?app=desktop&v=${ID}`,
      ` youtu.be/${ID}?si=abc `,
      `https://youtube.com/shorts/${ID}`,
      `https://www.youtube.com/live/${ID}/`,
    ]) {
      expect(youtubeId(link), link).toBe(ID)
    }
  })

  it('영상 링크가 아니면 빈 문자열이다', () => {
    for (const link of [
      null,
      '',
      ID,
      'https://www.youtube.com/@channel',
      'https://www.youtube.com/watch?v=short',
      `https://youtube.com.evil.example/watch?v=${ID}`,
      `https://www.youtube.com@evil.example/watch?v=${ID}`,
      `javascript://www.youtube.com/watch?v=${ID}`,
    ]) {
      expect(youtubeId(link), String(link)).toBe('')
    }
  })
})

describe('장면 시각과 처음에 골라 둘 장소', () => {
  it('초를 영상 시각으로 바꾼다', () => {
    expect([0, 65, 3725, null, -1].map(clock)).toEqual(['0:00', '1:05', '1:02:05', '', ''])
    expect(sceneUrl(ID, 65)).toBe(`https://www.youtube.com/watch?v=${ID}&t=65s`)
  })

  it('지도에서 찾은 곳만, 코스에 담을 수 있는 만큼 고른다', () => {
    const places = Array.from({ length: 15 }, (_, i) => ({ place: i === 1 ? null : {} }))
    expect(defaultPicks(places)).toHaveLength(MAX_COURSE_PLACES)
    expect(defaultPicks(places).slice(0, 3)).toEqual([0, 2, 3])
  })
})
