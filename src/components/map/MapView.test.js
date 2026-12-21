import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// jsdom에는 레이아웃이 없어 Leaflet을 그대로 쓸 수 없으므로 호출만 확인한다.
const fake = vi.hoisted(() => {
  const state = {}
  function reset() {
    state.map = {
      setView: vi.fn(),
      fitBounds: vi.fn(),
      remove: vi.fn(),
      invalidateSize: vi.fn(),
    }
    state.layer = { clearLayers: vi.fn(), addTo: vi.fn(() => state.layer) }
    state.markers = []
    state.polylines = []
  }
  reset()
  const L = {
    map: vi.fn(() => state.map),
    tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
    layerGroup: vi.fn(() => state.layer),
    divIcon: vi.fn((opts) => ({ divIcon: opts })),
    marker: vi.fn((latlng, opts) => {
      const m = { latlng, opts, bindTooltip: vi.fn(), addTo: vi.fn() }
      state.markers.push(m)
      return m
    }),
    polyline: vi.fn((latlngs, opts) => {
      const p = { latlngs, opts, addTo: vi.fn() }
      state.polylines.push(p)
      return p
    }),
    latLngBounds: vi.fn((points) => ({ points })),
  }
  return { state, reset, L }
})

vi.mock('leaflet', () => ({ default: fake.L }))

const { default: MapView } = await import('./MapView.vue')

let wrapper = null
function mountMap(props = {}) {
  wrapper = mount(MapView, { props, attachTo: document.body })
  return wrapper
}

beforeEach(() => {
  fake.reset()
  Object.values(fake.L).forEach((fn) => fn.mockClear())
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('MapView', () => {
  it('OSM 타일과 출처 표기를 넣고, 휠 확대를 끈다', () => {
    const w = mountMap({ label: '관광지 위치 지도' })
    const el = w.find('[role="region"]')
    expect(el.attributes('aria-label')).toBe('관광지 위치 지도')

    expect(fake.L.map).toHaveBeenCalledWith(el.element, expect.objectContaining({ scrollWheelZoom: false }))
    const [url, opts] = fake.L.tileLayer.mock.calls[0]
    expect(url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    expect(opts.attribution).toContain('OpenStreetMap')
    expect(opts.attribution).toContain('contributors')
  })

  it('마커가 하나면 그 점으로 setView한다', () => {
    mountMap({ markers: [{ lat: 37.57, lng: 126.98, title: '경복궁' }] })
    expect(fake.state.markers).toHaveLength(1)
    expect(fake.state.markers[0].latlng).toEqual([37.57, 126.98])
    const [tip] = fake.state.markers[0].bindTooltip.mock.calls[0]
    expect(tip).toBeInstanceOf(HTMLElement)
    expect(tip.textContent).toBe('경복궁')
    expect(fake.state.map.setView).toHaveBeenCalledWith([37.57, 126.98], expect.any(Number))
    expect(fake.state.map.fitBounds).not.toHaveBeenCalled()
  })

  it('번호 핀은 divIcon으로 그리고, end 핀은 다른 색 클래스를 쓴다. 라벨은 HTML로 해석하지 않는다', () => {
    mountMap({
      markers: [
        { lat: 37.5, lng: 126.9, label: 1, variant: 'start' },
        { lat: 37.6, lng: 127.0, label: '<b>2</b>', variant: 'end' },
      ],
    })
    const htmls = fake.L.divIcon.mock.calls.map(([o]) => o.html)
    expect(htmls[0]).toContain('masil-pin--start')
    expect(htmls[0]).toContain('>1<')
    expect(htmls[1]).toContain('masil-pin--end')
    expect(htmls[1]).toContain('&lt;b&gt;2&lt;/b&gt;')
    expect(htmls[1]).not.toContain('<b>')
  })

  it('여러 점과 경로는 fitBounds로 모두 보이게 하고, 잘못된 좌표는 뺀다', () => {
    mountMap({
      markers: [
        { lat: 37.5, lng: 126.9 },
        { lat: null, lng: 127 },
      ],
      polyline: [
        [37.5, 126.9],
        [37.55, 126.95],
        [37.6, 127.0],
      ],
      fitPadding: 40,
    })
    expect(fake.state.markers).toHaveLength(1)
    expect(fake.state.polylines).toHaveLength(1)
    expect(fake.state.polylines[0].latlngs).toHaveLength(3)
    const [points] = fake.L.latLngBounds.mock.calls[0]
    expect(points).toHaveLength(4)
    expect(fake.state.map.fitBounds).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ padding: [40, 40] }))
  })

  it('마커가 바뀌면 다시 그린다', async () => {
    const w = mountMap({ markers: [{ lat: 37.5, lng: 126.9 }] })
    expect(fake.state.layer.clearLayers).toHaveBeenCalledTimes(1)
    await w.setProps({ markers: [{ lat: 37.5, lng: 126.9 }, { lat: 37.6, lng: 127 }] })
    await nextTick()
    expect(fake.state.layer.clearLayers).toHaveBeenCalledTimes(2)
    expect(fake.state.markers).toHaveLength(3)
    expect(fake.state.map.fitBounds).toHaveBeenCalled()
  })

  it('점이 없으면 기본 위치를 보여 준다', () => {
    mountMap()
    expect(fake.state.map.setView).toHaveBeenCalledTimes(1)
  })

  it('숨겨진 자리(크기 0)에서 보이게 되면 다시 전체가 보이게 맞춘다', () => {
    const observers = []
    const original = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      constructor(cb) {
        this.cb = cb
        this.disconnect = vi.fn()
        observers.push(this)
      }
      observe() {}
    }
    try {
      mountMap({ markers: [{ lat: 37.5, lng: 126.9 }, { lat: 37.6, lng: 127 }] })
      expect(fake.state.map.fitBounds).toHaveBeenCalledTimes(1)
      const [ro] = observers

      ro.cb([{ contentRect: { width: 0, height: 0 } }])
      expect(fake.state.map.fitBounds).toHaveBeenCalledTimes(1)

      ro.cb([{ contentRect: { width: 400, height: 300 } }])
      expect(fake.state.map.invalidateSize).toHaveBeenCalled()
      expect(fake.state.map.fitBounds).toHaveBeenCalledTimes(2)

      // 이미 보이는 상태에서 크기만 바뀌면 사용자가 옮긴 화면을 유지한다
      ro.cb([{ contentRect: { width: 500, height: 300 } }])
      expect(fake.state.map.fitBounds).toHaveBeenCalledTimes(2)
    } finally {
      globalThis.ResizeObserver = original
    }
  })

  it('언마운트하면 map.remove()를 부른다', () => {
    const w = mountMap({ markers: [{ lat: 37.5, lng: 126.9 }] })
    w.unmount()
    wrapper = null
    expect(fake.state.map.remove).toHaveBeenCalledTimes(1)
  })
})
