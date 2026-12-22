import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/tourSpots', () => ({ getTourSpotGuide: vi.fn() }))

const { ApiError } = await import('@/api/http')
const { getTourSpotGuide } = await import('@/api/tourSpots')
const { useSpotGuide } = await import('./useSpotGuide')

const GUIDE = { headline: '한 줄', highlights: [], recommendedFor: [] }

async function mountGuide(props = {}) {
  const w = mount(
    {
      props: ['spotId', 'wanted'],
      setup: (p) =>
        useSpotGuide(
          () => p.spotId,
          () => p.wanted,
        ),
      template: '<p @click="retry">{{ loading ? "loading" : error ? error.code : guide?.headline ?? "none" }}</p>',
    },
    { props: { spotId: '21', wanted: true, ...props } },
  )
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.mocked(getTourSpotGuide).mockReset().mockResolvedValue(GUIDE)
})

describe('useSpotGuide', () => {
  it('원할 때만 부른다', async () => {
    const w = await mountGuide({ wanted: false })
    expect(w.text()).toBe('none')
    expect(getTourSpotGuide).not.toHaveBeenCalled()
    await w.setProps({ wanted: true })
    await flushPromises()
    expect(getTourSpotGuide).toHaveBeenCalledWith('21')
    expect(w.text()).toBe('한 줄')
  })

  it('실패하면 오류를 알리고, 다시 부르는 동안에는 숨긴다', async () => {
    vi.mocked(getTourSpotGuide).mockRejectedValueOnce(new ApiError(503, 'PLACE_GUIDE_UNAVAILABLE', 'x'))
    const w = await mountGuide()
    expect(w.text()).toBe('PLACE_GUIDE_UNAVAILABLE')
    let answer
    vi.mocked(getTourSpotGuide).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await w.trigger('click')
    expect(w.text()).toBe('loading')
    answer(GUIDE)
    await flushPromises()
    expect(w.text()).toBe('한 줄')
  })

  it('장소가 바뀌면 앞 장소의 늦은 답을 쓰지 않는다', async () => {
    const answers = {}
    vi.mocked(getTourSpotGuide).mockImplementation((id) => new Promise((resolve) => (answers[id] = resolve)))
    const w = await mountGuide()
    await w.setProps({ spotId: '22' })
    answers[21]({ ...GUIDE, headline: '앞 장소' })
    await flushPromises()
    expect(w.text()).toBe('loading')
    answers[22]({ ...GUIDE, headline: '새 장소' })
    await flushPromises()
    expect(w.text()).toBe('새 장소')
  })
})
