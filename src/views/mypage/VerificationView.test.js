import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/regions', () => ({ getSido: vi.fn(), getSigungu: vi.fn() }))
vi.mock('@/api/verification', () => ({ getMyVerification: vi.fn(), verifyLocal: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { useAuthStore } = await import('@/stores/auth')
const { getSido, getSigungu } = await import('@/api/regions')
const { getMyVerification, verifyLocal } = await import('@/api/verification')
const { default: VerificationView } = await import('./VerificationView.vue')

const Blank = { template: '<div />' }
const NONE = { verified: false, regionCode: null, sidoName: null, sigunguName: null, verifiedAt: null, expiresAt: null, expired: null }
const DONE = {
  verified: true,
  regionCode: '11110',
  sidoName: '서울특별시',
  sigunguName: '종로구',
  verifiedAt: '2026-12-21T10:00:00',
  expiresAt: '2027-03-21T10:00:00',
  expired: false,
}

let wrapper = null
let auth = null
const MEMBER = { userId: '7', nickname: '마실', provider: 'KAKAO' }
const getCurrentPosition = vi.fn()

function grantPosition(lat, lng) {
  getCurrentPosition.mockImplementation((ok) => ok({ coords: { latitude: lat, longitude: lng } }))
}

function denyPosition(code) {
  getCurrentPosition.mockImplementation((_ok, fail) => fail({ code }))
}

async function mountView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  auth = useAuthStore()
  auth.user = { ...MEMBER }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/me', component: Blank },
      { path: '/me/verification', component: VerificationView },
      { path: '/login', component: Blank },
    ],
  })
  await router.push('/me/verification')
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

async function pickRegion(w) {
  const [sido, sigungu] = w.findAll('select')
  await sido.setValue('11')
  await flushPromises()
  await sigungu.setValue('11110')
}

async function submit(w) {
  await w.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
  getCurrentPosition.mockReset()
  vi.mocked(getSido).mockReset().mockResolvedValue([
    { sidoCode: '11', sidoName: '서울특별시' },
    { sidoCode: '26', sidoName: '부산광역시' },
  ])
  vi.mocked(getSigungu).mockReset().mockImplementation(async (code) =>
    code === '11'
      ? [
          { sigunguCode: '11110', sigunguName: '종로구' },
          { sigunguCode: '11140', sigunguName: '중구' },
        ]
      : [{ sigunguCode: '26110', sigunguName: '중구' }],
  )
  vi.mocked(getMyVerification).mockReset().mockResolvedValue(NONE)
  vi.mocked(verifyLocal).mockReset()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  auth?.$dispose()
})

