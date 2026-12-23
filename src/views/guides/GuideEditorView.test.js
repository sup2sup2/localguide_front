import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/users', () => ({ getMe: vi.fn(), getMyCourses: vi.fn(), getMyRecruits: vi.fn() }))
vi.mock('@/api/verification', () => ({ getMyVerification: vi.fn() }))
vi.mock('@/api/files', async (importOriginal) => ({ ...(await importOriginal()), uploadFile: vi.fn(), downloadBlob: vi.fn() }))
vi.mock('@/api/guideRecruits', () => ({ getGuideRecruit: vi.fn(), createGuideRecruit: vi.fn(), updateGuideRecruit: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { seoulNow, toLocalIsoString } = await import('@/utils/format')
const { downloadBlob, uploadFile } = await import('@/api/files')
const { getMyCourses, getMyRecruits } = await import('@/api/users')
const { getMyVerification } = await import('@/api/verification')
const { createGuideRecruit, getGuideRecruit, updateGuideRecruit } = await import('@/api/guideRecruits')
const { useAuthStore } = await import('@/stores/auth')
const { default: GuideEditorView } = await import('./GuideEditorView.vue')

const Blank = { template: '<div />' }
let wrapper = null

const VERIFIED = {
  verified: true, regionCode: '11110', sidoName: '서울특별시', sigunguName: '종로구',
  verifiedAt: '2026-12-01T10:00:00', expiresAt: '2027-03-01T10:00:00', expired: false,
}
const RECRUIT = {
  recruitId: '3', editable: true, regionCode: '11110', regionName: '서울특별시 종로구', title: '성곽길 산책',
  description: '천천히 걸어요', meetingAt: '2099-12-25T10:00:30', meetingPlace: '창의문 앞', maxParticipants: 4,
  approvedCount: 0, feeAmount: 10000, status: 'OPEN', course: { courseId: '5' },
}

/** 한 달 뒤. 투어 일시는 지금부터 1년 안이어야 한다. */
const NEXT_MONTH = toLocalIsoString(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)).slice(0, 16)

async function mountAt(path) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { userId: '9', nickname: '나', provider: 'KAKAO' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/guides/new', component: GuideEditorView },
      { path: '/guides/:recruitId/edit', component: GuideEditorView, props: true },
      ...['/guides', '/guides/:recruitId', '/me/verification'].map((p) => ({ path: p, component: Blank })),
    ],
  })
  await router.push(path)
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { w: wrapper, router }
}

const field = (w, label) => w.find(`#${w.findAll('label').find((l) => l.text() === label).attributes('for')}`)
async function submit(w) {
  await w.find('form').trigger('submit')
  await flushPromises()
}

const png = (name) => new File(['x'], name, { type: 'image/png' })

/** 파일을 고른 것처럼 사진을 더한다 */
async function pickPhotos(w, ...files) {
  const input = w.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: files, configurable: true })
  await input.trigger('change')
}
async function fillNew(w) {
  await field(w, '제목').setValue('성곽길 산책')
  await field(w, '소개').setValue('천천히 걸어요')
  await field(w, '투어 일시').setValue(NEXT_MONTH)
  await field(w, '모이는 곳').setValue('창의문 앞')
}

beforeEach(() => {
  let previews = 0
  URL.createObjectURL = vi.fn(() => `blob:${++previews}`)
  URL.revokeObjectURL = vi.fn()
  let files = 0
  vi.mocked(uploadFile).mockReset().mockImplementation(async () => ({ fileId: `f${++files}` }))
  vi.mocked(downloadBlob).mockReset().mockResolvedValue(new Blob(['x']))
  vi.mocked(getMyCourses).mockReset().mockResolvedValue([{ courseId: '5', title: '부암동 아침 산책' }])
  vi.mocked(getMyRecruits).mockReset()
  vi.mocked(getMyVerification).mockReset().mockResolvedValue(VERIFIED)
  vi.mocked(getGuideRecruit).mockReset().mockResolvedValue(RECRUIT)
  vi.mocked(createGuideRecruit).mockReset().mockResolvedValue({ recruitId: '8' })
  vi.mocked(updateGuideRecruit).mockReset().mockResolvedValue(RECRUIT)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.restoreAllMocks()
})

