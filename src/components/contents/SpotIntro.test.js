import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import SpotIntro from './SpotIntro.vue'

const GUIDE = {
  headline: '유리 바닥 아래로 바다가 보여요',
  highlights: [
    { title: '스카이워크', description: '바다 위를 걷듯 섬을 내려다봐요.' },
    { title: '모노레일', description: '정상까지 편하게 올라가요.' },
  ],
  recommendedFor: ['섬 풍경을 찍고 싶은 분'],
}
let pinia = null

async function mountIntro(props = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:all(.*)', component: { template: '<div />' } }],
  })
  await router.push('/places/21')
  return mount(SpotIntro, {
    props: { paragraphs: ['첫 문단', '둘째 문단'], ...props },
    global: { plugins: [pinia, router] },
  })
}

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.ready = true
  auth.user = { userId: '1', nickname: '산책손님' }
})

describe('SpotIntro', () => {
  it('정리한 소개가 있으면 즐길 거리를 보이고 원문은 보이지 않는다', async () => {
    const w = await mountIntro({ guide: GUIDE })
    expect(w.find('h2').text()).toBe('즐길 거리')
    expect(w.findAll('.intro__points li').map((li) => li.find('strong').text())).toEqual(['스카이워크', '모노레일'])
    expect(w.text()).not.toContain('첫 문단')
  })

  it('정리하는 동안 기다린다', async () => {
    const w = await mountIntro({ loading: true })
    expect(w.find('[role="status"]').text()).toBe('소개를 정리하는 중')
    expect(w.text()).not.toContain('첫 문단')
  })

  it('정리한 소개가 없으면 원문을 보이고, 회원에게는 로그인을 권하지 않는다', async () => {
    const w = await mountIntro()
    expect(w.find('h2').text()).toBe('소개')
    expect(w.findAll('.intro__text p').map((p) => p.text())).toEqual(['첫 문단', '둘째 문단'])
    expect(w.text()).not.toContain('로그인')
  })

  it('비회원에게는 원문과 로그인 안내를 보인다', async () => {
    useAuthStore().user = null
    const w = await mountIntro()
    expect(w.findAll('.intro__text p')).toHaveLength(2)
    expect(w.find('a').attributes('href')).toBe('/login?redirect=/places/21')
  })

  it('소개글이 없으면 이유를 나눠 안내한다', async () => {
    const w = await mountIntro({ paragraphs: [], unavailable: true })
    expect(w.text()).toContain('소개를 불러오지 못했어요')
    await w.setProps({ unavailable: false })
    expect(w.text()).toContain('아직 등록된 소개가 없어요')
  })
})
