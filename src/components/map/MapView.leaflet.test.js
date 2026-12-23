// 실제 Leaflet(mock 없음)으로 마운트해, 마커 툴팁에 넣은 이름이 HTML로 해석되지 않는지 확인한다.
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import MapView from './MapView.vue'

let wrapper = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  delete window.__xss
})

describe('MapView (실제 Leaflet)', () => {
  it('툴팁에 태그가 섞인 이름은 글자로만 보인다', async () => {
    const title = '<img src=x onerror="window.__xss=1">경복궁'
    wrapper = mount(MapView, {
      props: { markers: [{ lat: 37.5796, lng: 126.9769, title, label: 1 }] },
      attachTo: document.body,
    })

    const icon = wrapper.element.querySelector('.masil-pin-icon')
    expect(icon).not.toBeNull()
    icon.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))

    const tip = document.querySelector('.leaflet-tooltip')
    expect(tip).not.toBeNull()
    expect(tip.textContent).toBe(title)
    expect(tip.querySelector('img')).toBeNull()
    expect(document.querySelector('img[onerror]')).toBeNull()
    expect(window.__xss).toBeUndefined()
  })

  it('번호 라벨에 태그가 섞여도 핀 안에 글자로 들어간다', () => {
    wrapper = mount(MapView, {
      props: { markers: [{ lat: 37.5, lng: 126.9, label: '<b>2</b>' }] },
      attachTo: document.body,
    })
    const pin = wrapper.element.querySelector('.masil-pin')
    expect(pin.textContent).toBe('<b>2</b>')
    expect(pin.querySelector('b')).toBeNull()
  })

  it('장소 이름은 핀 옆에 바로 보이고, 태그가 섞여도 글자로만 들어간다', () => {
    const name = '<img src=x onerror="window.__xss=1">통인시장'
    wrapper = mount(MapView, {
      props: { markers: [{ lat: 37.5, lng: 126.9, label: '출발', name, variant: 'start' }] },
      attachTo: document.body,
    })
    const el = wrapper.element.querySelector('.masil-pin--start .masil-pin__name')
    expect(el.textContent).toBe(name)
    expect(el.dataset.side).toBe('bottom')
    expect(el.querySelector('img')).toBeNull()
    expect(window.__xss).toBeUndefined()
  })

  it('확대·축소 버튼을 한국어로 읽는다', () => {
    wrapper = mount(MapView, { attachTo: document.body })
    const names = [...wrapper.element.querySelectorAll('.leaflet-control-zoom a')].map((a) => a.getAttribute('aria-label'))
    expect(names).toEqual(['지도 확대', '지도 축소'])
  })
})