describe('투어 열기', () => {
  it.each([
    ['인증한 적 없음', { verified: false, expired: null }, '현지인 인증이 필요해요'],
    ['만료', { verified: false, expired: true }, '현지인 인증이 만료됐어요'],
  ])('%s: 인증 화면으로 안내한다', async (_name, v, text) => {
    vi.mocked(getMyVerification).mockResolvedValue(v)
    const { w } = await mountAt('/guides/new')
    expect(w.find('h2').text()).toBe(text)
    expect(w.find('a[href="/me/verification"]').exists()).toBe(true)
    expect(w.find('form').exists()).toBe(false)
  })

  it('빈 칸이 있으면 보내지 않고 첫 오류로 포커스를 옮긴다', async () => {
    const { w } = await mountAt('/guides/new')
    await submit(w)
    expect(createGuideRecruit).not.toHaveBeenCalled()
    expect(w.findAll('.field__error').map((e) => e.text())).toEqual([
      '제목을 입력해 주세요.', '소개를 입력해 주세요.', '투어 일시를 입력해 주세요.', '모이는 곳을 입력해 주세요.',
    ])
    expect(document.activeElement).toBe(field(w, '제목').element)
  })

  it('인증한 동네로 등록하고 상세로 간다', async () => {
    const { w, router } = await mountAt('/guides/new')
    expect(w.text()).toContain('서울특별시 종로구 투어예요.')
    await field(w, '제목').setValue('성곽길 산책')
    await field(w, '소개').setValue('천천히 걸어요')
    await field(w, '투어 일시').setValue(NEXT_MONTH)
    await field(w, '모이는 곳').setValue('창의문 앞')
    await field(w, '정원(명)').setValue('6')
    await field(w, '한 사람 참가비(원)').setValue('5000')
    await field(w, '연결할 내 코스').setValue('5')
    await submit(w)
    expect(createGuideRecruit).toHaveBeenCalledWith({
      regionCode: '11110', courseId: '5', title: '성곽길 산책', description: '천천히 걸어요',
      meetingAt: `${NEXT_MONTH}:00`, meetingPlace: '창의문 앞', maxParticipants: 6, feeAmount: 5000, fileIds: [],
    })
    expect(router.currentRoute.value.path).toBe('/guides/8')
  })

  it('고른 사진은 저장할 때 올리고, 보이는 순서대로 보낸다', async () => {
    const { w } = await mountAt('/guides/new')
    await fillNew(w)
    await pickPhotos(w, png('a.png'), png('b.png'))
    expect(uploadFile).not.toHaveBeenCalled()
    await w.find('[aria-label="2번째 사진 앞으로"]').trigger('click')
    await submit(w)
    expect(vi.mocked(uploadFile).mock.calls.map(([f, kind]) => [f.name, kind])).toEqual([
      ['b.png', 'GUIDE_RECRUIT'], ['a.png', 'GUIDE_RECRUIT'],
    ])
    expect(vi.mocked(createGuideRecruit).mock.calls[0][0].fileIds).toEqual(['f1', 'f2'])
  })

  it('투어를 저장하지 못해 다시 누르면 이미 올린 사진은 다시 올리지 않는다', async () => {
    vi.mocked(createGuideRecruit).mockRejectedValueOnce(new ApiError(400, 'INVALID_REQUEST', 'x'))
    const { w } = await mountAt('/guides/new')
    await fillNew(w)
    await pickPhotos(w, png('a.png'))
    await submit(w)
    await submit(w)
    expect(uploadFile).toHaveBeenCalledTimes(1)
    expect(vi.mocked(createGuideRecruit).mock.calls[1][0].fileIds).toEqual(['f1'])
  })

  it('사진을 올리지 못하면 투어를 저장하지 않고 알린다', async () => {
    vi.mocked(uploadFile).mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'))
    const { w } = await mountAt('/guides/new')
    await fillNew(w)
    await pickPhotos(w, png('a.png'))
    await submit(w)
    expect(createGuideRecruit).not.toHaveBeenCalled()
    expect(w.find('.save [role="alert"]').exists()).toBe(true)
  })

  it('사진만 골랐어도 나가기 전에 묻는다', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { w, router } = await mountAt('/guides/new')
    await pickPhotos(w, png('a.png'))
    await router.push('/guides')
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('투어 일시는 1년 안이라고 미리 알리고, 넘으면 보내지 않는다', async () => {
    const { w } = await mountAt('/guides/new')
    const meetingAt = field(w, '투어 일시')
    expect(w.find(`#${meetingAt.attributes('aria-describedby')}`).text()).toContain('1년 안')
    await field(w, '제목').setValue('성곽길 산책')
    await field(w, '소개').setValue('천천히 걸어요')
    await meetingAt.setValue('2099-12-25T10:00')
    await field(w, '모이는 곳').setValue('창의문 앞')
    await submit(w)
    expect(createGuideRecruit).not.toHaveBeenCalled()
    expect(w.findAll('.field__error').map((e) => e.text())).toEqual(['지금부터 1년 안의 시각을 골라 주세요.'])
    expect(document.activeElement).toBe(meetingAt.element)
  })

  it('한글을 조합하는 중에도 보이는 글자 수를 센다', async () => {
    const { w } = await mountAt('/guides/new')
    for (const [label, count] of [['제목', '2/150자'], ['소개', '2/10,000자']]) {
      const input = field(w, label)
      await input.trigger('compositionstart')
      input.element.value = '산책'
      await input.trigger('input')
      expect(w.find(`#${input.attributes('aria-describedby')}`).text()).toBe(count)
    }
  })

  it('투어 일시의 max는 1년 뒤라서 연도를 4자리까지만 넣는다', async () => {
    const { w } = await mountAt('/guides/new')
    const max = field(w, '투어 일시').attributes('max')
    expect(max).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    const nextYear = seoulNow()
    nextYear.setFullYear(nextYear.getFullYear() + 1)
    expect(Math.abs(new Date(max) - nextYear)).toBeLessThan(2 * 60 * 1000)
  })

  it('정원·참가비 칸은 휠을 처리하는 동안만 읽기 전용이고 포커스를 지킨다', async () => {
    const { w } = await mountAt('/guides/new')
    for (const label of ['정원(명)', '한 사람 참가비(원)']) {
      const input = field(w, label).element
      input.focus()
      const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })
      input.dispatchEvent(wheel)
      expect(input.readOnly).toBe(true)
      expect(wheel.defaultPrevented).toBe(false) // 페이지는 스크롤된다
      await new Promise((r) => setTimeout(r, 5))
      expect(input.readOnly).toBe(false)
      expect(document.activeElement).toBe(input)
    }
  })

  it('저장하지 못하면 입력을 남기고 알린다', async () => {
    vi.mocked(createGuideRecruit).mockRejectedValue(new ApiError(403, 'LOCAL_VERIFICATION_REQUIRED', 'x'))
    const { w } = await mountAt('/guides/new')
    await field(w, '제목').setValue('성곽길 산책')
    await field(w, '소개').setValue('천천히 걸어요')
    await field(w, '투어 일시').setValue(NEXT_MONTH)
    await field(w, '모이는 곳').setValue('창의문 앞')
    await submit(w)
    expect(w.find('.save [role="alert"]').text()).toContain('현지인 인증이 필요해요')
    expect(field(w, '제목').element.value).toBe('성곽길 산책')
  })

  it('저장하지 않은 변경이 있으면 나가기 전에 묻는다', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { w, router } = await mountAt('/guides/new')
    await field(w, '제목').setValue('쓰는 중')
    await router.push('/guides')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/guides/new')
  })
})

