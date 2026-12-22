import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/users', () => ({ getMe: vi.fn(), getMyCourses: vi.fn() }))
vi.mock('@/api/verification', () => ({ getMyVerification: vi.fn() }))
vi.mock('@/api/courses', () => ({ searchTmapPlaces: vi.fn() }))
vi.mock('@/api/files', async (importOriginal) => ({ ...(await importOriginal()), uploadFile: vi.fn(), downloadBlob: vi.fn() }))
vi.mock('@/api/localPosts', () => ({ getLocalPost: vi.fn(), createLocalPost: vi.fn(), updateLocalPost: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getMyCourses } = await import('@/api/users')
const { getMyVerification } = await import('@/api/verification')
const { searchTmapPlaces } = await import('@/api/courses')
const { downloadBlob, uploadFile } = await import('@/api/files')
const { createLocalPost, getLocalPost, updateLocalPost } = await import('@/api/localPosts')
const { default: LocalPostEditorView } = await import('./LocalPostEditorView.vue')

const Blank = { template: '<div />' }
const MapStub = { name: 'MapView', props: ['markers', 'label'], template: '<div role="region" :aria-label="label"></div>' }
let wrapper = null

const VERIFIED = {
  verified: true, regionCode: '11110', sidoName: '서울특별시', sigunguName: '종로구',
  verifiedAt: '2026-12-01T10:00:00', expiresAt: '2027-03-01T10:00:00', expired: false,
}
const FOUND = { sourceType: 'TMAP', externalPlaceId: '12', placeName: '백사실계곡', address: '서울 종로구 부암동', lat: 37.59, lng: 126.96 }
const POST = {
  postId: '7', postType: 'PLACE', editable: true, hidden: false, regionCode: '11110', regionName: '서울특별시 종로구',
  contentTypeId: 39, title: '국숫집', content: '맛있어요', place: { ...FOUND, placeName: '손국수' }, course: null,
  images: [{ fileId: '31' }, { fileId: '32' }],
}

beforeAll(() => {
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:test-${++n}`)
  URL.revokeObjectURL = vi.fn()
})

async function mountAt(path) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/posts/new', component: LocalPostEditorView },
      { path: '/posts/:postId/edit', component: LocalPostEditorView, props: true },
      ...['/me', '/me/verification', '/courses/new', '/posts/:postId'].map((p) => ({ path: p, component: Blank })),
    ],
  })
  await router.push(path)
  wrapper = mount({ template: '<RouterView />' }, {
    global: { plugins: [pinia, router], stubs: { MapView: MapStub } },
    attachTo: document.body,
  })
  await flushPromises()
  return { w: wrapper, router }
}

const button = (w, text) => w.findAll('button').find((b) => b.text() === text)
const field = (w, label) => w.find(`#${w.findAll('label').find((l) => l.text() === label).attributes('for')}`)

async function pickPlace(w) {
  await w.find('.search input').setValue('백사실')
  await w.find('.search form').trigger('submit')
  await flushPromises()
  await button(w, '고르기').trigger('click')
  await flushPromises()
}

async function addFiles(w, ...files) {
  const input = w.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: files, configurable: true })
  await input.trigger('change')
}

const photo = (name) => new File(['x'], name)

beforeEach(() => {
  for (const fn of [getMyCourses, getMyVerification, searchTmapPlaces, uploadFile, downloadBlob, createLocalPost, getLocalPost, updateLocalPost]) {
    vi.mocked(fn).mockReset()
  }
  vi.mocked(getMyVerification).mockResolvedValue(VERIFIED)
  vi.mocked(getLocalPost).mockResolvedValue(structuredClone(POST))
  vi.mocked(getMyCourses).mockResolvedValue([{ courseId: '5', title: '아침 산책' }])
  vi.mocked(searchTmapPlaces).mockResolvedValue({ content: [FOUND], page: 1, size: 20, totalElements: 1, totalPages: 1 })
  vi.mocked(downloadBlob).mockResolvedValue(new Blob(['x']))
  vi.mocked(createLocalPost).mockResolvedValue({ postId: '99' })
  vi.mocked(updateLocalPost).mockResolvedValue({})
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.restoreAllMocks()
})

describe('노트 쓰기', () => {
  it.each([
    [{ ...VERIFIED, verified: false, regionCode: null, expired: null }, '현지인 인증이 필요해요'],
    [{ ...VERIFIED, verified: false, expired: true }, '현지인 인증이 만료됐어요'],
  ])('인증이 없거나 만료됐으면 인증하러 가게 한다', async (verification, message) => {
    vi.mocked(getMyVerification).mockResolvedValue(verification)
    const { w } = await mountAt('/posts/new')
    expect(w.text()).toContain(message)
    expect(w.find('a[href="/me/verification"]').exists()).toBe(true)
    expect(w.find('textarea').exists()).toBe(false)
  })

  it('장소를 찾아 고르고, 사진을 올린 뒤 글을 등록한다', async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce({ fileId: '51' }).mockResolvedValueOnce({ fileId: '52' })
    const { w, router } = await mountAt('/posts/new')
    expect(w.text()).toContain('서울특별시 종로구 글이에요')
    expect(w.find('.search__target').exists()).toBe(false)
    await pickPlace(w)
    expect(w.find('.place__name').text()).toBe('백사실계곡')
    expect(w.find('.search').exists()).toBe(false)
    await field(w, '장소 유형').setValue('12')
    await field(w, '제목').setValue('물소리 나는 숲길')
    await field(w, '내용').setValue('아침에 가면 조용해요')
    await addFiles(w, photo('a.jpg'), photo('b.png'))
    expect(uploadFile).not.toHaveBeenCalled()
    await w.find('button[aria-label="2번째 사진 앞으로"]').trigger('click')

    await button(w, '노트 올리기').trigger('click')
    await flushPromises()
    expect(vi.mocked(uploadFile).mock.calls.map(([f, type]) => [f.name, type])).toEqual([
      ['b.png', 'LOCAL_POST'],
      ['a.jpg', 'LOCAL_POST'],
    ])
    expect(createLocalPost).toHaveBeenCalledWith({
      postType: 'PLACE', regionCode: '11110', title: '물소리 나는 숲길', content: '아침에 가면 조용해요',
      contentTypeId: 12, place: FOUND, fileIds: ['51', '52'],
    })
    expect(router.currentRoute.value.path).toBe('/posts/99')
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it('저장에 실패해 다시 눌러도 이미 올린 사진은 다시 올리지 않는다', async () => {
    vi.mocked(uploadFile).mockResolvedValue({ fileId: '51' })
    vi.mocked(createLocalPost).mockRejectedValueOnce(new ApiError(400, 'PLACE_REGION_MISMATCH', 'x'))
    const { w } = await mountAt('/posts/new')
    await pickPlace(w)
    await field(w, '장소 유형').setValue('12')
    await field(w, '제목').setValue('제목')
    await field(w, '내용').setValue('내용')
    await addFiles(w, photo('a.jpg'))
    await button(w, '노트 올리기').trigger('click')
    await flushPromises()
    expect(w.find('.save [role="alert"]').text()).toContain('동네 밖이에요')
    await button(w, '노트 올리기').trigger('click')
    await flushPromises()
    expect(uploadFile).toHaveBeenCalledTimes(1)
    expect(createLocalPost).toHaveBeenCalledTimes(2)
  })

  it('빠진 값이 있으면 보내지 않고 첫 번째 칸으로 포커스를 옮긴다', async () => {
    const { w } = await mountAt('/posts/new')
    await button(w, '노트 올리기').trigger('click')
    await flushPromises()
    const alerts = w.findAll('.field__error').map((e) => e.text())
    expect(alerts).toEqual(['추천할 장소를 골라 주세요.', '장소 유형을 골라 주세요.', '제목을 입력해 주세요.', '내용을 입력해 주세요.'])
    expect(document.activeElement).toBe(w.find('.search input').element)
    expect(createLocalPost).not.toHaveBeenCalled()
  })

  it('코스 추천은 내 코스를 골라 보내고 사진 칸이 없다', async () => {
    const { w } = await mountAt('/posts/new')
    expect(getMyCourses).not.toHaveBeenCalled()
    await button(w, '코스 추천').trigger('click')
    await flushPromises()
    expect(w.find('input[type="file"]').exists()).toBe(false)
    expect(w.text()).toContain('연결한 코스는 누구나 볼 수 있어요')
    await field(w, '추천할 내 코스').setValue('5')
    await field(w, '제목').setValue('제목')
    await field(w, '내용').setValue('내용')
    await button(w, '노트 올리기').trigger('click')
    await flushPromises()
    expect(createLocalPost).toHaveBeenCalledWith({ postType: 'COURSE', regionCode: '11110', title: '제목', content: '내용', courseId: '5' })
  })

  it('추천할 코스가 없으면 코스 만들기로 안내한다', async () => {
    vi.mocked(getMyCourses).mockResolvedValue([])
    const { w } = await mountAt('/posts/new')
    await button(w, '코스 추천').trigger('click')
    await flushPromises()
    expect(w.find('a[href="/courses/new"]').exists()).toBe(true)
  })

  it('올릴 수 없는 파일은 이유를 알리고, 10장까지만 받는다', async () => {
    const { w } = await mountAt('/posts/new')
    await addFiles(w, photo('memo.pdf'), ...Array.from({ length: 11 }, (_, i) => photo(`${i}.jpg`)))
    expect(w.findAll('.photos__item')).toHaveLength(10)
    expect(w.find('.photos').text()).toContain('memo.pdf: jpg, png, gif, webp 사진만')
    expect(w.find('.photos').text()).toContain('사진은 10장까지')
    expect(button(w, '사진 추가 (10/10)').attributes('disabled')).toBeDefined()
  })

  it('추천 종류를 바꿨다 돌아와 사진을 더해도 옮긴 사진의 버튼에 포커스가 있다', async () => {
    const { w } = await mountAt('/posts/new')
    await addFiles(w, photo('a.jpg'))
    await button(w, '코스 추천').trigger('click')
    await button(w, '장소 추천').trigger('click')
    await addFiles(w, photo('b.jpg'), photo('c.jpg'))
    await w.find('button[aria-label="2번째 사진 앞으로"]').trigger('click')
    await flushPromises()
    expect(w.findAll('.photos__img').map((i) => i.attributes('alt').split(': ')[1])).toEqual(['b.jpg', 'a.jpg', 'c.jpg'])
    expect(document.activeElement.getAttribute('aria-label')).toBe('1번째 사진 뒤로')
  })

  it('쓰던 글이 있으면 나가기 전에 묻는다', async () => {
    const { w, router } = await mountAt('/posts/new')
    await field(w, '제목').setValue('쓰던 글')
    vi.mocked(window.confirm).mockReturnValue(false)
    await router.push('/me')
    expect(router.currentRoute.value.path).toBe('/posts/new')
    vi.mocked(window.confirm).mockReturnValue(true)
    await router.push('/me')
    expect(router.currentRoute.value.path).toBe('/me')
  })
})

describe('노트 고치기', () => {
  it('저장된 값을 채우고, 뺀 사진 없이 새 사진을 더해 보낸다', async () => {
    vi.mocked(uploadFile).mockResolvedValue({ fileId: '60' })
    const { w, router } = await mountAt('/posts/7/edit')
    expect(getMyVerification).not.toHaveBeenCalled()
    expect(field(w, '제목').element.value).toBe('국숫집')
    expect(w.find('.place__name').text()).toBe('손국수')
    expect(button(w, '코스 추천')).toBeUndefined()
    await w.find('button[aria-label="1번째 사진 빼기"]').trigger('click')
    await addFiles(w, photo('new.jpg'))
    await button(w, '고친 내용 저장').trigger('click')
    await flushPromises()
    expect(updateLocalPost).toHaveBeenCalledWith('7', {
      title: '국숫집', content: '맛있어요', contentTypeId: 39, place: { ...FOUND, placeName: '손국수' }, fileIds: ['32', '60'],
    })
    expect(router.currentRoute.value.path).toBe('/posts/7')
  })

  it('장소를 그대로 두면 "다른 장소 찾기"로 포커스를 돌려준다', async () => {
    const { w } = await mountAt('/posts/7/edit')
    await button(w, '다른 장소 찾기').trigger('click')
    await flushPromises()
    await button(w, '그대로 두기').trigger('click')
    await flushPromises()
    expect(w.find('.search').exists()).toBe(false)
    expect(document.activeElement).toBe(button(w, '다른 장소 찾기').element)
  })

  it('남의 글이면 상세로 보낸다', async () => {
    vi.mocked(getLocalPost).mockResolvedValue({ ...structuredClone(POST), editable: false })
    const { router } = await mountAt('/posts/7/edit')
    expect(router.currentRoute.value.path).toBe('/posts/7')
  })

  it('없는 글이면 고칠 수 없다고 안내한다', async () => {
    vi.mocked(getLocalPost).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'))
    const { w } = await mountAt('/posts/7/edit')
    expect(w.text()).toContain('고칠 수 없는 글이에요')
  })
})
