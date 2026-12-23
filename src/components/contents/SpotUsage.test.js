import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SpotUsage from './SpotUsage.vue'

const SPOT = {
  spotId: '7',
  addr1: '서울특별시 종로구 사직로 161',
  addr2: '(세종로)',
  tel: '02-3700-3900',
  homepage: '<a href="https://www.royalpalace.go.kr" target="_blank">www.royalpalace.go.kr</a>',
  usage: { startDate: null, endDate: null, items: [{ label: '이용시간', value: '09:00~18:00\n(월요일 휴무)' }] },
}
const mountUsage = (spot = {}) => mount(SpotUsage, { props: { spot: { ...SPOT, ...spot } } })
const labels = (w) => w.findAll('dt').map((dt) => dt.text())
const row = (w, label) => w.findAll('.usage__row').find((r) => r.find('dt').text() === label)
const usage = (items) => ({ usage: { startDate: null, endDate: null, items } })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-22T15:00:00+09:00'))
})
afterEach(() => vi.useRealTimers())

describe('SpotUsage', () => {
  it('주소, 이용 정보, 전화, 홈페이지를 차례로 보인다', () => {
    const w = mountUsage()
    expect(labels(w)).toEqual(['주소', '이용시간', '전화', '홈페이지'])
    expect(row(w, '주소').find('dd').text()).toBe('서울특별시 종로구 사직로 161 (세종로)')
    expect(row(w, '이용시간').find('.usage__value').element.textContent).toBe('09:00~18:00\n(월요일 휴무)')
    const home = row(w, '홈페이지').find('a')
    expect(home.attributes('href')).toBe('https://www.royalpalace.go.kr/')
    expect(home.attributes('target')).toBe('_blank')
    expect(home.attributes('rel')).toBe('noopener noreferrer')
    expect(home.text()).toContain('www.royalpalace.go.kr')
  })

  it('이용 정보를 받지 못해도 나머지는 보이고, 아무것도 없으면 자리를 비운다', () => {
    expect(labels(mountUsage({ usage: null }))).toEqual(['주소', '전화', '홈페이지'])
    const none = mountUsage({ usage: null, addr1: null, addr2: null, tel: null, homepage: null })
    expect(none.find('section').exists()).toBe(false)
  })

  it('http(s)가 아닌 홈페이지는 숨긴다', () => {
    const w = mountUsage({ homepage: '<a href="javascript:alert(1)">홈페이지</a>' })
    expect(labels(w)).not.toContain('홈페이지')
    expect(w.html()).not.toContain('javascript:')
  })

  it.each([
    ['(02)123-4567(내선 2)', '(02)123-4567(내선 2)', ['tel:021234567']],
    ['02-123-4567, 02-765-4321', '02-123-4567, 02-765-4321', ['tel:021234567', 'tel:027654321']],
    ['033-808-8007033-808-8009', '033-808-8007, 033-808-8009', ['tel:0338088007', 'tel:0338088009']],
    ['033-808-80070', '033-808-80070', []],
  ])('전화 %s → "%s"로 보이고 %j로 건다', (tel, text, hrefs) => {
    const phone = row(mountUsage({ tel }), '전화')
    expect(phone.findAll('a').map((a) => a.attributes('href'))).toEqual(hrefs)
    expect(phone.find('dd').text()).toBe(text)
  })

  it('번호가 없는 전화 칸은 글자만 보인다', () => {
    const phone = row(mountUsage({ tel: '홈페이지 참고' }), '전화')
    expect(phone.find('a').exists()).toBe(false)
    expect(phone.find('dd').text()).toBe('홈페이지 참고')
  })

  it('문의 줄에 같은 번호가 있으면 전화를 되풀이하지 않는다', () => {
    const w = mountUsage(usage([{ label: '문의', value: '경복궁 02-3700-3900' }]))
    expect(labels(w)).toEqual(['주소', '문의', '홈페이지'])
    expect(row(w, '문의').find('a').attributes('href')).toBe('tel:0237003900')
  })

  it.each([
    ['2026-12-01', '2026-12-22', '2026.12.01 ~ 2026.12.22', '진행 중'],
    ['2026-12-23', '2026-12-23', '2026.12.23', '예정'],
    ['2026-11-01', '2026-12-21', '2026.11.01 ~ 2026.12.21', '끝났어요'],
  ])('축제 기간 %s ~ %s은 오늘 기준으로 알려 준다', (startDate, endDate, dates, state) => {
    const period = row(mountUsage({ usage: { startDate, endDate, items: [] } }), '기간')
    expect(period.find('.usage__value').text()).toBe(dates)
    expect(period.find('.usage__state').text()).toBe(state)
  })

  it('긴 값은 접어 두고, 장소가 바뀌면 다시 접는다', async () => {
    const long = usage([{ label: '프로그램', value: '1\n2\n3\n4\n5' }])
    const w = mountUsage(long)
    const more = () => row(w, '프로그램').find('button')
    expect(more().attributes('aria-expanded')).toBe('false')
    await more().trigger('click')
    expect(more().text()).toContain('접기')
    expect(w.find('.usage__value--closed').exists()).toBe(false)
    await w.setProps({ spot: { ...SPOT, ...long, spotId: '8' } })
    expect(more().text()).toContain('더 보기')
  })
})
