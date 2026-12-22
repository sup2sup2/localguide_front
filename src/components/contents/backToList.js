import { useRoute, useRouter } from 'vue-router'

/** 상세로 들어가는 링크가 있는 목록 화면. 상세로 가는 링크를 다른 화면에 더하면 여기에도 넣는다. */
const LIST_PATHS = ['/', '/explore', '/me', '/admin/contents']
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

const isList = (path) => LIST_PATHS.includes(path.split(/[?#]/)[0])

/** 마지막으로 목록에서 들어온 상세의 주소와 그 목록의 주소(쿼리 포함) */
let origin = null

/**
 * 방문 기록에서 몇 칸 뒤에 목록이 있는지. 바로 앞이 목록인 것이 확실하지 않으면 0.
 * vue-router의 history.state.position은 #main 기록이 겹치면 실제 칸 수와 달라지므로 쓰지 않는다.
 * @param {string} detailPath
 */
function stepsToList(detailPath) {
  // Navigation API는 같은 사이트의 실제 기록을 알려 준다. 이 상세와 고치기 화면의 기록은 건너뛴다
  const current = window.navigation?.currentEntry?.index
  if (current >= 0) {
    const entries = window.navigation.entries()
    for (let i = current - 1; i >= 0; i -= 1) {
      if (!entries[i].url) return 0
      const path = new URL(entries[i].url).pathname.slice(BASE.length)
      if (isList(path)) return current - i
      if (path !== detailPath && !path.startsWith(`${detailPath}/`)) return 0
    }
    return 0
  }
  // 없는 브라우저에서는 바로 앞 기록만 안다
  return isList(window.history.state?.back || '') ? 1 : 0
}

/**
 * 상세의 "목록으로". 바로 앞에 머문 화면이 목록이면 그 기록으로 되돌아가고(검색 조건과 스크롤 위치가 남는다),
 * 아니면 들어올 때의 목록 주소로, 그것도 모르면 fallback으로 이동한다.
 * @param {import('vue-router').RouteLocationRaw} fallback
 */
export function useBackToList(fallback) {
  const route = useRoute()
  const router = useRouter()
  let leaving = false

  const back = window.history.state?.back
  if (back && isList(back)) origin = { path: route.path, list: back }

  return function backToList() {
    if (leaving) return // 두 번 누르면 목록보다 더 뒤로 간다
    leaving = true
    const done = () => {
      stopAfter()
      stopError()
      window.removeEventListener('pagehide', done)
      leaving = false
    }
    const stopAfter = router.afterEach(done)
    // 목록 화면 파일을 받지 못하면 afterEach 없이 끝난다. 다시 누를 수 있게 푼다
    const stopError = router.onError((error) => {
      done()
      console.error(error) // onError를 쓰면 vue-router가 직접 남기지 않는다
    })
    // 목록이 다른 문서의 기록이면 라우터를 거치지 않고 떠난다. 앞으로 가기로 이 화면이 되살아날 때를 위해 푼다
    window.addEventListener('pagehide', done)
    const steps = stepsToList(route.path)
    if (steps) router.go(-steps)
    else router.push(origin?.path === route.path ? origin.list : fallback)
  }
}
