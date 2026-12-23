import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, refreshAccessToken: vi.fn() }
})
vi.mock('@/api/users', () => ({ getMe: vi.fn(), checkNickname: vi.fn(), updateNickname: vi.fn() }))
vi.mock('@/api/auth', () => ({ logout: vi.fn(), oauthLoginUrl: (p) => `/oauth2/authorization/${p}` }))

const { ApiError } = await import('@/api/http')
const { checkNickname, updateNickname } = await import('@/api/users')
const { setAccessToken } = await import('@/api/token')
const { useAuthStore } = await import('@/stores/auth')
const { default: NicknameEditor } = await import('./NicknameEditor.vue')
const { isValidNickname, nicknameProblem } = await import('./nickname')

const DEBOUNCE = 10
const ME = { userId: '7', nickname: '마실', provider: 'KAKAO' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let wrapper = null

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function mountEditor(user = ME) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  setAccessToken('tok')
  auth.user = { ...user }
  wrapper = mount(NicknameEditor, {
    props: { debounce: DEBOUNCE },
    global: { plugins: [pinia] },
    attachTo: document.body,
  })
  return { w: wrapper, auth }
}

async function openEditor(w) {
  await w.find('button').trigger('click')
  await flushPromises()
  return w.find('input')
}

async function typeAndWait(input, value) {
  await input.setValue(value)
  await sleep(DEBOUNCE + 15)
  await flushPromises()
}

beforeEach(() => {
  vi.mocked(checkNickname).mockReset()
  vi.mocked(updateNickname).mockReset()
})

afterEach(() => {
  if (wrapper) {
    wrapper.unmount()
    wrapper = null
    useAuthStore().$dispose()
  }
  setAccessToken(null)
})

describe('nickname 규칙', () => {
  it('한글·영문·숫자 2~12자만 맞다', () => {
    expect(isValidNickname('마실')).toBe(true)
    expect(isValidNickname('walk12')).toBe(true)
    expect(isValidNickname('가나다라마바사아자차카타')).toBe(true) // 12자
    expect(isValidNickname('가나다라마바사아자차카타파')).toBe(false) // 13자
    expect(isValidNickname('마')).toBe(false)
    expect(isValidNickname('마실 회원')).toBe(false)
    expect(isValidNickname('마실회원#1')).toBe(false)
    expect(isValidNickname('ㅋㅋㅠㅠ')).toBe(true) // 낱자
    expect(isValidNickname('마실\u3164')).toBe(false) // 보이지 않는 한글 채움 문자
    expect(isValidNickname('마실'.normalize('NFD'))).toBe(false) // 겉모습이 같은 조합용 자모
    expect(nicknameProblem('a!')).toContain('한글, 영문, 숫자만')
    expect(nicknameProblem('a')).toContain('2자 이상')
  })
})

