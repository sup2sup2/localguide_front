import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('@/api/files', () => ({ downloadBlob: vi.fn(async (id) => new File(['x'], id)) }))
const { default: PostPhoto } = await import('./PostPhoto.vue')

let wrapper
beforeEach(() => {
  URL.createObjectURL = vi.fn((blob) => `blob:${blob.name}`)
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => wrapper.unmount())

/** 4:3 틀에 놓인 사진이 받아진 뒤의 링크 */
async function load(width, height) {
  wrapper = mount(PostPhoto, { props: { fileId: 'a', alt: '골목 사진' } })
  await flushPromises()
  const img = wrapper.find('img')
  const sizes = { naturalWidth: width, naturalHeight: height, clientWidth: 400, clientHeight: 300 }
  for (const [name, value] of Object.entries(sizes)) Object.defineProperty(img.element, name, { value })
  await img.trigger('load')
  return wrapper.find('a')
}

it.each([
  ['세로로 긴', 900, 1950],
  ['옆으로 긴', 3000, 700],
])('%s 사진은 잘려 보이므로 전체를 볼 수 있다고 알린다', async (_, width, height) => {
  const link = await load(width, height)
  expect(link.find('.photo__whole').text()).toBe('사진 전체 보기')
  expect(link.text()).toContain('(새 탭)')
})

it('거의 다 보이는 사진에는 표시를 얹지 않는다', async () => {
  const link = await load(1500, 1000)
  expect(link.find('.photo__whole').exists()).toBe(false)
  expect(link.text()).toBe('(새 탭에서 크게 보기)')
})
