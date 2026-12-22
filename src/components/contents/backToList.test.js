import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRouter, createWebHistory } from 'vue-router'

const Blank = { template: '<div />' }
let wrapper = null
let router = null

const path = () => router.currentRoute.value.fullPath
/** jsdom의 방문 기록 이동은 비동기다 */
const settle = async () => {
  await new Promise((r) => setTimeout(r, 60))
  await flushPromises()
}
const back = async () => {
  await wrapper.find('button').trigger('click')
  await settle()
}

/**
 * jsdom에 없는 Navigation API를 흉내 낸다. 주소만 있으면 되므로 기록을 직접 적는다.
 * @param {string[]} urls 이 탭의 기록. 마지막이 지금 화면
 */
const stubEntries = (...urls) => {
  window.navigation = {
    currentEntry: { index: urls.length - 1 },
    entries: () => urls.map((url) => ({ url: new URL(url, window.location.origin).href })),
  }
}

beforeEach(async () => {
  vi.resetModules() // 기억한 목록을 비운다
  const { useBackToList } = await import('./backToList')
  const Detail = {
    setup: () => ({ back: useBackToList('/explore?source=LOCAL') }),
    template: '<button @click="back">목록으로</button>',
  }
  window.history.replaceState(null, '', '/start')
  router = createRouter({
    history: createWebHistory(),
    routes: [
      ...['/start', '/', '/explore', '/me', '/admin/contents', '/courses', '/posts/:id/edit'].map((p) => ({ path: p, component: Blank })),
      { path: '/posts/:id', component: Detail },
    ],
  })
  await router.push('/start')
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [router] } })
  await flushPromises()
})

afterEach(() => {
  wrapper.unmount()
  router.options.history.destroy()
  delete window.navigation
  vi.restoreAllMocks()
})

it.each(['/', '/explore?page=3&sort=title', '/me', '/admin/contents?tab=post'])(
  '%s에서 왔으면 새로 이동하지 않고 그 기록으로 되돌아간다',
  async (list) => {
    await router.push(list)
    await router.push('/posts/1')
    const push = vi.spyOn(router, 'push')
    await back()
    expect(path()).toBe(list)
    expect(push).not.toHaveBeenCalled()
  },
)

it('두 번 눌러도 목록에서 멈춘다', async () => {
  await router.push('/explore?page=3')
  await router.push('/posts/1')
  const go = vi.spyOn(router, 'go')
  const button = wrapper.find('button')
  button.trigger('click')
  button.trigger('click')
  await settle()
  expect(path()).toBe('/explore?page=3')
  expect(go).toHaveBeenCalledTimes(1)
})

it.each([
  ['뒤로 가다가', '/explore?page=3'],
  ['새로 이동하다가', '/courses'],
])('%s 목록 화면을 불러오지 못했어도 다시 누르면 이동한다', async (_, from) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await router.push(from)
  await router.push('/posts/1')
  let broken = true
  router.beforeEach(() => {
    if (broken) throw new Error('화면 파일을 받지 못함')
  })
  // 새로 이동할 때의 실패는 push가 돌려준 약속으로도 전해진다
  const push = router.push
  vi.spyOn(router, 'push').mockImplementation((to) => push(to).catch(() => {}))
  await back()
  expect(path()).toBe('/posts/1')
  broken = false
  await back()
  expect(path()).toBe(from === '/courses' ? '/explore?source=LOCAL' : from)
})

it('다른 문서로 떠났다가 앞으로 가기로 되살아나도 다시 눌린다', async () => {
  await router.push('/explore?page=3')
  await router.push('/posts/1')
  const go = vi.spyOn(router, 'go').mockImplementation(() => {}) // 라우터에는 아무 일도 알려지지 않는다
  const button = wrapper.find('button')
  await button.trigger('click')
  window.dispatchEvent(new Event('pagehide'))
  await button.trigger('click')
  expect(go).toHaveBeenCalledTimes(2)
})

it('이동이 취소됐어도 다시 누르면 이동한다', async () => {
  await router.push('/explore?page=3')
  await router.push('/posts/1')
  const allow = router.beforeEach(() => false)
  await back()
  expect(path()).toBe('/posts/1')
  allow()
  await back()
  expect(path()).toBe('/explore?page=3')
})

it.each([1, 2, 3, 4])('기록이 %i칸이면 자리 번호와 관계없이 그만큼만 뒤로 간다', async (extra) => {
  await router.push('/explore?page=3')
  await router.push('/posts/1')
  // 본문으로 건너뛰기를 거듭 쓰면 브라우저 기록은 한 칸인데 vue-router의 자리 번호는 계속 늘어난다
  window.history.replaceState({ ...window.history.state, back: '/posts/1#main', position: 50 + extra }, '')
  stubEntries('/start', '/explore?page=3', '/posts/1', ...Array(extra - 1).fill('/posts/1#main'))
  const go = vi.spyOn(router, 'go').mockImplementation(() => {})
  await wrapper.find('button').trigger('click')
  expect(go.mock.calls).toEqual([[-extra]])
})

it('고치기와 건너뛰기를 거쳤어도 목록 기록까지 되돌아간다', async () => {
  await router.push('/explore?page=3')
  await router.push('/posts/1')
  await router.push('/posts/1/edit')
  await router.push('/posts/1')
  stubEntries('/explore?page=3', '/posts/1', '/posts/1/edit', '/posts/1')
  const push = vi.spyOn(router, 'push')
  await back()
  expect(path()).toBe('/explore?page=3')
  expect(push).not.toHaveBeenCalled()
})

it('기록을 확실히 알 수 없으면 들어온 목록의 주소로 이동한다', async () => {
  await router.push('/explore?page=3')
  await router.push('/posts/1')
  await router.push('/posts/1/edit')
  await router.push('/posts/1')
  const go = vi.spyOn(router, 'go')
  await back()
  expect(path()).toBe('/explore?page=3')
  expect(go).not.toHaveBeenCalled()
})

it('직접 들어왔거나 목록이 아닌 화면에서 왔으면 기본 목록으로 간다', async () => {
  await router.push('/posts/1')
  await back()
  expect(path()).toBe('/explore?source=LOCAL')
  await router.push('/courses')
  await router.push('/posts/2')
  stubEntries('/explore', '/courses', '/posts/2')
  await back()
  expect(path()).toBe('/explore?source=LOCAL')
})
