import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/users', () => ({ getMyCourses: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getMyCourses } = await import('@/api/users')
const { default: CourseListView } = await import('./CourseListView.vue')

const Blank = { template: '<div />' }
let wrapper = null

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/courses', component: CourseListView },
      { path: '/courses/new', component: Blank },
      { path: '/courses/:courseId', component: Blank },
    ],
  })
  await router.push('/courses')
  await router.isReady()
  wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.mocked(getMyCourses).mockReset()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('CourseListView', () => {
  it('코스가 없으면 빈 상태와 만들기 버튼을 보여 준다', async () => {
    vi.mocked(getMyCourses).mockResolvedValue([])
    const w = await mountView()
    expect(w.text()).toContain('아직 만든 산책 코스가 없어요.')
    const links = w.findAll('a').filter((a) => a.text() === '새 코스 만들기')
    // 머리글 버튼과 빈 상태 버튼
    expect(links.length).toBe(2)
    expect(links.every((a) => a.attributes('href') === '/courses/new')).toBe(true)
  })

  it('카드에 제목, 출발→도착, 경유지 수, 시간, 만든 날을 보여 준다', async () => {
    vi.mocked(getMyCourses).mockResolvedValue([
      {
        courseId: '12',
        title: '부암동 아침 산책',
        departureName: '부암동 주민센터',
        arrivalName: '능금나무길 빵집',
        stopCount: 2,
        travelMode: 'WALK',
        totalDurationSec: 2100,
        createdAt: '2026-12-20T09:00:00',
      },
    ])
    const w = await mountView()
    const card = w.find('a.card')
    expect(card.attributes('href')).toBe('/courses/12')
    expect(card.text()).toContain('부암동 아침 산책')
    expect(card.text()).toContain('부암동 주민센터')
    expect(card.text()).toContain('능금나무길 빵집')
    // 화살표 양쪽에 빈칸이 있다
    expect(card.find('.card__route').text()).toBe('부암동 주민센터에서 → 능금나무길 빵집까지')
    expect(card.find('.card__meta').text()).toBe('경유지 2곳, 도보 약 35분, 2026.12.20에 만듦')
  })

  it('불러오지 못하면 오류와 다시 시도를 보여 준다', async () => {
    vi.mocked(getMyCourses).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'x')).mockResolvedValueOnce([])
    const w = await mountView()
    expect(w.find('[role="alert"]').exists()).toBe(true)
    await w.findAll('button').find((b) => b.text() === '다시 시도').trigger('click')
    await flushPromises()
    expect(getMyCourses).toHaveBeenCalledTimes(2)
    expect(w.text()).toContain('아직 만든 산책 코스가 없어요.')
  })
})
