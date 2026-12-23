import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/courses', () => ({ searchTmapPlaces: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { searchTmapPlaces } = await import('@/api/courses')
const { default: PlaceSearchPanel } = await import('./PlaceSearchPanel.vue')

const place = (n) => ({ sourceType: 'TMAP', externalPlaceId: `p${n}`, placeName: `장소${n}`, address: '주소', lat: 37.5, lng: 127 })
const page = (from, count, totalPages = 1) => ({
  content: Array.from({ length: count }, (_, i) => place(from + i)), page: 1, size: 20, totalElements: 25, totalPages,
})

let wrapper = null
let scroll = null
/** 결과 한 줄의 자리(화면 위에서부터) */
let rowTop = 0

function mountPanel(props = {}) {
  wrapper = mount(PlaceSearchPanel, { props, attachTo: document.body })
  return wrapper
}
const count = (w) => w.find('.search__count')
const type = (w, text) => w.find('input[type="search"]').setValue(text)
async function search(w, text = '카페') {
  w.find('input[type="search"]').element.focus()
  await type(w, text)
  await w.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  vi.mocked(searchTmapPlaces).mockReset().mockResolvedValue(page(1, 3))
  rowTop = window.innerHeight + 100
  scroll = vi.fn()
  window.HTMLElement.prototype.scrollIntoView = scroll
  vi.spyOn(window.HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top: rowTop, bottom: rowTop + 70 }))
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  delete window.HTMLElement.prototype.scrollIntoView
  delete window.matchMedia
  delete window.visualViewport
  vi.restoreAllMocks()
})

/** 손가락으로 쓰는 기기나 움직임을 줄인 기기로 만든다 */
const device = (...matched) => {
  window.matchMedia = (query) => ({ matches: matched.some((m) => query.includes(m)) })
}

