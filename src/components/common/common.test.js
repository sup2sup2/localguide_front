import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import ChipGroup from './ChipGroup.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import LoadingBlock from './LoadingBlock.vue'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const mounted = []
function track(wrapper) {
  mounted.push(wrapper)
  return wrapper
}
afterEach(() => {
  while (mounted.length) mounted.pop().unmount()
})

describe('ChipGroup 한 줄로 밀어 보기(scrollable)', () => {
  const rect = (left, width) => ({ left, right: left + width, width })
  const options = ['전체', '관광지', '음식점'].map((label, value) => ({ label, value }))

  it('고른 버튼이 가려져 있으면 옆으로만 밀고, 오른쪽에 더 있는 동안만 표시한다', async () => {
    const w = track(mount(ChipGroup, { props: { options, modelValue: 0, label: '유형', scrollable: true } }))
    const el = w.element
    el.scrollIntoView = vi.fn()
    Object.defineProperties(el, { clientWidth: { value: 300 }, scrollWidth: { value: 600 } })
    el.getBoundingClientRect = () => rect(0, 300)
    w.findAll('button').forEach((b, i) => {
      b.element.getBoundingClientRect = () => rect(i * 250 - el.scrollLeft, 80)
    })
    await w.trigger('scroll')
    expect(w.classes()).toContain('has-more')

    await w.setProps({ modelValue: 2 })
    expect(el.scrollLeft).toBe(328) // 오른쪽에 48px을 남긴다
    await w.trigger('scroll')
    expect(w.classes()).not.toContain('has-more')
    expect(el.scrollIntoView).not.toHaveBeenCalled()

    await w.setProps({ modelValue: 1 })
    expect(el.scrollLeft).toBe(202)
  })

  it('켜지 않으면 밀지 않는다', async () => {
    const w = track(mount(ChipGroup, { props: { options, modelValue: 0, label: '유형' } }))
    w.element.getBoundingClientRect = () => rect(0, 10)
    await w.setProps({ modelValue: 2 })
    expect(w.element.scrollLeft).toBe(0)
    expect(w.classes()).not.toContain('chip-group--scrollable')
  })
})

describe('ChipGroup', () => {
  const OPTIONS = [
    { value: 'ALL', label: '전체' },
    { value: 'LOCAL', label: '현지인 노트' },
    { value: 'TOUR', label: '관광공사 정보' },
  ]

  function mountTabs(props = {}) {
    return track(
      mount(ChipGroup, {
        props: { options: OPTIONS, modelValue: 'ALL', label: '출처', mode: 'tabs', ...props },
        attachTo: document.body,
      }),
    )
  }

  it('tabs: 화살표·Home·End로 옆 탭을 고르고 그 탭에 포커스한다', async () => {
    const w = mountTabs()
    const tabs = () => w.findAll('[role="tab"]')

    await tabs()[0].trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue').at(-1)).toEqual(['LOCAL'])
    expect(document.activeElement).toBe(tabs()[1].element)

    await tabs()[0].trigger('keydown', { key: 'ArrowLeft' })
    expect(w.emitted('update:modelValue').at(-1)).toEqual(['TOUR'])
    expect(document.activeElement).toBe(tabs()[2].element)

    await tabs()[0].trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(tabs()[2].element)
  })

  it('옵션 순서가 바뀐 뒤에도 인덱스에 맞는 버튼으로 포커스한다', async () => {
    const w = mountTabs()
    await w.setProps({ options: [...OPTIONS].reverse(), modelValue: 'TOUR' })
    const tabs = w.findAll('[role="tab"]')
    expect(tabs.map((t) => t.text())).toEqual(['관광공사 정보', '현지인 노트', '전체'])

    await tabs[0].trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue').at(-1)).toEqual(['LOCAL'])
    expect(document.activeElement).toBe(tabs[1].element)
    expect(document.activeElement.textContent.trim()).toBe('현지인 노트')
  })

  it('tabs: 선택된 탭만 tabindex 0, aria-selected', () => {
    const w = mountTabs({ modelValue: 'LOCAL' })
    const tabs = w.findAll('[role="tab"]')
    expect(tabs.map((t) => t.attributes('tabindex'))).toEqual(['-1', '0', '-1'])
    expect(tabs.map((t) => t.attributes('aria-selected'))).toEqual(['false', 'true', 'false'])
  })

  it('chips: role=group과 aria-pressed, 화살표 키는 쓰지 않는다', async () => {
    const w = track(mount(ChipGroup, { props: { options: OPTIONS, modelValue: 'ALL', label: '유형' } }))
    expect(w.attributes('role')).toBe('group')
    const chips = w.findAll('button')
    expect(chips.map((c) => c.attributes('aria-pressed'))).toEqual(['true', 'false', 'false'])
    await chips[0].trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await chips[2].trigger('click')
    expect(w.emitted('update:modelValue').at(-1)).toEqual(['TOUR'])
  })
})

