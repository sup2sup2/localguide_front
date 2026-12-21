import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({
  getMe: vi.fn(),
  getWithdrawalPreview: vi.fn(),
  getMyCourses: vi.fn(),
  withdraw: vi.fn(),
}))
vi.mock('@/api/auth', () => ({ logout: vi.fn(async () => null), oauthLoginUrl: (p) => `/oauth2/authorization/${p}` }))

const { ApiError } = await import('@/api/http')
const { getWithdrawalPreview, getMyCourses, withdraw } = await import('@/api/users')
const { logout: apiLogout } = await import('@/api/auth')
const { getAccessToken, getSessionGeneration, setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { consumeWithdrawalNotice } = await import('@/components/mypage/withdrawalNotice')
const { default: WithdrawView } = await import('./WithdrawView.vue')

const Blank = { template: '<div />' }
let wrapper = null

beforeAll(() => {
  // jsdom에는 showModal/close가 없어 흉내 낸다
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

async function mountView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  setAccessToken('tok')
  auth.user = { userId: '7', nickname: '마실', provider: 'KAKAO' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/me', component: Blank },
      { path: '/me/withdraw', component: WithdrawView },
    ],
  })
  await router.push('/me/withdraw')
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router, auth }
}

const submitButton = (w) => w.find('form button[type="submit"]')
const dialogConfirm = (w) => w.findAll('dialog button').find((b) => b.text() === '탈퇴하기')

beforeEach(() => {
  sessionStorage.clear()
  vi.mocked(getWithdrawalPreview).mockReset().mockResolvedValue({ userId: '7', localPosts: 3, refreshTokens: 2 })
  vi.mocked(getMyCourses).mockReset().mockResolvedValue([{ courseId: '1' }, { courseId: '2' }])
  vi.mocked(withdraw).mockReset()
  vi.mocked(apiLogout).mockClear()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useAuthStore().$dispose()
  setAccessToken(null)
})

describe('WithdrawView', () => {
  it('지워질 항목 수를 보여 준다', async () => {
    const { w } = await mountView()
    const text = w.find('.withdraw__list').text()
    expect(text).toContain('내가 쓴 글')
    expect(text).toContain('3개')
    expect(text).toContain('2곳')
    expect(text).toContain('내 산책 코스')
    expect(text).toContain('2개')
    expect(w.text()).toContain('탈퇴한 회원')
  })

  it('확인 체크 전에는 탈퇴하기가 꺼져 있다', async () => {
    const { w } = await mountView()
    expect(submitButton(w).element.disabled).toBe(true)
    await w.find('input[type="checkbox"]').setValue(true)
    expect(submitButton(w).element.disabled).toBe(false)
  })

  it('확인 대화상자에서 탈퇴하면 서버 로그아웃 없이 세션을 정리하고 홈으로 간다', async () => {
    vi.mocked(withdraw).mockResolvedValue(null)
    const { w, router, auth } = await mountView()
    const generation = getSessionGeneration()

    await w.find('input[type="checkbox"]').setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('dialog').element.open).toBe(true)
    expect(withdraw).not.toHaveBeenCalled()

    await dialogConfirm(w).trigger('click')
    await flushPromises()

    expect(withdraw).toHaveBeenCalledTimes(1)
    expect(getAccessToken()).toBe(null)
    expect(getSessionGeneration()).toBe(generation + 1)
    expect(auth.user).toBe(null)
    expect(auth.isLoggedIn).toBe(false)
    expect(apiLogout).not.toHaveBeenCalled()
    expect(router.currentRoute.value.fullPath).toBe('/')
    expect(consumeWithdrawalNotice()).toBe(true)
    expect(consumeWithdrawalNotice()).toBe(false)
  })

  it('탈퇴 요청이 실패하면 세션을 유지하고 오류를 보인다', async () => {
    vi.mocked(withdraw).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w, router, auth } = await mountView()
    await w.find('input[type="checkbox"]').setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    await dialogConfirm(w).trigger('click')
    await flushPromises()

    expect(getAccessToken()).toBe('tok')
    expect(auth.isLoggedIn).toBe(true)
    expect(router.currentRoute.value.fullPath).toBe('/me/withdraw')
    const alert = w.find('#withdraw-error')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toContain('서버에 문제가')
    expect(document.activeElement).toBe(alert.element)
  })

  it('미리보기를 못 불러와도 코스 수와 탈퇴 버튼은 그대로 쓸 수 있다', async () => {
    vi.mocked(getWithdrawalPreview).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x'))
    const { w } = await mountView()
    expect(w.find('.error-notice').exists()).toBe(true)
    expect(w.find('.withdraw__list').text()).toContain('2개')
    await w.find('input[type="checkbox"]').setValue(true)
    expect(submitButton(w).element.disabled).toBe(false)
  })
})