describe('검색 결과로 옮기기', () => {
  it('첫 결과가 화면 아래에 있으면 결과 문구로 옮기고, 마우스 기기에서는 입력칸에 포커스를 둔다', async () => {
    const w = mountPanel()
    await search(w)
    expect(scroll).toHaveBeenCalledTimes(1)
    expect(scroll.mock.contexts[0]).toBe(count(w).element)
    expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' })
    expect(document.activeElement).toBe(w.find('input[type="search"]').element)
    expect(count(w).attributes('aria-live')).toBeUndefined()
  })

  it('첫 결과가 다 보이면 옮기지 않는다', async () => {
    rowTop = 100
    await search(mountPanel())
    expect(scroll).not.toHaveBeenCalled()
  })

  it('자판이 가린 결과는 보이지 않는 것으로 본다', async () => {
    rowTop = 400
    window.visualViewport = { offsetTop: 0, height: 380 }
    await search(mountPanel())
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('움직임을 줄인 기기에서는 바로 옮긴다', async () => {
    device('prefers-reduced-motion')
    await search(mountPanel())
    expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' })
  })

  it('터치 기기에서는 포커스를 결과 문구로 옮기고, 같은 문구를 알림으로 또 읽지 않는다', async () => {
    device('pointer: coarse')
    const w = mountPanel()
    await search(w)
    expect(document.activeElement).toBe(count(w).element)
    expect(count(w).text()).toContain('검색 결과 25곳')
    expect(count(w).attributes('aria-live')).toBe('off')

    // 결과가 없으면 포커스를 옮기지 않으므로 알린다
    vi.mocked(searchTmapPlaces).mockResolvedValue(page(1, 0, 0))
    await search(w, '없는곳')
    expect(document.activeElement).toBe(w.find('input[type="search"]').element)
    expect(count(w).attributes('aria-live')).toBeUndefined()
  })

  it('결과 더 보기, 결과 없음, 오류에서는 옮기지 않는다', async () => {
    vi.mocked(searchTmapPlaces).mockResolvedValueOnce(page(1, 20, 2)).mockResolvedValueOnce(page(21, 5, 2))
    const w = mountPanel()
    await search(w)
    scroll.mockClear()
    await w.find('.search__more button').trigger('click')
    await flushPromises()
    expect(w.findAll('.result')).toHaveLength(25)
    vi.mocked(searchTmapPlaces).mockResolvedValueOnce(page(1, 0, 0))
    await search(w, '없는곳')
    vi.mocked(searchTmapPlaces).mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    await search(w, '오류')
    expect(scroll).not.toHaveBeenCalled()
  })

  it.each([
    ['글자를 바꿨으면', async (w) => type(w, '카페 이름')],
    ['다른 칸으로 갔으면', async () => document.querySelector('#other').focus()],
  ])('기다리는 동안 %s 옮기지 않는다', async (_, act) => {
    device('pointer: coarse')
    let respond
    vi.mocked(searchTmapPlaces).mockReturnValue(new Promise((r) => (respond = r)))
    const other = document.body.appendChild(Object.assign(document.createElement('input'), { id: 'other' }))
    const w = mountPanel()
    await search(w)
    await act(w)
    const focused = document.activeElement
    respond(page(1, 3))
    await flushPromises()
    other.remove()
    expect(w.findAll('.result')).toHaveLength(3)
    expect(scroll).not.toHaveBeenCalled()
    expect(focused).not.toBe(count(w).element)
    expect(count(w).attributes('aria-live')).toBeUndefined()
  })
})

describe('찾는 중', () => {
  it('같은 이름은 다시 보내지 않고, 다른 이름으로 바꾸면 앞 요청을 끊고 새로 찾는다', async () => {
    const answers = []
    vi.mocked(searchTmapPlaces).mockImplementation(() => new Promise((r) => answers.push(r)))
    const w = mountPanel()
    const button = w.find('button[type="submit"]')
    await search(w)
    await search(w)
    await w.find('form').trigger('submit')
    expect(searchTmapPlaces).toHaveBeenCalledTimes(1)
    expect([button.text(), button.attributes('aria-busy'), button.attributes('disabled')]).toEqual(['찾는 중', 'true', undefined])

    await search(w, '공원')
    expect(searchTmapPlaces).toHaveBeenCalledTimes(2)
    expect(vi.mocked(searchTmapPlaces).mock.calls[0][1].signal.aborted).toBe(true)
    answers[1](page(5, 1))
    await flushPromises()
    answers[0](page(1, 3))
    await flushPromises()
    expect(w.findAll('.result__name').map((n) => n.text())).toEqual(['장소5'])
    expect(button.text()).toBe('찾기')
    await search(w, '공원') // 끝난 뒤에는 다시 찾을 수 있다
    expect(searchTmapPlaces).toHaveBeenCalledTimes(3)
  })
})

describe('고른 결과 줄의 안내', () => {
  it('누른 줄에만 보이고, 다른 줄을 누르면 옮겨 가고, 새로 찾으면 사라진다', async () => {
    const w = mountPanel()
    await search(w)
    const rows = () => w.findAll('.result').map((r) => r.find('.result__note').exists())
    expect(rows()).toEqual([false, false, false])
    await w.findAll('.result button')[1].trigger('click')
    await w.setProps({ feedback: { text: '경유지로 넣었어요.', error: false } })
    expect(rows()).toEqual([false, true, false])
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' })
    expect(scroll.mock.contexts.at(-1)).toBe(w.find('.result__note').element)
    await w.findAll('.result button')[2].trigger('click')
    await w.setProps({ feedback: { text: '이미 경유지에 있어요.', error: true } })
    expect(rows()).toEqual([false, false, true])
    expect(w.find('.result__note').classes()).toContain('is-error')
    // 읽어 주는 일은 화면의 알림이 맡는다
    expect(w.find('.result__note').attributes('role')).toBeUndefined()
    await search(w, '다른 곳')
    expect(rows()).toEqual([false, false, false])
  })
})