describe('NicknameEditor', () => {
  it('편집을 열면 입력에 포커스하고 규칙 안내를 aria-describedby로 잇는다', async () => {
    const { w } = await mountEditor()
    const input = await openEditor(w)
    expect(document.activeElement).toBe(input.element)
    const label = w.find('label')
    expect(label.attributes('for')).toBe(input.attributes('id'))
    const ruleId = input.attributes('aria-describedby').split(' ')[0]
    expect(w.find(`#${ruleId}`).text()).toContain('2~12자')
  })

  it('형식에 맞지 않으면 서버에 묻지 않고 오류를 role=alert로 보인다', async () => {
    const { w } = await mountEditor()
    const input = await openEditor(w)
    await typeAndWait(input, '마실!')
    const alert = w.find('[role="alert"]')
    expect(alert.text()).toContain('한글, 영문, 숫자만')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(input.attributes('aria-describedby')).toContain(alert.attributes('id'))
    expect(checkNickname).not.toHaveBeenCalled()
  })

  it('형식이 틀린 채 저장하면 요청하지 않고 입력으로 포커스를 돌린다', async () => {
    const { w } = await mountEditor()
    const input = await openEditor(w)
    await input.setValue('a')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(updateNickname).not.toHaveBeenCalled()
    expect(w.find('[role="alert"]').text()).toContain('2자 이상')
    expect(document.activeElement).toBe(input.element)
  })

  it('입력을 멈추면 사용 가능 여부를 보여 주고, 이미 쓰는 닉네임이면 저장하지 않는다', async () => {
    vi.mocked(checkNickname).mockResolvedValue({ nickname: '산책러', available: false })
    const { w } = await mountEditor()
    const input = await openEditor(w)
    await typeAndWait(input, '산책러')
    expect(checkNickname).toHaveBeenCalledWith('산책러')
    expect(w.find('.nick__status').text()).toContain('이미 쓰고 있는 닉네임')

    await w.find('form').trigger('submit')
    await flushPromises()
    expect(updateNickname).not.toHaveBeenCalled()
    expect(w.find('[role="alert"]').text()).toContain('이미 쓰고 있는 닉네임')
  })

  it('저장할 때 서버가 DUPLICATE_NICKNAME을 주면 오류를 보이고 입력에 포커스한다', async () => {
    vi.mocked(updateNickname).mockRejectedValue(new ApiError(409, 'DUPLICATE_NICKNAME', 'x'))
    const { w } = await mountEditor()
    const input = await openEditor(w)
    await input.setValue('산책러')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[role="alert"]').text()).toContain('이미 쓰고 있는 닉네임')
    expect(document.activeElement).toBe(input.element)
  })

  it('저장할 때 서버가 INVALID_NICKNAME을 주면 형식 안내를 보인다', async () => {
    vi.mocked(updateNickname).mockRejectedValue(new ApiError(400, 'INVALID_NICKNAME', 'x'))
    const { w } = await mountEditor()
    const input = await openEditor(w)
    await input.setValue('산책러')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[role="alert"]').text()).toContain('2~12자')
  })

  it('늦게 도착한 이전 입력의 확인 결과는 무시한다', async () => {
    const first = deferred()
    const second = deferred()
    vi.mocked(checkNickname).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { w } = await mountEditor()
    const input = await openEditor(w)

    await typeAndWait(input, '산책')
    await typeAndWait(input, '산책러')
    expect(checkNickname).toHaveBeenCalledTimes(2)

    second.resolve({ nickname: '산책러', available: true })
    await flushPromises()
    first.resolve({ nickname: '산책', available: false })
    await flushPromises()

    expect(w.find('.nick__status').text()).toBe('쓸 수 있는 닉네임이에요.')
  })

  describe('한글을 조합하는 중', () => {
    /** 조합 중에는 브라우저가 compositionstart 뒤에 input만 보낸다 */
    async function compose(input, values) {
      await input.trigger('compositionstart')
      for (const v of values) {
        input.element.value = v
        await input.trigger('input')
      }
    }

    it('입력칸에 보이는 글자로, 멈춘 뒤 한 번만 확인한다', async () => {
      vi.mocked(checkNickname).mockResolvedValue({ available: true })
      const { w } = await mountEditor()
      const input = await openEditor(w)
      await compose(input, ['산ㅊ', '산채', '산책', '산책ㄹ', '산책러'])
      await sleep(DEBOUNCE + 15)
      await flushPromises()
      expect(vi.mocked(checkNickname).mock.calls).toEqual([['산책러']])
      expect(input.element.value).toBe('산책러')
    })

    it.each([{ isComposing: true }, { keyCode: 229 }])('Esc(%j)로 편집을 닫지 않고, 조합이 끝난 뒤의 Esc는 닫는다', async (init) => {
      const { w } = await mountEditor()
      const input = await openEditor(w)
      const esc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, ...init })
      input.element.dispatchEvent(esc)
      await flushPromises()
      expect(esc.defaultPrevented).toBe(false)
      expect(w.find('input').exists()).toBe(true)
      await input.trigger('keydown', { key: 'Escape' })
      await flushPromises()
      expect(w.find('input').exists()).toBe(false)
    })
  })

  it('빠르게 여러 번 입력하면 마지막 값만 확인한다', async () => {
    vi.mocked(checkNickname).mockResolvedValue({ nickname: '산책러', available: true })
    const { w } = await mountEditor()
    const input = await openEditor(w)
    await input.setValue('산')
    await input.setValue('산책')
    await typeAndWait(input, '산책러')
    expect(checkNickname).toHaveBeenCalledTimes(1)
    expect(checkNickname).toHaveBeenCalledWith('산책러')
  })

  it('저장하면 스토어를 갱신하고 편집을 닫은 뒤 바꾸기 버튼으로 포커스를 돌린다', async () => {
    vi.mocked(updateNickname).mockResolvedValue({ ...ME, nickname: '산책러' })
    const { w, auth } = await mountEditor()
    const input = await openEditor(w)
    await input.setValue('  산책러 ')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(updateNickname).toHaveBeenCalledWith('산책러')
    expect(auth.user.nickname).toBe('산책러')
    expect(w.find('form').exists()).toBe(false)
    expect(w.find('.nick__value').text()).toBe('산책러')
    expect(document.activeElement?.textContent).toContain('닉네임 바꾸기')
    expect(w.find('.nick__saved').text()).toContain('산책러')
  })

  it('자동 생성 닉네임(#)이면 바꾸기를 권하는 안내를 보인다', async () => {
    const { w } = await mountEditor({ ...ME, nickname: '마실회원#1' })
    expect(w.find('.nick__hint').exists()).toBe(true)
    const input = await openEditor(w)
    expect(input.element.value).toBe('')
  })

  it('규칙에 맞는 닉네임이면 안내가 없다', async () => {
    const { w } = await mountEditor()
    expect(w.find('.nick__hint').exists()).toBe(false)
  })
})