describe('투어 고치기', () => {
  it('저장된 값을 채우고, 바꾸지 않은 일시는 초까지 그대로 보낸다', async () => {
    const { w, router } = await mountAt('/guides/3/edit')
    expect(field(w, '투어 일시').element.value).toBe('2099-12-25T10:00')
    expect(field(w, '연결할 내 코스').element.value).toBe('5')
    await field(w, '제목').setValue('새 제목')
    await field(w, '연결할 내 코스').setValue('')
    await submit(w)
    const [id, body] = vi.mocked(updateGuideRecruit).mock.calls[0]
    expect(id).toBe('3')
    expect(body).toMatchObject({ title: '새 제목', meetingAt: '2099-12-25T10:00:30', courseId: null })
    expect(body).not.toHaveProperty('regionCode')
    expect(router.currentRoute.value.path).toBe('/guides/3')
  })

  it('저장된 사진을 보이고, 뺀 사진 없이 새 사진을 더해 보낸다', async () => {
    vi.mocked(getGuideRecruit).mockResolvedValue({ ...RECRUIT, approvedCount: 1, images: [{ fileId: '7' }, { fileId: '9' }] })
    const { w } = await mountAt('/guides/3/edit')
    await w.find('[aria-label="1번째 사진 빼기"]').trigger('click')
    await pickPhotos(w, png('new.png'))
    await submit(w)
    expect(uploadFile).toHaveBeenCalledTimes(1)
    expect(vi.mocked(updateGuideRecruit).mock.calls[0][1].fileIds).toEqual(['9', 'f1'])
  })

  it('승인한 참여자가 있으면 일시·장소·참가비를 잠근다', async () => {
    vi.mocked(getGuideRecruit).mockResolvedValue({ ...RECRUIT, approvedCount: 2 })
    const { w } = await mountAt('/guides/3/edit')
    expect(w.text()).toContain('승인한 참여자가 2명 있어')
    for (const label of ['투어 일시', '모이는 곳', '한 사람 참가비(원)']) {
      expect(field(w, label).attributes('disabled')).toBeDefined()
    }
    await field(w, '정원(명)').setValue('1')
    await submit(w)
    expect(updateGuideRecruit).not.toHaveBeenCalled()
    expect(w.find('.field__error').text()).toContain('이미 2명을 승인')
  })

  it('고치는 사이 승인됐으면 바꿀 수 없는 칸만 되돌리고 잠근다', async () => {
    const { w } = await mountAt('/guides/3/edit')
    vi.mocked(updateGuideRecruit).mockRejectedValue(new ApiError(409, 'RECRUIT_EDIT_RESTRICTED', 'x'))
    vi.mocked(getGuideRecruit).mockResolvedValue({ ...RECRUIT, approvedCount: 1 })
    await field(w, '제목').setValue('새 제목')
    await field(w, '모이는 곳').setValue('다른 곳')
    await submit(w)
    expect(field(w, '모이는 곳').element.value).toBe('창의문 앞')
    expect(field(w, '모이는 곳').attributes('disabled')).toBeDefined()
    expect(field(w, '제목').element.value).toBe('새 제목')
  })

  it.each([
    ['취소한', { status: 'CANCELED' }],
    ['이미 시작한', { status: 'CLOSED', meetingAt: '2020-12-25T10:00:00' }],
  ])('%s 투어는 고칠 수 없다', async (_name, over) => {
    vi.mocked(getGuideRecruit).mockResolvedValue({ ...RECRUIT, ...over })
    const { w } = await mountAt('/guides/3/edit')
    expect(w.text()).toContain('고칠 수 없는 투어예요')
    expect(w.text()).toContain('이미 시작했거나')
    expect(w.find('form').exists()).toBe(false)
  })

  it('고치는 사이 투어가 시작됐으면 저장하지 못했다고 알린다', async () => {
    vi.mocked(updateGuideRecruit).mockRejectedValue(new ApiError(409, 'RECRUIT_NOT_OPEN', 'x'))
    const { w } = await mountAt('/guides/3/edit')
    await submit(w)
    expect(w.find('.save [role="alert"]').text()).toContain('이미 시작한 투어')
  })

  it('저장했는데 옮기지 못했으면 다시 눌러도 또 저장하지 않고 옮기기만 한다', async () => {
    const { w, router } = await mountAt('/guides/3/edit')
    let blocked = true
    router.beforeEach(() => !blocked)
    await submit(w)
    expect(router.currentRoute.value.path).toBe('/guides/3/edit')
    blocked = false
    await submit(w)
    expect(updateGuideRecruit).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/guides/3')
  })

  it('남의 글이면 상세로 보낸다', async () => {
    vi.mocked(getGuideRecruit).mockResolvedValue({ ...RECRUIT, editable: false })
    const { router } = await mountAt('/guides/3/edit')
    expect(router.currentRoute.value.path).toBe('/guides/3')
  })
})