describe('LoadingBlock', () => {
  it('role=status만 두고 aria-live·aria-busy는 두지 않는다', () => {
    const w = track(mount(LoadingBlock, { props: { label: '코스를 불러오는 중' } }))
    expect(w.attributes('role')).toBe('status')
    expect(w.attributes('aria-live')).toBeUndefined()
    expect(w.attributes('aria-busy')).toBeUndefined()
    expect(w.text()).toContain('코스를 불러오는 중')
  })
})

describe('ConfirmDialog', () => {
  // jsdom에는 showModal/close가 없어 브라우저처럼 흉내 낸다. close 이벤트는 브라우저처럼 비동기로 보낸다.
  beforeAll(() => {
    const proto = window.HTMLDialogElement.prototype
    proto.showModal = function showModal() {
      this.setAttribute('open', '')
    }
    proto.close = function close() {
      if (!this.hasAttribute('open')) return
      this.removeAttribute('open')
      setTimeout(() => this.dispatchEvent(new Event('close')))
    }
  })

  function mountDialog(props = {}) {
    return track(
      mount(ConfirmDialog, {
        props: { open: true, title: '코스를 지울까요?', message: '지운 코스는 되돌릴 수 없어요.', ...props },
        attachTo: document.body,
      }),
    )
  }

  // 브라우저가 대화상자를 직접 닫는 상황(예: Chrome에서 Esc 연타)
  async function browserForceClose(w) {
    w.find('dialog').element.close()
    await sleep(0)
    await flushPromises()
  }

  it('열리면 취소 버튼에 포커스한다', async () => {
    const w = mountDialog()
    await flushPromises()
    expect(w.find('dialog').element.open).toBe(true)
    expect(document.activeElement.textContent.trim()).toBe('취소')
  })

  it('브라우저가 직접 닫으면 cancel과 update:open(false)를 내보내고, 다시 열 수 있다', async () => {
    const w = mountDialog()
    await flushPromises()
    await browserForceClose(w)
    expect(w.emitted('cancel')).toHaveLength(1)
    expect(w.emitted('update:open')).toEqual([[false]])

    await w.setProps({ open: false })
    await w.setProps({ open: true })
    await flushPromises()
    expect(w.find('dialog').element.open).toBe(true)
  })

  it('loading 중 강제로 닫히면 cancel 없이 update:open(false)만 내보낸다', async () => {
    const w = mountDialog({ loading: true })
    await flushPromises()
    await browserForceClose(w)
    expect(w.emitted('cancel')).toBeUndefined()
    expect(w.emitted('update:open')).toEqual([[false]])
  })

  // 포인터 누름. 연 때부터 ms 뒤에 눌렀다. jsdom의 timeStamp는 performance.now()와 기준이 달라 직접 정한다
  function pointer(el, opened, ms) {
    const at = (type) => {
      const e = new MouseEvent(type, { detail: 1, bubbles: true, cancelable: true })
      Object.defineProperty(e, 'timeStamp', { value: opened + ms })
      el.dispatchEvent(e)
    }
    for (const type of ['mousedown', 'mouseup', 'click']) at(type)
  }

  it('연 직후 두 번째 누름은 확인도 취소도 바깥 누르기도 하지 않고, 포커스는 취소 버튼에 둔다', async () => {
    let now = 1000
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now)
    const w = mountDialog()
    await flushPromises()
    const [cancel, confirm] = w.findAll('button').map((b) => b.element)
    now = 1150
    confirm.focus()
    for (const el of [confirm, cancel, w.find('dialog').element]) pointer(el, 1000, 150)
    expect(w.emitted()).not.toHaveProperty('confirm')
    expect(w.emitted()).not.toHaveProperty('cancel')
    expect(document.activeElement).toBe(cancel)
    now = 3000
    pointer(confirm, 1000, 2000)
    expect(w.emitted('confirm')).toHaveLength(1)

    // 닫았다가 다시 열면 처음부터 다시 센다
    await w.setProps({ open: false })
    now = 5000
    await w.setProps({ open: true })
    await flushPromises()
    pointer(confirm, 5000, 150)
    expect(w.emitted('confirm')).toHaveLength(1)
    clock.mockRestore()
  })

  it('키보드(detail 0)로는 연 직후에도 확인하고 취소할 수 있다', async () => {
    const w = mountDialog()
    await flushPromises()
    const [cancel, confirm] = w.findAll('button')
    await confirm.trigger('click')
    expect(w.emitted('confirm')).toHaveLength(1)
    await cancel.trigger('click')
    expect(w.emitted('cancel')).toHaveLength(1)
  })

  it('누른 곳과 뗀 곳이 모두 바깥일 때만 닫는다', async () => {
    const w = mountDialog()
    await flushPromises()
    const outside = w.find('dialog')
    const inside = w.find('.confirm-dialog__title')
    // 누른 곳과 뗀 곳이 다르면 브라우저는 click을 공통 조상(dialog)에 보낸다
    const press = async (from, to) => {
      await from.trigger('mousedown')
      await to.trigger('mouseup')
      await (from === to ? to : outside).trigger('click')
    }
    await press(inside, outside)
    await press(outside, inside)
    await press(inside, inside)
    expect(w.emitted('cancel')).toBeUndefined()
    await press(outside, outside)
    expect(w.emitted('cancel')).toHaveLength(1)
    expect(w.emitted('update:open')).toEqual([[false]])
  })

  it('부모가 open을 false로 바꿔 닫으면 이벤트를 다시 내보내지 않는다', async () => {
    const w = mountDialog()
    await flushPromises()
    await w.setProps({ open: false })
    await sleep(0)
    await flushPromises()
    expect(w.find('dialog').element.open).toBe(false)
    expect(w.emitted('update:open')).toBeUndefined()
    expect(w.emitted('cancel')).toBeUndefined()
  })

  it('부모가 닫았다가 close 이벤트 전에 바로 다시 열어도 열린 상태를 유지한다', async () => {
    const w = mountDialog()
    await flushPromises()
    await w.setProps({ open: false })
    await w.setProps({ open: true })
    await sleep(0)
    await flushPromises()
    expect(w.find('dialog').element.open).toBe(true)
    expect(w.emitted('update:open')).toBeUndefined()
  })

  it('Esc(cancel 이벤트)는 기본 닫기를 막고, loading 중에는 아무것도 내보내지 않는다', async () => {
    const w = mountDialog({ loading: true })
    await flushPromises()
    const ev = new Event('cancel', { cancelable: true })
    w.find('dialog').element.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(w.emitted('cancel')).toBeUndefined()

    await w.setProps({ loading: false })
    const ev2 = new Event('cancel', { cancelable: true })
    w.find('dialog').element.dispatchEvent(ev2)
    expect(w.emitted('cancel')).toHaveLength(1)
    expect(w.emitted('update:open')).toEqual([[false]])
  })
})
