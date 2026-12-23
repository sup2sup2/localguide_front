import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import ErrorNotice from './ErrorNotice.vue'

let wrapper = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

/** 포커스를 옮길 틈(타이머)까지 기다린다 */
const settle = async () => {
  await nextTick()
  await new Promise((r) => setTimeout(r, 10))
}

/** state: 'error' | 'loading' | 'done'. keep이면 다시 시도하는 동안 안내를 그대로 두고 버튼만 끈다 */
function mountPage({ keep = false, heading = true, onRetry = () => {} } = {}) {
  const state = ref('error')
  const Page = {
    components: { ErrorNotice },
    setup: () => ({ state, keep, heading, onRetry }),
    template: `
      <main id="main" tabindex="-1">
        <h1 tabindex="-1">화면 제목</h1>
        <section>
          <h2 v-if="heading">댓글</h2>
          <ErrorNotice v-if="state === 'error' || (keep && state === 'loading')" message="실패"
            retry :retrying="state === 'loading'" @retry="onRetry" />
          <p v-else>{{ state }}</p>
        </section>
        <section><h2>다른 구역</h2><button id="other">다른 버튼</button></section>
      </main>`,
  }
  wrapper = mount(Page, { attachTo: document.body })
  return state
}

const retryButton = () => wrapper.find('.error-notice__retry').element
async function pressRetry(state) {
  retryButton().focus()
  retryButton().click()
  state.value = 'loading'
  await settle()
}

describe('ErrorNotice: 다시 시도한 뒤 포커스', () => {
  it('안내가 사라지면 가까운 구역의 제목으로 옮기고, 또 실패하면 버튼으로 돌려준다', async () => {
    const state = mountPage()
    await pressRetry(state)
    expect(document.activeElement).toBe(wrapper.find('section h2').element)
    state.value = 'error'
    await settle()
    expect(document.activeElement).toBe(retryButton())
    await pressRetry(state)
    state.value = 'done'
    await settle()
    expect(document.activeElement).toBe(wrapper.find('section h2').element)
  })

  it('안내가 남는 화면은 끝났을 때만 옮긴다', async () => {
    const state = mountPage({ keep: true })
    await pressRetry(state)
    retryButton().blur() // 브라우저는 꺼진 버튼의 포커스를 body로 뺀다
    state.value = 'error'
    await settle()
    expect(document.activeElement).toBe(retryButton())
    await pressRetry(state)
    state.value = 'done'
    await settle()
    expect(document.activeElement).toBe(wrapper.find('section h2').element)
  })

  it('구역에 제목이 없으면 더 바깥의 제목으로 옮긴다', async () => {
    const state = mountPage({ heading: false })
    await pressRetry(state)
    expect(document.activeElement).toBe(wrapper.find('h1').element)
  })

  it('화면이 스스로 옮겼거나 사용자가 다른 곳으로 갔으면 건드리지 않는다', async () => {
    let state = mountPage({ onRetry: () => wrapper.find('h1').element.focus() })
    await pressRetry(state)
    expect(document.activeElement).toBe(wrapper.find('h1').element)
    state.value = 'error'
    await settle()
    expect(document.activeElement).toBe(wrapper.find('h1').element)
    wrapper.unmount()

    state = mountPage()
    await pressRetry(state)
    document.getElementById('other').focus()
    state.value = 'error'
    await settle()
    expect(document.activeElement).toBe(document.getElementById('other'))
  })

  it('누르지 않은 안내가 사라지거나 생겨도 옮기지 않는다', async () => {
    const state = mountPage()
    state.value = 'done'
    await settle()
    state.value = 'error'
    await settle()
    expect(document.activeElement).toBe(document.body)
  })
})
