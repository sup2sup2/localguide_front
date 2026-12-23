import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import SignedOutNotice from './SignedOutNotice.vue'

const CHANGED = new ApiError(401, 'ACCOUNT_CHANGED', 'x')
const CAUTION = '앞에서 보낸 것이 처리됐을 수 있어요.'
let auth
let wrapper = null

beforeEach(() => {
  setActivePinia(createPinia())
  auth = useAuthStore()
})
afterEach(() => {
  wrapper?.unmount()
  auth.$dispose()
})

function text(props = {}) {
  wrapper?.unmount()
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:any(.*)*', component: { template: '<i />' } }] })
  wrapper = mount(SignedOutNotice, { props, global: { plugins: [router] } })
  return wrapper.find('.signed-out__text').text()
}

it('보내지 않았다는 말은 이 화면이 보낸 요청이 계정이 바뀌어 거절됐을 때만 한다', () => {
  expect(text({ error: CHANGED })).toContain('다른 계정으로 로그인해 요청을 보내지 않았어요')
  expect(text({ error: CHANGED, viewOnly: true })).toContain('다른 계정으로 로그인해 요청을 보내지 않았어요')

  auth.signedOutError = CHANGED
  for (const props of [{}, { viewOnly: true }, { error: new ApiError(0, 'OUTCOME_UNKNOWN', 'x') }]) {
    expect(text(props)).toContain('다른 계정으로 로그인해')
    expect(text(props)).not.toContain('보내지 않았어요')
  }
})

it('쓰던 글이 있는 화면에만 복사해 두라고 하고, 보기만 하는 화면은 새로고침하면 무엇이 보이는지 알린다', () => {
  auth.signedOutError = CHANGED
  expect(text()).toContain('복사해 두고')
  const viewing = text({ viewOnly: true })
  expect(viewing).toContain('새로고침하면 지금 로그인한 계정으로 열려요')
  expect(viewing).not.toContain('다시 해 주세요')
})

it('처리됐을 수 있는 요청의 주의는 어떤 이유를 보이든 함께 보인다', async () => {
  const props = { message: '로그아웃됐어요.', caution: CAUTION, viewOnly: true }
  expect(text(props)).toBe(`로그아웃됐어요. ${CAUTION}`)

  const recheck = vi.spyOn(auth, 'recheck')
  for (const [error, reason] of [
    [new ApiError(401, 'UNAUTHORIZED', 'x'), '아직 로그인되지 않았어요'],
    [new ApiError(0, 'NETWORK_ERROR', 'x'), '서버에 연결할 수 없어요'],
    [CHANGED, '다른 계정으로 로그인해'],
  ]) {
    recheck.mockRejectedValueOnce(error)
    await wrapper.find('button').trigger('click')
    await flushPromises()
    const shown = wrapper.find('.signed-out__text').text()
    expect(shown).toContain(reason)
    expect(shown).toContain(CAUTION)
    expect(shown).not.toContain('보내지 않았어요')
  }

  auth.signedOutError = CHANGED
  expect(text(props)).toMatch(new RegExp(`다른 계정으로 로그인해.*${CAUTION}$`))
})
