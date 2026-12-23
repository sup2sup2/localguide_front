// 화면(라우트)의 코드 파일을 받지 못했을 때의 처리.
// 연결이 끊겼거나, 새 배포로 옛 파일이 없어지면(404) import()가 실패하고 이동이 멈춘다.
// 스스로 새로고침하지 않는다. 사용자가 "다시 시도"를 누르면 먼저 그 자리에서 다시 받아 보고,
// 그래도 안 되면 서버에 닿는지 확인한 뒤에만 문서를 새로 연다(쓰던 글이 오프라인 화면으로 바뀌지 않게).
import { onScopeDispose, ref, shallowRef } from 'vue'
import { START_LOCATION } from 'vue-router'

const PROBE_TIMEOUT = 10000

export class ViewLoadError extends Error {
  /** @param {any} cause import()의 오류 */
  constructor(cause) {
    super(`화면 파일을 받지 못했습니다. ${cause?.message || ''}`, { cause })
    this.name = 'ViewLoadError'
    // vite는 한 번 실패한 CSS를 다음 import에서 건너뛴다. 그 자리에서 다시 받으면 스타일 없는 화면이 된다
    this.needsDocument = /preload css/i.test(cause?.message || '')
  }
}

/**
 * 라우트의 component. 받지 못하면 ViewLoadError로 알린다.
 * @param {() => Promise<any>} load () => import('…')
 */
export function lazyView(load) {
  let broken = null
  return async () => {
    if (broken) throw broken
    try {
      return await load()
    } catch (e) {
      const error = new ViewLoadError(e)
      if (error.needsDocument) broken = error
      throw error
    }
  }
}

async function reachable(href) {
  try {
    return (await fetch(href, { cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT) })).ok
  } catch {
    return false
  }
}

/**
 * 화면 파일 실패를 지켜본다. App.vue에서 한 번 쓰고 결과를 ViewLoadNotice에 넘긴다.
 * @param {import('vue-router').Router} router
 * @param {{probe?: (href: string) => Promise<boolean>, openDocument?: (href: string) => void, reloadDocument?: () => void}} [options] 테스트에서 바꾼다
 */
export function useViewLoad(
  router,
  {
    probe = reachable,
    openDocument = (href) => window.location.assign(href),
    reloadDocument = () => window.location.reload(),
  } = {},
) {
  /**
   * blank: 첫 화면이라 보일 내용이 없다. unreachable: 다시 시도했지만 서버에 닿지 못했다.
   * @type {import('vue').ShallowRef<{fullPath: string, blank: boolean, needsDocument: boolean, unreachable: boolean}|null>}
   */
  const failure = shallowRef(null)
  const retrying = ref(false)
  let latest = null

  const stops = [
    router.beforeEach((to) => {
      latest = to
    }),
    router.afterEach((to, from, failed) => {
      // 같은 화면에서 쿼리·hash만 바뀌면(본문 바로가기 등) 안내를 그대로 둔다
      if (!failed && (from === START_LOCATION || to.path !== from.path)) failure.value = null
    }),
    router.onError((error, to, from) => {
      console.error(error) // onError를 쓰면 vue-router가 직접 남기지 않는다
      if (!(error instanceof ViewLoadError)) return
      if (latest && latest !== to) return // 그사이 다른 화면으로 옮겼다
      failure.value = {
        fullPath: to.fullPath,
        blank: from === START_LOCATION,
        needsDocument: error.needsDocument,
        unreachable: false,
      }
    }),
  ]
  onScopeDispose(() => stops.forEach((stop) => stop()))

  async function run({ fullPath, blank, needsDocument }) {
    // 첫 화면이면 잃을 내용이 없고, 시작 처리(main.js)도 다시 해야 하므로 바로 문서를 새로 읽는다
    if (!blank && !needsDocument) {
      try {
        await router.push(fullPath)
        return // 옮겼거나, 나가기 확인에서 취소했다
      } catch (e) {
        if (!(e instanceof ViewLoadError)) return
      }
    }
    const ok = await probe(router.resolve(fullPath).href)
    if (failure.value?.fullPath !== fullPath) return // 그사이 닫았거나 다른 화면으로 옮겼다
    if (!ok) failure.value = { ...failure.value, unreachable: true }
    else if (blank) reloadDocument()
    else openDocument(router.resolve(fullPath).href)
  }

  async function retry() {
    if (retrying.value || !failure.value) return
    retrying.value = true
    try {
      await run(failure.value)
    } finally {
      retrying.value = false
    }
  }

  function dismiss() {
    failure.value = null
  }

  return { failure, retrying, retry, dismiss }
}
