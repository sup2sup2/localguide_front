import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/files', () => ({ downloadBlob: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { downloadBlob } = await import('@/api/files')
const { default: GuideCard } = await import('./GuideCard.vue')

const ITEM = {
  recruitId: '3', nickname: '부암동주민', regionName: '서울특별시 종로구', title: '성곽길 산책', meetingAt: '2099-12-25T10:00:00',
  meetingPlace: '창의문 앞', maxParticipants: 4, approvedCount: 1, feeAmount: 10000, status: 'OPEN',
  images: [{ fileId: 'a' }, { fileId: 'b' }, { fileId: 'c' }],
}
let wrapper = null

async function mountCard(over = {}) {
  wrapper = mount(GuideCard, {
    props: { item: { ...ITEM, ...over } },
    global: { stubs: { RouterLink: RouterLinkStub } },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}
const open = async (w) => {
  await w.find('.guide-card__photo').trigger('click')
  await flushPromises()
}
/** 지금 보이는 사진의 대체 문구 */
const shown = (w) => w.findAll('.tour-photo').filter((p) => p.element.style.display !== 'none').map((p) => p.find('.tour-photo__img').attributes('alt'))
const requested = () => vi.mocked(downloadBlob).mock.calls.map(([id]) => id)

beforeEach(() => {
  URL.createObjectURL = vi.fn((blob) => `blob:${blob.name}`)
  URL.revokeObjectURL = vi.fn()
  vi.mocked(downloadBlob).mockReset().mockImplementation(async (id) => new File(['x'], id))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('투어 카드 사진', () => {
  it('사진이 없으면 사진 자리를 두지 않는다', async () => {
    const w = await mountCard({ images: [] })
    expect(w.find('.guide-card__photo').exists()).toBe(false)
    expect(downloadBlob).not.toHaveBeenCalled()
  })

  it('첫 사진만 받아 작게 보이고, 몇 장인지 알린다', async () => {
    const w = await mountCard()
    const button = w.find('.guide-card__photo')
    expect(button.attributes('aria-label')).toBe('성곽길 산책 사진 3장 보기')
    expect(button.find('img').attributes('src')).toBe('blob:a')
    expect(requested()).toEqual(['a'])
  })

  it('누르면 카드를 사진으로 채우고 앞뒤로 넘긴다', async () => {
    const w = await mountCard()
    await open(w)
    expect(shown(w)).toEqual(['성곽길 산책 사진 1'])
    expect(w.find('.viewer__count').text()).toContain('1 / 3')
    expect(document.activeElement.textContent.trim()).toBe('돌아가기')
    expect(w.find('.guide-card__info').attributes('inert')).toBeDefined()

    await w.find('[aria-label="다음 사진"]').trigger('click')
    await flushPromises()
    expect(shown(w)).toEqual(['성곽길 산책 사진 2'])
    await w.find('.viewer').trigger('keydown', { key: 'ArrowLeft' })
    await w.find('[aria-label="이전 사진"]').trigger('click')
    await flushPromises()
    expect(shown(w)).toEqual(['성곽길 산책 사진 3'])
    expect(requested()).toEqual(['a', 'b', 'c'])
  })

  it.each([
    ['돌아가기 버튼', (w) => w.find('.viewer__back').trigger('click')],
    ['Esc', (w) => w.find('.viewer').trigger('keydown', { key: 'Escape' })],
  ])('%s: 투어 정보로 돌아가고 포커스를 사진 버튼에 돌려준다', async (_name, close) => {
    const w = await mountCard()
    await open(w)
    await close(w)
    await flushPromises()
    expect(w.find('.viewer').exists()).toBe(false)
    expect(w.find('.guide-card__info').attributes('inert')).toBeUndefined()
    expect(document.activeElement).toBe(w.find('.guide-card__photo').element)
  })

  it('한 장이면 넘기는 버튼을 두지 않는다', async () => {
    const w = await mountCard({ images: [{ fileId: 'a' }] })
    await open(w)
    expect(w.findAll('.viewer__move')).toHaveLength(0)
    expect(shown(w)).toEqual(['성곽길 산책 사진'])
  })

  it('사진을 받지 못하면 카드에는 장수만 보이고, 열면 다시 받을 수 있다', async () => {
    vi.mocked(downloadBlob).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const w = await mountCard()
    expect(w.find('.guide-card__photo').text()).toBe('사진 3')
    await open(w)
    expect(w.text()).toContain('사진을 불러오지 못했어요.')
    vi.mocked(downloadBlob).mockImplementation(async (id) => new File(['x'], id))
    await w.findAll('button').find((b) => b.text() === '다시 불러오기').trigger('click')
    await flushPromises()
    expect(shown(w)).toEqual(['성곽길 산책 사진 1'])
  })
})
