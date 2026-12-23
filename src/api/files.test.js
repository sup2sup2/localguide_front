import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('./http', () => ({ http: { post: vi.fn(), get: vi.fn() } }))
const { http } = await import('./http')
const { downloadBlob, uploadFile } = await import('./files')

beforeEach(() => vi.clearAllMocks())

it('파일을 올리고 받는 시간 제한은 느린 통신에서도 10MB를 마칠 수 있게 180초다', () => {
  const { signal } = new AbortController()
  uploadFile(new File(['x'], 'a.jpg'), 'LOCAL_POST', { signal })
  downloadBlob('3', { signal })
  expect(http.post.mock.calls[0][2]).toMatchObject({ timeout: 180000, signal })
  expect(http.get.mock.calls[0][1]).toMatchObject({ timeout: 180000, signal })
})
