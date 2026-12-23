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
      { path: '/login', component: Blank },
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
    expect(text).toContain('내 마실 코스')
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

  it('로그인이 풀리면 내용과 열린 확인 창 대신 로그인 안내를 보이고, 다시 로그인되면 처음부터 확인받는다', async () => {
    const { w, auth } = await mountView()
    await w.find('input[type="checkbox"]').setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    auth.user = null
    await flushPromises()
    expect(w.find('.withdraw__list').exists()).toBe(false)
    expect(w.find('dialog').element.open).toBe(false)
    expect(w.find('[role="alert"]').text()).toContain('로그아웃돼 탈퇴할 수 없어요.')

    vi.mocked(getWithdrawalPreview).mockResolvedValue({ userId: '9', localPosts: 5, refreshTokens: 1 })
    auth.user = { userId: '9', nickname: '이웃', provider: 'KAKAO' }
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(w.find('dialog').element.open).toBe(false)
    expect(w.find('.withdraw__list').text()).toContain('5개')
    expect(submitButton(w).element.disabled).toBe(true)
    expect(withdraw).not.toHaveBeenCalled()
  })

  it('탈퇴를 마치고 홈으로 가는 동안 로그인 안내를 보이지 않는다', async () => {
    vi.mocked(withdraw).mockResolvedValue(null)
    const { w, router } = await mountView()
    await w.find('input[type="checkbox"]').setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    let pass
    const off = router.beforeResolve(() => new Promise((r) => (pass = r)))
    await dialogConfirm(w).trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/me/withdraw')
    expect(w.find('[role="alert"]').exists()).toBe(false)
    off()
    pass(true)
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('계정이 바뀌어 거절되면 그 이유를 보이고, 다시 로그인하면 사라진다', async () => {
    vi.mocked(withdraw).mockImplementation(async () => {
      const e = new ApiError(401, 'ACCOUNT_CHANGED', 'x')
      setAccessToken(null, e)
      throw e
    })
    const { w, auth } = await mountView()
    await w.find('input[type="checkbox"]').setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    await dialogConfirm(w).trigger('click')
    await flushPromises()
    expect(w.find('.signed-out').text()).toContain('다른 계정으로 로그인해 요청을 보내지 않았어요')
    expect(w.find('.signed-out').text()).not.toContain('다시 해 주세요') // 지금 계정을 탈퇴하라는 말이 된다
    auth.user = { userId: '7', nickname: '마실', provider: 'KAKAO' }
    await flushPromises()
    auth.user = null // 이번에는 다른 이유로 로그아웃됐다
    await flushPromises()
    expect(w.find('.signed-out').text()).toContain('로그아웃돼 탈퇴할 수 없어요.')
  })

  // 탈퇴를 마치는 순간 서버와 DB의 연결이 끊기면, 탈퇴됐어도 500 INTERNAL_ERROR가 온다
  it.each([
    ['응답이 끊긴', 0, 'NETWORK_ERROR', '응답을 받지 못해'],
    ['서버 오류가 난', 500, 'INTERNAL_ERROR', '서버에 문제가 생겨'],
  ])('탈퇴 요청에 %s 뒤 로그아웃되면 탈퇴됐을 수 있다고 알리고, 다시 로그인하면 잊는다', async (_, status, code, why) => {
    vi.mocked(withdraw)
      .mockRejectedValueOnce(new ApiError(status, code, 'x'))
      .mockImplementationOnce(async () => {
        setAccessToken(null)
        throw new ApiError(401, 'UNAUTHORIZED', 'x')
      })
    const { w, auth } = await mountView()
    await w.find('input[type="checkbox"]').setValue(true)
    for (const text of [`${why} 탈퇴됐는지 알 수 없어요`, '앞에서 보낸 탈퇴가 처리됐을 수 있어요']) {
      await w.find('form').trigger('submit')
      await flushPromises()
      await dialogConfirm(w).trigger('click')
      await flushPromises()
      expect(w.find('[role="alert"]').text()).toContain(text)
    }
    auth.user = { userId: '7', nickname: '마실', provider: 'KAKAO' }
    await flushPromises()
    auth.user = null
    await flushPromises()
    expect(w.find('[role="alert"]').text()).toContain('로그아웃돼 탈퇴할 수 없어요.')
  })

  it('결과를 모르는 탈퇴 요청 뒤에 계정이 바뀌면 탈퇴됐을 수 있다고 함께 알린다', async () => {
    let fail
    vi.mocked(withdraw).mockReturnValue(new Promise((_r, reject) => (fail = reject)))
    const { w } = await mountView()
    await w.find('input[type="checkbox"]').setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    await dialogConfirm(w).trigger('click')
    setAccessToken(null, new ApiError(401, 'ACCOUNT_CHANGED', 'x'))
    fail(new ApiError(0, 'TIMEOUT', 'x'))
    await flushPromises()
    const text = w.find('.signed-out').text()
    expect(text).toContain('다른 계정으로 로그인해')
    expect(text).toContain('앞에서 보낸 탈퇴가 처리됐을 수 있어요')
    expect(text).not.toContain('보내지 않았어요')
  })

  it('인터넷이 끊긴 채 보낸 탈퇴는 처리됐을 수 있다고 하지 않는다', async () => {
    vi.mocked(withdraw).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x'))
    const { w, auth } = await mountView()
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await w.find('input[type="checkbox"]').setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    await dialogConfirm(w).trigger('click')
    await flushPromises()
    online.mockRestore()
    expect(w.find('#withdraw-error').text()).toContain('서버에 연결할 수 없어요')
    auth.user = null
    await flushPromises()
    expect(w.find('.signed-out').text()).not.toContain('처리됐을 수 있어요')
  })

  it('탈퇴 요청이 세션 만료로 거절되면 확인 창을 닫고 로그인 안내만 보인다', async () => {
    vi.mocked(withdraw).mockImplementation(async () => {
      setAccessToken(null)
      throw new ApiError(401, 'UNAUTHORIZED', 'x')
    })
    const { w, auth } = await mountView()
    await w.find('input[type="checkbox"]').setValue(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    await dialogConfirm(w).trigger('click')
    await flushPromises()
    expect(w.find('dialog').element.open).toBe(false)
    expect(w.findAll('[role="alert"]').map((a) => a.text()).join()).toContain('로그아웃돼 탈퇴할 수 없어요.')
    auth.user = { userId: '7', nickname: '마실', provider: 'KAKAO' }
    await flushPromises()
    expect(w.find('#withdraw-error').exists()).toBe(false)
    expect(submitButton(w).element.disabled).toBe(true)
  })
})
