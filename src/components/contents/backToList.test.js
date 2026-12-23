import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRouter, createWebHistory } from 'vue-router'

const Blank = { template: '<div />' }
let wrapper = null
let router = null
/** 고치기 화면의 useBackToDetail */
let edit = null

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
  const { useBackToList, useBackToDetail } = await import('./backToList')
  const Detail = {
    setup: () => ({ back: useBackToList('/explore?source=LOCAL') }),
    template: '<button @click="back">목록으로</button>',
  }
  const Tour = {
    setup: () => ({ back: useBackToList('/guides', ['/guides']) }),
    template: '<button @click="back">투어 목록으로</button>',
  }
  const Edit = {
    setup: () => (edit = useBackToDetail()),
    template: '<a href="/posts/1" @click="toDetailLink($event, `/posts/1`)">취소</a>',
  }
  window.history.replaceState(null, '', '/start')
  router = createRouter({
    history: createWebHistory(),
    routes: [
      ...['/start', '/', '/explore', '/me', '/admin/contents', '/courses', '/guides'].map((p) => ({ path: p, component: Blank })),
      { path: '/posts/:id', component: Detail },
      { path: '/posts/:id/edit', component: Edit },
      { path: '/guides/:id', component: Tour },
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

it.each(['/', '/explore?page=3&sort=title', '/courses?page=2', '/me', '/admin/contents?tab=post'])(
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
  ['새로 이동하다가', '/guides'],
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
  expect(path()).toBe(from === '/guides' ? '/explore?source=LOCAL' : from)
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

it('이동이 시작되지 않은 채 3초가 지나면 다시 눌린다(브라우저에서 불러오기를 중지한 경우)', async () => {
  await router.push('/explore?page=3')
  await router.push('/posts/1')
  vi.useFakeTimers()
  try {
    const go = vi.spyOn(router, 'go').mockImplementation(() => {})
    const button = wrapper.find('button')
    await button.trigger('click')
    vi.advanceTimersByTime(2900)
    await button.trigger('click')
    expect(go).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(200)
    await button.trigger('click')
    expect(go).toHaveBeenCalledTimes(2)
  } finally {
    vi.useRealTimers()
  }
})

it('주소가 이미 목록이면 화면 파일이 늦게 와도 다시 뒤로 가지 않는다', async () => {
  await router.push('/explore?page=3')
  await router.push('/posts/1')
  vi.useFakeTimers()
  try {
    const go = vi.spyOn(router, 'go').mockImplementation(() => {
      window.history.replaceState(window.history.state, '', '/explore?page=3')
    })
    const button = wrapper.find('button')
    await button.trigger('click')
    vi.advanceTimersByTime(10000)
    await button.trigger('click')
    expect(go).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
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
  await router.push('/guides')
  await router.push('/posts/2')
  stubEntries('/explore', '/guides', '/posts/2')
  await back()
  expect(path()).toBe('/explore?source=LOCAL')
})

describe('목록을 정해 준 상세(투어)', () => {
  it('그 목록에서 왔으면 보던 쪽의 기록으로 되돌아간다', async () => {
    await router.push('/guides?page=2')
    await router.push('/guides/3')
    const push = vi.spyOn(router, 'push')
    await back()
    expect(path()).toBe('/guides?page=2')
    expect(push).not.toHaveBeenCalled()
  })

  it('다른 목록에서 왔으면 그곳으로 돌아가지 않고 이름대로 투어 목록으로 간다', async () => {
    await router.push('/me')
    await router.push('/guides/3')
    stubEntries('/guides?page=2', '/me', '/guides/3')
    await back()
    expect(path()).toBe('/guides')
  })

  it('투어 목록은 노트의 "목록으로"가 돌아갈 곳이 아니다', async () => {
    await router.push('/guides?page=2')
    await router.push('/posts/1')
    await back()
    expect(path()).toBe('/explore?source=LOCAL')
  })
})

describe('고치기를 끝내고 상세로', () => {
  /** 목록 → 상세 → 고치기 */
  async function openEdit(detail = '/posts/1') {
    await router.push('/explore?page=3')
    await router.push(detail)
    await router.push('/posts/1/edit')
  }

  it('바로 앞이 그 상세면 그 기록으로 돌아가 상세가 겹치지 않는다', async () => {
    await openEdit('/posts/1?from=x')
    const replace = vi.spyOn(router, 'replace')
    edit.toDetail('/posts/1')
    await settle()
    expect(path()).toBe('/posts/1?from=x')
    expect(replace).not.toHaveBeenCalled()
    router.back()
    await settle()
    expect(path()).toBe('/explore?page=3')
  })

  it('저장한 뒤 "목록으로"를 누르면 새로 이동하지 않고 목록 기록으로 돌아간다', async () => {
    await openEdit()
    edit.toDetail('/posts/1')
    await settle()
    const push = vi.spyOn(router, 'push')
    await back()
    expect(path()).toBe('/explore?page=3')
    expect(push).not.toHaveBeenCalled()
  })

  it.each([
    ['다른 글의 상세', '/posts/2'],
    ['목록', '/me'],
  ])('바로 앞이 %s면 상세로 바꿔 넣는다', async (_, before) => {
    await router.push(before)
    await router.push('/posts/1/edit')
    const go = vi.spyOn(router, 'go')
    edit.toDetail('/posts/1')
    await settle()
    expect(path()).toBe('/posts/1')
    expect(go).not.toHaveBeenCalled()
    router.back()
    await settle()
    expect(path()).toBe(before)
  })

  it('돌아가는 동안 또 불러도 두 칸 뒤로 가지 않는다', async () => {
    await openEdit()
    expect(edit.isMoving()).toBe(false)
    edit.toDetail('/posts/1')
    expect(edit.isMoving()).toBe(true)
    edit.toDetail('/posts/1')
    await settle()
    expect(path()).toBe('/posts/1')
  })

  it('돌아가지 못했으면 다시 부를 때 이동한다', async () => {
    await openEdit()
    const allow = router.beforeEach(() => false)
    edit.toDetail('/posts/1')
    await settle()
    expect(path()).toBe('/posts/1/edit')
    expect(edit.isMoving()).toBe(false)
    allow()
    edit.toDetail('/posts/1')
    await settle()
    expect(path()).toBe('/posts/1')
  })

  it('고치기 기록이 겹쳤으면 실제 기록을 보고 상세까지 돌아간다', async () => {
    await openEdit()
    stubEntries('/explore?page=3', '/posts/1', '/posts/1/edit', '/posts/1/edit#x')
    const go = vi.spyOn(router, 'go').mockImplementation(() => {})
    edit.toDetail('/posts/1')
    expect(go.mock.calls).toEqual([[-2]])
  })

  it('실제 기록을 볼 수 없고 주소에 #이 있으면 뒤로 가지 않고 바꿔 넣는다', async () => {
    await openEdit()
    window.history.replaceState(window.history.state, '', '/posts/1/edit#x')
    const go = vi.spyOn(router, 'go')
    edit.toDetail('/posts/1')
    await settle()
    expect(go).not.toHaveBeenCalled()
    expect(path()).toBe('/posts/1')
  })

  it('"취소"도 상세 기록으로 돌아가고, 새 탭으로 여는 누르기는 그대로 둔다', async () => {
    await openEdit()
    const go = vi.spyOn(router, 'go')
    const link = wrapper.find('a').element
    const press = (init) => {
      const e = new MouseEvent('click', { bubbles: true, cancelable: true, ...init })
      link.addEventListener('click', () => init.ctrlKey && e.preventDefault(), { once: true }) // jsdom은 링크 이동을 못 한다
      link.dispatchEvent(e)
      return e
    }
    press({ ctrlKey: true })
    expect(go).not.toHaveBeenCalled()
    expect(press({}).defaultPrevented).toBe(true)
    await settle()
    expect(path()).toBe('/posts/1')
    router.back()
    await settle()
    expect(path()).toBe('/explore?page=3')
  })
})
