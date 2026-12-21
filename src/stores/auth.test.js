import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({ getMe: vi.fn() }))
vi.mock('@/api/auth', () => ({
  logout: vi.fn(),
  oauthLoginUrl: (p) => `/oauth2/authorization/${p}`,
}))

const { ApiError, refreshAccessToken } = await import('@/api/http')
const { getMe } = await import('@/api/users')
const { logout: apiLogout } = await import('@/api/auth')
const { getAccessToken, setAccessToken } = await import('@/api/token')
const { useAuthStore, safeRedirect } = await import('./auth')

const ME = { userId: '7', nickname: '마실', provider: 'KAKAO' }

afterEach(() => {
  // 스토어의 토큰 구독을 풀어 다음 테스트에 남지 않게 한다
  useAuthStore().$dispose()
})

beforeEach(() => {
  setActivePinia(createPinia())
  setAccessToken(null)
  vi.mocked(refreshAccessToken).mockReset()
  vi.mocked(getMe).mockReset()
  vi.mocked(apiLogout).mockReset()
  sessionStorage.clear()
})

describe('init', () => {
  it('refresh가 401이면 비로그인으로 끝나고 ready가 된다', async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
    const auth = useAuthStore()
    await auth.init()
    expect(auth.ready).toBe(true)
    expect(auth.isLoggedIn).toBe(false)
    expect(getMe).not.toHaveBeenCalled()
  })

  it('백엔드가 꺼져 있어도(5xx·네트워크) 비로그인으로 끝난다', async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(502, 'UNKNOWN', 'bad gateway'))
    const auth = useAuthStore()
    await auth.init()
    expect(auth.ready).toBe(true)
    expect(auth.isLoggedIn).toBe(false)
  })

  it('refresh 성공 뒤 /users/me로 회원 정보를 채운다', async () => {
    vi.mocked(refreshAccessToken).mockImplementation(async () => {
      setAccessToken('tok')
      return { userId: '7', accessToken: 'tok' }
    })
    vi.mocked(getMe).mockResolvedValue(ME)
    const auth = useAuthStore()
    await auth.init()
    expect(auth.user).toEqual(ME)
    expect(auth.isLoggedIn).toBe(true)
  })

  it('여러 번 불러도 refresh는 한 번', async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
    const auth = useAuthStore()
    await Promise.all([auth.init(), auth.init(), auth.init()])
    expect(refreshAccessToken).toHaveBeenCalledTimes(1)
  })

  it('다른 요청의 refresh 실패로 토큰이 사라지면 로그인 상태도 비운다', async () => {
    vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok'))
    vi.mocked(getMe).mockResolvedValue(ME)
    const auth = useAuthStore()
    await auth.init()
    setAccessToken(null)
    expect(auth.isLoggedIn).toBe(false)
  })
})

describe('토큰과 user 맞추기', () => {
  it('init 실패 뒤 다른 요청의 재시도로 토큰이 생기면 /users/me를 다시 읽는다', async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x'))
    vi.mocked(getMe).mockResolvedValue(ME)
    const auth = useAuthStore()
    await auth.init()
    expect(auth.isLoggedIn).toBe(false)

    setAccessToken('recovered') // http.js의 401 재시도에서 refresh가 성공한 상황
    await flushPromises()
    expect(getMe).toHaveBeenCalledTimes(1)
    expect(auth.user).toEqual(ME)
  })

  it('토큰이 연달아 바뀌어도 /users/me는 한 번만 부른다', async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
    let resolveMe
    vi.mocked(getMe).mockImplementation(() => new Promise((r) => (resolveMe = r)))
    const auth = useAuthStore()
    await auth.init()

    setAccessToken('a')
    setAccessToken('b')
    setAccessToken('c')
    expect(getMe).toHaveBeenCalledTimes(1)
    resolveMe(ME)
    await flushPromises()
    expect(auth.user).toEqual(ME)
  })

  it('init 진행 중의 토큰 변경은 init이 처리하므로 따로 부르지 않는다', async () => {
    vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok'))
    vi.mocked(getMe).mockResolvedValue(ME)
    const auth = useAuthStore()
    await auth.init()
    expect(getMe).toHaveBeenCalledTimes(1)
  })

  it('/users/me 응답 전에 로그아웃(토큰 없음)되면 user를 채우지 않는다', async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
    let resolveMe
    vi.mocked(getMe).mockImplementation(() => new Promise((r) => (resolveMe = r)))
    const auth = useAuthStore()
    await auth.init()

    setAccessToken('tok')
    setAccessToken(null)
    resolveMe(ME)
    await flushPromises()
    expect(auth.user).toBeNull()
  })
})

