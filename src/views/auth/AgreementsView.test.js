import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({ getMe: vi.fn() }))
vi.mock('@/api/auth', () => ({
  submitAgreements: vi.fn(),
  logout: vi.fn(async () => null),
  oauthLoginUrl: (p) => `/oauth2/authorization/${p}`,
}))

const { ApiError } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { submitAgreements } = await import('@/api/auth')
const { getAccessToken, setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { default: AgreementsView } = await import('./AgreementsView.vue')

const Blank = { template: '<div />' }
const ME = { userId: '7', nickname: '마실', provider: 'KAKAO' }
let wrapper = null

async function mountView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/me', component: Blank },
      { path: '/login', component: Blank },
      { path: '/signup/agreements', component: AgreementsView },
    ],
  })
  await router.push('/signup/agreements')
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router, auth: useAuthStore() }
}

const checkboxes = (w) => w.findAll('input[type="checkbox"]') // [모두, 약관, 개인정보]
const joinButton = (w) => w.find('button[type="submit"]')

beforeEach(() => {
  setAccessToken(null)
  sessionStorage.clear()
  vi.mocked(submitAgreements).mockReset()
  vi.mocked(getMe).mockReset()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useAuthStore().$dispose()
})

describe('AgreementsView', () => {
  it('두 항목에 모두 동의해야 가입하기가 켜진다', async () => {
    const { w } = await mountView()
    expect(joinButton(w).element.disabled).toBe(true)

    await checkboxes(w)[1].setValue(true)
    expect(joinButton(w).element.disabled).toBe(true)
    expect(checkboxes(w)[0].element.indeterminate).toBe(true)

    await checkboxes(w)[2].setValue(true)
    expect(joinButton(w).element.disabled).toBe(false)
    expect(checkboxes(w)[0].element.checked).toBe(true)
  })

  it('모두 동의를 켜고 끄면 두 항목이 함께 바뀐다', async () => {
    const { w } = await mountView()
    await checkboxes(w)[0].setValue(true)
    expect(checkboxes(w)[1].element.checked).toBe(true)
    expect(checkboxes(w)[2].element.checked).toBe(true)
    expect(joinButton(w).element.disabled).toBe(false)

    await checkboxes(w)[0].setValue(false)
    expect(checkboxes(w)[1].element.checked).toBe(false)
    expect(joinButton(w).element.disabled).toBe(true)
  })

  it('가입하면 {true,true}를 보내고 setSession 뒤 보관한 위치로 옮긴다', async () => {
    sessionStorage.setItem('masil-login-redirect', '/me')
    vi.mocked(submitAgreements).mockResolvedValue({ userId: '7', accessToken: 'tok' })
    vi.mocked(getMe).mockResolvedValue(ME)
    const { w, router, auth } = await mountView()
    const setSession = vi.spyOn(auth, 'setSession')

    await checkboxes(w)[0].setValue(true)
    await w.find('form').trigger('submit')
    await w.find('form').trigger('submit') // 중복 제출
    await flushPromises()

    expect(submitAgreements).toHaveBeenCalledTimes(1)
    expect(submitAgreements).toHaveBeenCalledWith({ termsAgreed: true, privacyAgreed: true })
    expect(setSession).toHaveBeenCalledWith({ userId: '7', accessToken: 'tok' })
    expect(getAccessToken()).toBe('tok')
    expect(auth.user).toEqual(ME)
    expect(router.currentRoute.value.fullPath).toBe('/me')
  })

  it('보관한 위치가 없으면 홈으로 간다', async () => {
    vi.mocked(submitAgreements).mockResolvedValue({ userId: '7', accessToken: 'tok' })
    vi.mocked(getMe).mockResolvedValue(ME)
    const { w, router } = await mountView()
    await checkboxes(w)[0].setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  it('SIGNUP_SESSION_EXPIRED면 가입 시간이 지났다고 알리고 로그인 화면 버튼을 보인다', async () => {
    vi.mocked(submitAgreements).mockRejectedValue(new ApiError(401, 'SIGNUP_SESSION_EXPIRED', 'x'))
    const { w, router } = await mountView()
    await checkboxes(w)[0].setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()

    const alert = w.find('[role="alert"]')
    expect(alert.text()).toContain('가입 시간이 지났어요')
    expect(alert.attributes('id')).toBe('agree-error')
    expect(document.activeElement).toBe(alert.element)
    expect(joinButton(w).element.disabled).toBe(true)
    expect(joinButton(w).attributes('aria-describedby')).toBe('agree-error')
    expect(checkboxes(w)[1].element.disabled).toBe(true)
    expect(router.currentRoute.value.fullPath).toBe('/signup/agreements')
    expect(getAccessToken()).toBe(null)

    const relogin = alert.findAll('button').find((b) => b.text() === '로그인 화면으로 가기')
    await relogin.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/login')
  })

  it.each([
    ['/me?tab=1', '/me?tab=1'],
    ['//evil.example.com', undefined],
  ])('가입 시간이 지나 로그인 화면으로 갈 때 보관한 위치(%s)를 이어 준다', async (saved, redirect) => {
    sessionStorage.setItem('masil-login-redirect', saved)
    vi.mocked(submitAgreements).mockRejectedValue(new ApiError(401, 'SIGNUP_SESSION_EXPIRED', 'x'))
    const { w, router } = await mountView()
    await checkboxes(w)[0].setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    await w.findAll('[role="alert"] button').find((b) => b.text() === '로그인 화면으로 가기').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe(redirect)
  })

  it('그 밖의 오류는 messageOf 문구를 보이고 다시 시도할 수 있다', async () => {
    vi.mocked(submitAgreements).mockRejectedValue(new ApiError(403, 'INVALID_ORIGIN', 'x'))
    const { w } = await mountView()
    await checkboxes(w)[0].setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[role="alert"]').text()).toContain('허용되지 않은 주소')
    expect(joinButton(w).element.disabled).toBe(false)
  })

  it('가입 취소는 {false,false}를 보내고 홈으로 간다', async () => {
    vi.mocked(submitAgreements).mockResolvedValue(null)
    const { w, router } = await mountView()
    const cancel = w.findAll('button').find((b) => b.text() === '가입 취소')
    await cancel.trigger('click')
    await flushPromises()
    expect(submitAgreements).toHaveBeenCalledWith({ termsAgreed: false, privacyAgreed: false })
    expect(router.currentRoute.value.fullPath).toBe('/')
  })
})