describe('저장하는 중에 나가기', () => {
  const EDIT = '/guides/3/edit'
  const EXISTING = ['7', '9']
  function slowUploads() {
    const jobs = []
    vi.mocked(uploadFile).mockImplementation(
      (file, kind, { signal } = {}) =>
        new Promise((resolve, reject) => {
          jobs.push({ name: file.name, finish: (id) => resolve({ fileId: id }) })
          signal?.addEventListener('abort', () => reject(new ApiError(0, 'CANCELED', 'x')))
        }),
    )
    return jobs
  }

  async function start(path) {
    const jobs = slowUploads()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(getGuideRecruit).mockResolvedValue({ ...RECRUIT, images: [{ fileId: '7' }, { fileId: '9' }] })
    const { w, router } = await mountAt(path)
    if (path === '/guides/new') await fillNew(w)
    await pickPhotos(w, png('a.png'), png('b.png'))
    await submit(w)
    await flushPromises()
    expect(jobs.map((j) => j.name)).toEqual(['a.png'])
    return { w, router, jobs, confirm }
  }

  it.each(['/guides/new', EDIT])('%s: 사진을 올리는 중에 나가면 남은 사진을 올리지 않고 저장도 하지 않는다', async (path) => {
    const { w, router, jobs, confirm } = await start(path)
    await router.push('/guides')
    await flushPromises()
    expect(confirm.mock.calls[0][0]).toContain('저장을 멈추')
    jobs[0].finish('f1')
    await flushPromises()
    expect(uploadFile).toHaveBeenCalledTimes(1)
    expect(createGuideRecruit).not.toHaveBeenCalled()
    expect(updateGuideRecruit).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/guides')
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })

  it('나갈 화면을 받는 동안에도 저장하지 않는다', async () => {
    const { router, jobs } = await start(EDIT)
    let open
    router.beforeEach(() => new Promise((r) => (open = r)))
    const leaving = router.push('/guides')
    await flushPromises()
    jobs[0].finish('f1')
    await flushPromises()
    jobs[1]?.finish('f2')
    await flushPromises()
    expect(updateGuideRecruit).not.toHaveBeenCalled()
    open()
    await leaving
    expect(router.currentRoute.value.path).toBe('/guides')
  })

  it('나가기를 취소하면 온전한 사진 목록으로 저장을 마친다', async () => {
    const { router, jobs, confirm } = await start(EDIT)
    confirm.mockReturnValue(false)
    await router.push('/guides')
    jobs[0].finish('f1')
    await flushPromises()
    jobs[1].finish('f2')
    await flushPromises()
    expect(vi.mocked(updateGuideRecruit).mock.calls[0][1].fileIds).toEqual([...EXISTING, 'f1', 'f2'])
    expect(router.currentRoute.value.path).toBe('/guides/3')
  })

  it.each([
    [EDIT, '/guides/4/edit'],
    ['/guides/new', EDIT],
    [EDIT, '/guides/new'],
  ])('%s에서 저장하다가 같은 화면을 다시 쓰는 %s로 가도 저장하지 않고, 새 화면은 바로 쓸 수 있다', async (from, to) => {
    const { w, router, jobs } = await start(from)
    await router.push(to)
    await flushPromises()
    jobs.forEach((j) => j.finish('f1'))
    await flushPromises()
    expect(createGuideRecruit).not.toHaveBeenCalled()
    expect(updateGuideRecruit).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe(to)
    expect(w.find('[aria-busy="true"]').exists()).toBe(false)
    expect(w.find('.save__progress').text()).toBe('')
  })

  it.each(['resolve', 'reject'])('저장 요청을 보낸 뒤에 나가면 온전한 값이 전송돼 있고, 결과(%s)가 와도 끌고 가지 않는다', async (kind) => {
    const { w, router, jobs, confirm } = await start(EDIT)
    let settle
    vi.mocked(updateGuideRecruit).mockReturnValue(
      new Promise((resolve, reject) => (settle = kind === 'resolve' ? resolve : () => reject(new ApiError(500, 'INTERNAL_ERROR', 'x')))),
    )
    jobs[0].finish('f1')
    await flushPromises()
    jobs[1].finish('f2')
    await flushPromises()
    await router.push('/guides')
    expect(confirm.mock.calls[0][0]).toContain('이미 보냈')
    settle({})
    await flushPromises()
    expect(vi.mocked(updateGuideRecruit).mock.calls).toHaveLength(1)
    expect(vi.mocked(updateGuideRecruit).mock.calls[0][0]).toBe('3')
    expect(vi.mocked(updateGuideRecruit).mock.calls[0][1].fileIds).toEqual([...EXISTING, 'f1', 'f2'])
    expect(router.currentRoute.value.path).toBe('/guides')
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })

  it('저장됐는데 상세 화면으로 옮기지 못했으면, 다시 눌러도 또 등록하지 않고 옮기기만 한다', async () => {
    const { w, router, jobs } = await start('/guides/new')
    let blocked = true
    router.beforeEach(() => !blocked)
    jobs[0].finish('f1')
    await flushPromises()
    jobs[1].finish('f2')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/guides/new')
    blocked = false
    await submit(w)
    await flushPromises()
    expect(createGuideRecruit).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/guides/8')
  })
})