describe('logout 즉시 정리', () => {
  it('첫 await 전에 토큰·user를 비우고 세션 세대를 올린다', async () => {
    const { getSessionGeneration } = await import('@/api/token')
    vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok'))
    vi.mocked(getMe).mockResolvedValue(ME)
    let finishLogout
    vi.mocked(apiLogout).mockImplementation(() => new Promise((r) => (finishLogout = r)))
    const auth = useAuthStore()
    await auth.init()

    const before = getSessionGeneration()
    const p = auth.logout()
    expect(auth.user).toBeNull()
    expect(getAccessToken()).toBeNull()
    expect(getSessionGeneration()).toBe(before + 1)
    finishLogout(null)
    await p
    expect(auth.user).toBeNull()
  })

  it('로그아웃 전에 시작한 /users/me 응답은 버린다', async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError(401, 'INVALID_REFRESH_TOKEN', 'x'))
    let resolveMe
    vi.mocked(getMe).mockImplementation(() => new Promise((r) => (resolveMe = r)))
    vi.mocked(apiLogout).mockResolvedValue(null)
    const auth = useAuthStore()
    await auth.init()

    setAccessToken('tok') // loadMe 시작
    await auth.logout()
    setAccessToken('other') // 다른 경로로 토큰이 생겨도 옛 세대의 응답은 쓰지 않는다
    resolveMe(ME)
    await flushPromises()
    expect(auth.user).toBeNull()
  })
})

describe('logout', () => {
  it('X-Masil-Member용 userId를 넘기고, 서버가 실패해도 로컬 상태를 비운다', async () => {
    vi.mocked(refreshAccessToken).mockImplementation(async () => setAccessToken('tok'))
    vi.mocked(getMe).mockResolvedValue(ME)
    vi.mocked(apiLogout).mockRejectedValue(new ApiError(409, 'MEMBER_MISMATCH', 'x'))
    const auth = useAuthStore()
    await auth.init()
    await auth.logout()
    expect(apiLogout).toHaveBeenCalledWith('7')
    expect(auth.user).toBeNull()
    expect(getAccessToken()).toBeNull()
  })
})

describe('setSession', () => {
  it('받은 토큰을 저장하고 내 정보를 읽는다', async () => {
    vi.mocked(getMe).mockResolvedValue(ME)
    const auth = useAuthStore()
    await auth.setSession({ userId: '7', accessToken: 'signup-tok' })
    expect(getAccessToken()).toBe('signup-tok')
    expect(auth.user).toEqual(ME)
    expect(auth.ready).toBe(true)
  })
})

describe('로그인 뒤 돌아갈 경로', () => {
  it('앱 안 경로만 보관하고 한 번 꺼내면 지운다', () => {
    const auth = useAuthStore()
    const original = window.location
    // jsdom에서 페이지 이동을 막는다
    Object.defineProperty(window, 'location', { value: { href: '' }, configurable: true })
    try {
      auth.startLogin('kakao', '/courses/new')
      expect(window.location.href).toBe('/oauth2/authorization/kakao')
      expect(auth.consumeLoginRedirect()).toBe('/courses/new')
      expect(auth.consumeLoginRedirect()).toBeNull()
    } finally {
      Object.defineProperty(window, 'location', { value: original, configurable: true })
    }
  })

  it.each([
    ['/me', '/me'],
    ['//evil.com', '/'],
    ['/\\evil.com', '/'],
    ['https://evil.com', '/'],
    [null, '/'],
  ])('safeRedirect(%s) → %s', (input, expected) => {
    expect(safeRedirect(input)).toBe(expected)
  })
})
