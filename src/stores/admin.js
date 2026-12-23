import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { getAdminUsers, runTourSync } from '@/api/admin'
import { useAuthStore } from '@/stores/auth'

/** 판별하며 받은 회원 목록을 요약이 다시 읽지 않고 쓰는 시간 */
const CHECK_REUSE_MS = 5000

/** 서버가 관리자 권한이 없다고 답했는지. INVALID_ORIGIN(403)은 토큰 재발급 문제라 권한과 상관없다. */
function isForbidden(error) {
  return error?.status === 403 && error.code !== 'INVALID_ORIGIN'
}

/**
 * 관리자 여부, 진행 중인 변경 작업, 수동 동기화 상태. 메모리에만 두고, 로그인한 회원이 바뀌면 바로 버린다.
 * /users/me와 토큰에 권한이 없어, 관리자 API가 403을 주는지로 판별한다.
 * 화면을 가리는 용도일 뿐이고 실제 권한은 요청마다 서버가 검사한다.
 */
export const useAdminStore = defineStore('admin', () => {
  const auth = useAuthStore()

  /** idle: 아직 모름, error: 확인 실패(다시 시도 가능), denied: 관리자 아님 */
  /** @type {import('vue').Ref<'idle'|'checking'|'admin'|'denied'|'error'>} */
  const status = ref('idle')
  /** 마지막 확인 실패. 다시 확인하는 동안에도 남겨 "다시 시도" 버튼이 진행 중을 보이게 한다 */
  const error = ref(null)
  const isAdmin = computed(() => status.value === 'admin')

  const syncRunning = ref(false)
  /** 마지막 수동 동기화의 결과나 오류. @type {import('vue').Ref<{result?: object, error?: any}|null>} */
  const syncOutcome = ref(null)

  /** 응답을 기다리는 변경 작업. @type {import('vue').ShallowRef<{subject: string}|null>} */
  const task = shallowRef(null)
  /** 마지막 작업의 결과 안내. origin은 작업을 시작한 화면 */
  /** @type {import('vue').ShallowRef<{tone: string, text: string, subject: string, origin: any}|null>} */
  const taskNotice = shallowRef(null)
  /** 끝난 작업 수. 떠 있는 화면이 목록과 요약을 다시 불러오는 신호다 */
  const taskDone = ref(0)

  // 회원이 바뀔 때마다 늘린다. 그전에 보낸 요청의 늦은 응답을 버리는 기준이다.
  let epoch = 0
  let inFlight = null
  /** 판별하며 받은 회원 목록과 받은 때. 요약의 전체 회원 수와 같은 요청이다 @type {{page: object, at: number}|null} */
  let checked = null

  watch(
    () => auth.user?.userId ?? null,
    () => {
      epoch += 1
      inFlight = null
      checked = null
      status.value = 'idle'
      error.value = null
      syncRunning.value = false
      syncOutcome.value = null
      task.value = null
      taskNotice.value = null
    },
    { flush: 'sync' },
  )

  async function request() {
    const started = epoch
    status.value = 'checking'
    try {
      const page = await getAdminUsers({ page: 1, size: 1 })
      if (started !== epoch) return
      checked = { page, at: Date.now() } // 상태가 바뀌면 요약이 바로 그려지므로 먼저 둔다
      status.value = 'admin'
      error.value = null
    } catch (e) {
      if (started !== epoch) return
      const forbidden = isForbidden(e)
      status.value = forbidden ? 'denied' : 'error'
      error.value = forbidden ? null : e
    } finally {
      if (started === epoch) inFlight = null
    }
  }

  /** 관리자인지 확인한다. 이미 답을 받았으면 다시 묻지 않는다. 실패해도 던지지 않는다. @returns {Promise<void>} */
  async function check() {
    if (!auth.user || status.value === 'admin' || status.value === 'denied') return
    if (!inFlight) inFlight = request()
    await inFlight
  }

  /** 막 판별하며 받은 회원 목록을 한 번만 돌려준다. 없거나 오래됐으면 null. @returns {object|null} */
  function takeCheckedUsers() {
    const last = checked
    checked = null
    return last && Date.now() - last.at < CHECK_REUSE_MS ? last.page : null
  }

  /**
   * 관리자 요청을 실행한다. 그사이 권한이 없어졌으면(403) 화면도 권한 없음으로 바꾼다.
   * @template T
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async function guard(fn) {
    const started = epoch
    try {
      return await fn()
    } catch (e) {
      if (started === epoch && isForbidden(e)) status.value = 'denied'
      throw e
    }
  }

  /**
   * 변경 작업을 한 번에 하나만 실행한다. 화면을 옮겨도 중복 요청이 막히고 결과 안내가 남게 여기 둔다.
   * @param {{subject: string, origin: any, run: () => Promise<{tone: string, text: string}>, failure: (e: any) => {tone: string, text: string}}} job
   */
  async function runTask({ subject, origin, run, failure }) {
    if (task.value) return
    const started = epoch
    task.value = { subject }
    taskNotice.value = null
    let outcome
    try {
      outcome = await guard(run)
    } catch (e) {
      outcome = failure(e)
    }
    if (started !== epoch) return
    task.value = null
    taskNotice.value = { ...outcome, subject, origin }
    taskDone.value += 1
  }

  /** 수동 동기화. 오래 걸리므로 화면을 옮겨도 실행 중 상태가 이어지게 여기 둔다. */
  async function runSync() {
    if (syncRunning.value) return
    const started = epoch
    syncRunning.value = true
    syncOutcome.value = null
    let outcome
    try {
      outcome = { result: await guard(runTourSync) }
    } catch (e) {
      outcome = { error: e }
    }
    if (started !== epoch) return
    syncOutcome.value = outcome
    syncRunning.value = false
  }

  return {
    status,
    error,
    isAdmin,
    task,
    taskNotice,
    taskDone,
    syncRunning,
    syncOutcome,
    check,
    takeCheckedUsers,
    guard,
    runTask,
    runSync,
  }
})