describe('불러오는 중에 나가기', () => {
  async function opening() {
    let respond
    vi.mocked(getGuideRecruit).mockReturnValue(new Promise((r) => (respond = r)))
    const mounted = await mountAt('/guides/3/edit')
    return { ...mounted, respond }
  }

  it('남의 것이어도 늦은 응답이 상세로 데려가지 않는다', async () => {
    const { router, respond } = await opening()
    await router.push('/guides')
    respond({ ...RECRUIT, editable: false })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/guides')
  })

  it('다음 화면을 받는 동안에도 옮기지 않고, 받지 못해 남으면 고칠 수 없다고 안내한다', async () => {
    const { w, router, respond } = await opening()
    let finish
    router.beforeResolve((to) => (to.path === '/guides' ? new Promise((r) => (finish = r)) : true))
    const leaving = router.push('/guides')
    await flushPromises()
    respond({ ...RECRUIT, editable: false })
    await flushPromises()
    finish(false)
    await leaving
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/guides/3/edit')
    expect(w.text()).toContain('고칠 수 없는 투어예요')
  })
})

it('응답이 끊긴 등록: 사진까지 같은 투어가 내 투어에 있으면 묻지 않고 그 투어로 간다', async () => {
  const { w, router } = await mountAt('/guides/new')
  await fillNew(w)
  await pickPhotos(w, png('a.png'))
  let saved
  vi.mocked(createGuideRecruit).mockImplementationOnce(async (body) => {
    saved = { ...body, recruitId: '50', images: body.fileIds.map((fileId) => ({ fileId })), course: null }
    throw new ApiError(0, 'TIMEOUT', 'x')
  })
  await submit(w)
  expect(w.find('.save [role="alert"]').text()).toContain('저장됐는지 알 수 없어요')
  vi.mocked(getMyRecruits).mockResolvedValue([saved, { ...saved, recruitId: '49', images: [] }])
  vi.mocked(getGuideRecruit).mockResolvedValue(saved)
  await submit(w)
  expect(getGuideRecruit).toHaveBeenCalledTimes(1)
  expect(getGuideRecruit).toHaveBeenCalledWith('50')
  expect(createGuideRecruit).toHaveBeenCalledTimes(1)
  expect(updateGuideRecruit).not.toHaveBeenCalled()
  expect(router.currentRoute.value.path).toBe('/guides/50')
})