describe('VerificationView', () => {
  it('시/도를 고르면 시/군/구를 불러오고, 시/도를 바꾸면 시/군/구 선택을 비운다', async () => {
    const w = await mountView()
    const [sido, sigungu] = w.findAll('select')
    expect(sigungu.element.disabled).toBe(true)

    await pickRegion(w)
    expect(getSigungu).toHaveBeenCalledWith('11')
    expect(sigungu.element.value).toBe('11110')

    await sido.setValue('26')
    await flushPromises()
    expect(sigungu.element.value).toBe('')
    expect(sigungu.findAll('option').map((o) => o.text())).toContain('중구')
  })

  it('동네를 고르지 않고 누르면 위치를 묻지 않고 시/도 선택으로 포커스한다', async () => {
    const w = await mountView()
    await submit(w)
    expect(getCurrentPosition).not.toHaveBeenCalled()
    expect(w.find('[role="alert"]').text()).toContain('시/도를 먼저')
    expect(document.activeElement).toBe(w.findAll('select')[0].element)
  })

  it('위치 권한을 거부하면 권한 안내를 보이고 서버에 보내지 않는다', async () => {
    denyPosition(1)
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    const alert = w.find('[role="alert"]')
    expect(alert.text()).toContain('위치 권한이 꺼져 있어요')
    expect(document.activeElement).toBe(alert.element)
    expect(verifyLocal).not.toHaveBeenCalled()
  })

  it('위치를 못 찾거나 시간이 지나면 각각 안내한다', async () => {
    denyPosition(2)
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    expect(w.find('[role="alert"]').text()).toContain('현재 위치를 찾지 못했어요')

    denyPosition(3)
    await submit(w)
    expect(w.find('[role="alert"]').text()).toContain('시간이 너무 걸렸어요')
  })

  it('국내 범위 밖이면 서버에 보내지 않고 미리 알린다', async () => {
    grantPosition(35.68, 139.76) // 도쿄
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    expect(w.find('[role="alert"]').text()).toContain('국내가 아니라서')
    expect(verifyLocal).not.toHaveBeenCalled()
  })

  it('REGION_MISMATCH면 고른 동네와 다르다고 알린다', async () => {
    grantPosition(37.57, 126.98)
    vi.mocked(verifyLocal).mockRejectedValue(new ApiError(400, 'REGION_MISMATCH', 'x'))
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    expect(verifyLocal).toHaveBeenCalledWith({ lat: 37.57, lng: 126.98, regionCode: '11110' })
    expect(w.find('[role="alert"]').text()).toContain('고른 동네와 달라요')
    expect(w.find('button[type="submit"]').element.disabled).toBe(false)
  })

  it('TMAP_UNAVAILABLE이면 지도 서비스 안내를 보인다', async () => {
    grantPosition(37.57, 126.98)
    vi.mocked(verifyLocal).mockRejectedValue(new ApiError(503, 'TMAP_UNAVAILABLE', 'x'))
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    expect(w.find('[role="alert"]').text()).toContain('지도 서비스')
  })

  it('서버 확인 중에는 진행 안내를 보이고 버튼을 막는다', async () => {
    grantPosition(37.57, 126.98)
    let finish
    vi.mocked(verifyLocal).mockReturnValue(new Promise((r) => (finish = r)))
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    expect(w.find('[role="status"].verify__progress').text()).toContain('8초')
    expect(w.find('button[type="submit"]').element.disabled).toBe(true)
    await submit(w)
    expect(verifyLocal).toHaveBeenCalledTimes(1)
    finish(DONE)
    await flushPromises()
  })

  it('성공하면 지역과 만료일을 보이고 마이페이지로 돌아가는 버튼을 둔다', async () => {
    grantPosition(37.57, 126.98)
    vi.mocked(verifyLocal).mockResolvedValue(DONE)
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    const result = w.find('.verify__result')
    expect(result.text()).toContain('인증했어요')
    expect(result.text()).toContain('서울특별시 종로구 현지인')
    expect(result.text()).toContain('2027.03.21')
    expect(result.find('a[href="/me"]').exists()).toBe(true)
    expect(document.activeElement).toBe(result.find('h2').element)
  })

  it('이미 인증했으면 현재 인증과 교체 안내를 보이고 그 동네를 미리 골라 둔다', async () => {
    vi.mocked(getMyVerification).mockResolvedValue(DONE)
    const w = await mountView()
    expect(w.find('.verify__current').text()).toContain('서울특별시 종로구 현지인')
    expect(w.find('.verify__replace').text()).toContain('새 동네로 바뀌어요')
    const [sido, sigungu] = w.findAll('select')
    expect(sido.element.value).toBe('11')
    expect(sigungu.element.value).toBe('11110')
  })

  it('시/도 목록을 다시 불러오는 동안 오류 상자를 남기고, 성공하면 지운다', async () => {
    vi.mocked(getSido).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
    const w = await mountView()
    expect(w.find('.verify__form-card .error-notice').exists()).toBe(true)

    let answer
    vi.mocked(getSido).mockReturnValueOnce(new Promise((r) => (answer = r)))
    await w.find('.verify__form-card .error-notice button').trigger('click')
    expect(w.find('.verify__form-card .error-notice button').attributes('aria-busy')).toBe('true')

    answer([{ sidoCode: '11', sidoName: '서울특별시' }])
    await flushPromises()
    expect(w.find('.verify__form-card .error-notice').exists()).toBe(false)
    expect(w.findAll('select')[0].findAll('option').map((o) => o.text())).toContain('서울특별시')
  })

  it('시/군/구 목록을 다시 불러오는 동안 오류 상자를 남기고, 성공하면 지운다', async () => {
    vi.mocked(getSigungu).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x'))
    const w = await mountView()
    await w.findAll('select')[0].setValue('11')
    await flushPromises()
    const notice = () => w.find('.field .error-notice')
    expect(notice().exists()).toBe(true)

    let answer
    vi.mocked(getSigungu).mockReturnValueOnce(new Promise((r) => (answer = r)))
    await notice().find('button').trigger('click')
    expect(notice().find('button').attributes('aria-busy')).toBe('true')

    answer([{ sigunguCode: '11110', sigunguName: '종로구' }])
    await flushPromises()
    expect(notice().exists()).toBe(false)
  })

  it('오류 상자는 버튼과 aria-describedby로 이어진다', async () => {
    denyPosition(1)
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    const alert = w.find('[role="alert"]')
    expect(w.find('button[type="submit"]').attributes('aria-describedby')).toContain(alert.attributes('id'))
  })

  it('좌표를 저장하지 않는다는 안내가 있다', async () => {
    const w = await mountView()
    expect(w.text()).toContain('저장하지 않아요')
  })

  it('로그인이 풀리면 인증 정보와 고른 동네 대신 로그인 안내를 보이고, 다른 회원이면 그 회원의 것으로 다시 읽는다', async () => {
    vi.mocked(getMyVerification).mockResolvedValueOnce(DONE)
    const w = await mountView()
    auth.user = null
    await flushPromises()
    expect(w.text()).not.toContain('종로구')
    expect(w.find('form').exists()).toBe(false)
    expect(w.find('[role="alert"]').text()).toContain('로그아웃돼 현지인 인증을 할 수 없어요.')

    auth.user = { ...MEMBER, userId: '9' }
    await flushPromises()
    expect(getMyVerification).toHaveBeenCalledTimes(2)
    expect(getSido).toHaveBeenCalledTimes(1)
    expect(w.find('.verify__current').text()).not.toContain('종로구')
    expect(w.findAll('select').map((s) => s.element.value)).toEqual(['', ''])
  })

  it('위치를 찾는 동안 로그인이 풀리면, 다시 로그인해도 앞 요청으로 인증하지 않는다', async () => {
    let locate
    getCurrentPosition.mockImplementation((ok) => (locate = () => ok({ coords: { latitude: 37.57, longitude: 126.98 } })))
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    auth.user = null
    await flushPromises()
    auth.user = { ...MEMBER, userId: '9' }
    await flushPromises()
    expect(w.find('button[type="submit"]').element.disabled).toBe(false)
    locate()
    await flushPromises()
    expect(verifyLocal).not.toHaveBeenCalled()
  })

  it('인증 결과를 기다리는 동안 로그인이 풀리면 결과나 오류를 남기지 않는다', async () => {
    grantPosition(37.57, 126.98)
    let respond
    vi.mocked(verifyLocal).mockReturnValue(new Promise((r) => (respond = r)))
    const w = await mountView()
    await pickRegion(w)
    await submit(w)
    auth.user = null
    await flushPromises()
    respond(DONE)
    await flushPromises()
    auth.user = { ...MEMBER, userId: '9' }
    await flushPromises()
    expect(w.find('.verify__result').exists()).toBe(false)
    expect(w.text()).not.toContain('종로구 현지인')
  })

  it('직접 로그아웃하면 안내를 보이지 않는다', async () => {
    const w = await mountView()
    auth.signedOutHere = true
    auth.user = null
    await flushPromises()
    expect(w.text()).not.toContain('할 수 없어요')
  })
})
