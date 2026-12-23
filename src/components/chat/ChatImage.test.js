import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/files', () => ({ downloadBlob: vi.fn() }))

const { downloadBlob } = await import('@/api/files')
const { default: ChatImage } = await import('./ChatImage.vue')

const PENDING = 'chat-image__img--pending'

beforeEach(() => {
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:test-${++n}`)
  URL.revokeObjectURL = vi.fn()
  vi.mocked(downloadBlob).mockReset().mockResolvedValue(new Blob(['png']))
})

describe('ChatImage', () => {
  it('사진이 그려질 때까지 자리를 지키고, 제 크기가 된 뒤에 알린다', async () => {
    const seen = []
    const w = mount(ChatImage, {
      props: { file: { fileId: '1' }, onLoad: () => seen.push(w.find('img').classes(PENDING)) },
    })
    await flushPromises()
    expect(w.find('img').classes(PENDING)).toBe(true)
    expect(seen).toEqual([])

    await w.find('img').trigger('load')
    await flushPromises()
    expect(w.find('img').classes(PENDING)).toBe(false)
    expect(seen).toEqual([false]) // 바뀌기 전에 알리면 대화방이 옛 높이로 맨 아래를 맞춘다
  })

  it('다른 사진으로 바뀌면 다시 자리를 지킨다', async () => {
    const w = mount(ChatImage, { props: { file: { fileId: '1' } } })
    await flushPromises()
    await w.find('img').trigger('load')
    await w.setProps({ file: { fileId: '2' } })
    await flushPromises()
    expect(w.find('img').attributes('src')).toBe('blob:test-2')
    expect(w.find('img').classes(PENDING)).toBe(true)
  })
})
