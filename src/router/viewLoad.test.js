import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import ViewLoadNotice from '@/components/layout/ViewLoadNotice.vue'
import { lazyView, useViewLoad } from './viewLoad'

const view = (name) => ({ template: `<h1>${name}</h1>` })
let wrapper = null
let router
let loadTour
let loadNote
let probe
let openDocument
let reloadDocument

async function mountAt(path) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: view('홈') },
      { path: '/tour', component: lazyView(loadTour), meta: { title: '동네 투어' } },
      { path: '/note', component: lazyView(loadNote) },
    ],
  })
  wrapper = mount(
    {
      components: { ViewLoadNotice },
      setup: () => ({ load: useViewLoad(router, { probe, openDocument, reloadDocument }) }),
      template: '<ViewLoadNotice :load="load" /><RouterView />',
    },
    { global: { plugins: [router] }, attachTo: document.body },
  )
  await router.push(path).catch(() => {})
  await flushPromises()
}

const go = async (path) => {
  await router.push(path).catch(() => {})
  await flushPromises()
}
const alert = () => wrapper.find('[role="alert"]')
const press = async (text) => {
  await wrapper.findAll('button').find((b) => b.text() === text).trigger('click')
  await flushPromises()
}

beforeEach(() => {
  loadTour = vi.fn(async () => view('투어'))
  loadNote = vi.fn(async () => view('노트'))
  probe = vi.fn(async () => true)
  openDocument = vi.fn()
  reloadDocument = vi.fn()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.restoreAllMocks()
})

it('메뉴로 옮기다 화면 파일을 못 받으면 지금 화면을 두고 안내하며, 다시 시도하면 옮긴다', async () => {
  await mountAt('/')
  expect(alert().exists()).toBe(false)
  loadTour.mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
  await go('/tour')
  expect(wrapper.find('h1').text()).toBe('홈')
  expect(alert().text()).toContain('화면을 불러오지 못했어요')
  await press('다시 시도')
  expect(wrapper.find('h1').text()).toBe('투어')
  expect(alert().exists()).toBe(false)
  expect(openDocument).not.toHaveBeenCalled()
})

it('새 배포로 옛 파일이 없어졌으면 다시 시도할 때 그 주소를 새로 연다. 스스로 새로고침하지는 않는다', async () => {
  loadTour.mockRejectedValue(new TypeError('404'))
  await mountAt('/')
  await go('/tour')
  expect(openDocument).not.toHaveBeenCalled()
  await press('다시 시도')
  expect(probe).toHaveBeenCalledWith('/tour')
  expect(openDocument.mock.calls).toEqual([['/tour']])
  expect(reloadDocument).not.toHaveBeenCalled()
  // 떠나기 전 확인에서 취소했을 수 있으므로 다시 누를 수 있다
  expect(wrapper.findAll('button')[0].attributes('disabled')).toBeUndefined()
})

it('서버에 닿지 않으면 화면을 새로 열지 않아 쓰던 내용이 남고, 연결을 확인하라고 알린다', async () => {
  loadTour.mockRejectedValue(new TypeError('offline'))
  probe.mockResolvedValue(false)
  await mountAt('/')
  await go('/tour')
  await press('다시 시도')
  expect(openDocument).not.toHaveBeenCalled()
  expect(wrapper.find('h1').text()).toBe('홈')
  expect(alert().text()).toContain('인터넷 연결')
})

it('나가기 확인에서 취소하면 새로 열지 않는다', async () => {
  loadTour.mockRejectedValue(new TypeError('x'))
  await mountAt('/')
  await go('/tour')
  router.beforeEach(() => false)
  await press('다시 시도')
  expect(probe).not.toHaveBeenCalled()
  expect(openDocument).not.toHaveBeenCalled()
})

it('첫 화면을 못 받으면 빈 화면 대신 안내를 보이고, 다시 시도하면 문서를 새로 읽는다', async () => {
  loadTour.mockRejectedValue(new TypeError('x'))
  await mountAt('/tour')
  expect(wrapper.find('h1').text()).toBe('화면을 열지 못했어요')
  expect(wrapper.findAll('button').map((b) => b.text())).toEqual(['다시 시도'])
  probe.mockResolvedValueOnce(false)
  await press('다시 시도')
  expect(reloadDocument).not.toHaveBeenCalled()
  await press('다시 시도')
  expect(reloadDocument).toHaveBeenCalledTimes(1)
  await go('/note')
  expect(alert().exists()).toBe(false)
  expect(wrapper.find('h1').text()).toBe('노트')
})

it('닫거나 다른 화면으로 가면 안내가 사라진다', async () => {
  loadTour.mockRejectedValue(new TypeError('x'))
  await mountAt('/')
  await go('/tour')
  await press('닫기')
  expect(alert().exists()).toBe(false)
  await go('/tour')
  expect(alert().exists()).toBe(true)
  await go('/note')
  expect(alert().exists()).toBe(false)
})

it('기다리다 다른 화면으로 갔으면 앞 화면의 늦은 실패는 알리지 않는다', async () => {
  let fail
  loadTour.mockReturnValue(new Promise((_, reject) => (fail = reject)))
  await mountAt('/')
  const slow = router.push('/tour').catch(() => {})
  await flushPromises()
  await go('/note')
  fail(new TypeError('x'))
  await slow
  await flushPromises()
  expect(alert().exists()).toBe(false)
  expect(wrapper.find('h1').text()).toBe('노트')
})

it('스타일을 못 받은 화면은 스타일 없이 열지 않고 새로 연다', async () => {
  // vite는 한 번 실패한 CSS를 다음 import에서 건너뛰므로 다시 부르면 스타일 없이 성공한다
  loadTour.mockRejectedValueOnce(new Error('Unable to preload CSS for /assets/tour.css'))
  await mountAt('/')
  await go('/tour')
  await go('/tour')
  expect(wrapper.find('h1').text()).toBe('홈')
  await press('다시 시도')
  expect(loadTour).toHaveBeenCalledTimes(1)
  expect(openDocument).toHaveBeenCalledWith('/tour')
})

it('화면 파일과 관계없는 오류는 기록만 남긴다', async () => {
  await mountAt('/')
  router.beforeEach(() => {
    throw new Error('가드 오류')
  })
  await go('/tour')
  expect(alert().exists()).toBe(false)
  expect(console.error).toHaveBeenCalled()
})
