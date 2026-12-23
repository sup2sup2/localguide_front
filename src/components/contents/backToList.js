import { useRoute, useRouter } from 'vue-router'

/** 상세로 들어가는 링크가 있는 목록 화면. 상세로 가는 링크를 다른 화면에 더하면 여기에도 넣는다. */
// 투어 목록은 넣지 않는다. 투어 상세의 버튼은 "투어 목록으로"라 다른 목록에서 왔어도 그곳으로만 가야 한다(lists).
const LIST_PATHS = ['/', '/explore', '/courses', '/me', '/admin/contents']
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

/** 누른 뒤 이만큼 지나도 주소가 그대로면 떠나지 못한 것으로 보고 다시 누를 수 있게 한다 */
const GIVE_UP_MS = 3000

const pathOf = (fullPath) => fullPath.split(/[?#]/)[0]

/** 마지막으로 목록에서 들어온 상세의 주소와 그 목록의 주소(쿼리 포함) */
let origin = null

/**
 * 이동을 하나 시작하고, 끝나거나 실패할 때까지 또 시작하지 못하게 한다. 두 번 누르면 더 뒤로 간다.
 * router.back()과 go()는 끝나는 때를 알려 주지 않으므로 라우터의 알림을 지켜본다.
 */
function useSingleMove() {
  const router = useRouter()
  let moving = false

  /** @param {() => void} start */
  function move(start) {
    if (moving) return
    moving = true
    const here = window.location.pathname
    const done = () => {
      clearTimeout(timer)
      stopAfter()
      stopError()
      window.removeEventListener('pagehide', done)
      moving = false
    }
    const stopAfter = router.afterEach(done)
    // 다음 화면 파일을 받지 못하면 afterEach 없이 끝난다. 다시 누를 수 있게 푼다
    const stopError = router.onError((error) => {
      done()
      console.error(error) // onError를 쓰면 vue-router가 직접 남기지 않는다
    })
    // 브라우저에서 불러오기를 중지하면 아무것도 알려 주지 않는다. 주소가 이미 바뀌었으면 화면 파일을
    // 기다리는 중이므로 풀지 않는다(한 번 더 뒤로 가게 된다)
    const timer = setTimeout(() => {
      if (window.location.pathname === here) done()
    }, GIVE_UP_MS)
    // 다음 화면이 다른 문서의 기록이면 라우터를 거치지 않고 떠난다. 앞으로 가기로 이 화면이 되살아날 때를 위해 푼다
    window.addEventListener('pagehide', done)
    start()
  }

  return { router, move, isMoving: () => moving }
}

/**
 * 방문 기록에서 몇 칸 뒤에 목록이 있는지. 바로 앞이 목록인 것이 확실하지 않으면 0.
 * vue-router의 history.state.position은 #main 기록이 겹치면 실제 칸 수와 달라지므로 쓰지 않는다.
 * @param {string} detailPath
 * @param {(fullPath: string) => boolean} isList
 */
function stepsToList(detailPath, isList) {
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
 * @param {string[]} [lists] 되돌아갈 목록의 경로. 버튼 이름이 한 목록을 가리키면 그 목록만 준다
 */
export function useBackToList(fallback, lists = LIST_PATHS) {
  const isList = (fullPath) => lists.includes(pathOf(fullPath))
  const route = useRoute()
  const { router, move } = useSingleMove()

  const back = window.history.state?.back
  if (back && isList(back)) origin = { path: route.path, list: back }

  return function backToList() {
    move(() => {
      const steps = stepsToList(route.path, isList)
      if (steps) router.go(-steps)
      else router.push(origin?.path === route.path ? origin.list : fallback)
    })
  }
}

/**
 * 고치기 화면에서 몇 칸 뒤에 그 글의 상세가 있는지. 바로 앞에 머문 화면이 그 상세인 것이 확실하지 않으면 0.
 * @param {string} detailPath
 */
function stepsToDetail(detailPath) {
  if (pathOf(window.history.state?.back || '') !== detailPath) return 0
  const current = window.navigation?.currentEntry?.index
  if (current >= 0) {
    const entries = window.navigation.entries()
    const here = pathOf(window.location.pathname.slice(BASE.length))
    for (let i = current - 1; i >= 0; i -= 1) {
      if (!entries[i].url) return 0
      const path = new URL(entries[i].url).pathname.slice(BASE.length)
      if (path === detailPath) return current - i
      if (path !== here) return 0
    }
    return 0
  }
  // #이 붙었으면 바로 앞 기록이 이 고치기 화면일 수 있다
  return window.location.hash ? 0 : 1
}

/**
 * 고치기를 끝내고(저장, 취소, 고칠 수 없는 글) 상세로 간다. 상세에서 들어왔으면 그 기록으로 되돌아가
 * 같은 상세가 기록에 두 번 남지 않게 하고, 아니면 고치기 화면을 상세로 바꿔 넣는다.
 */
export function useBackToDetail() {
  const { router, move, isMoving } = useSingleMove()

  /** @param {string} path 상세의 경로 */
  function toDetail(path) {
    move(() => {
      const steps = stepsToDetail(router.resolve(path).path)
      if (steps) router.go(-steps)
      else router.replace(path)
    })
  }

  /** 상세로 가는 링크("취소")에 @click.capture로 잇는다. 새 탭으로 여는 누르기는 그대로 둔다 */
  function toDetailLink(event, path) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    toDetail(path)
  }

  return { toDetail, toDetailLink, isMoving }
}
