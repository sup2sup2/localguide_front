import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useAdminStore } from '@/stores/admin'
import { failureNotice } from './adminModel'

/**
 * @typedef {Object} AdminJob
 * @property {string} subject 무엇에 대한 작업인지. 다른 화면에서 결과를 볼 때 앞에 붙인다
 * @property {string} title 확인 창 제목
 * @property {string[]} lines 확인 창 설명
 * @property {string} confirmLabel
 * @property {boolean} [danger]
 * @property {() => Promise<{tone: string, text: string}>} run 실행하고 결과 안내를 돌려준다
 * @property {string} [notFoundText] 404일 때 안내
 */

/**
 * 확인 창을 거치는 변경 작업. 실행 상태와 결과는 스토어에 있어서, 요청 중에 화면을 떠났다 돌아와도
 * 중복 요청이 막히고, 끝나면(실패 포함) 그때 떠 있는 화면이 목록을 다시 불러오고 결과를 알린다.
 * @param {{reload: () => Promise<any>, heading: import('vue').Ref<HTMLElement|null>}} options
 *   heading은 눌렀던 버튼이 사라졌을 때 포커스를 옮길 제목
 */
export function useAdminAction({ reload, heading }) {
  const admin = useAdminStore()
  const origin = Symbol('admin-view')
  /** @type {import('vue').ShallowRef<AdminJob|null>} */
  const job = shallowRef(null)
  const open = ref(false)
  const busy = computed(() => admin.task !== null)
  /** 확인 창 없이 앞선 작업을 기다리는 중. 작업 버튼을 막는다 */
  const blocked = computed(() => busy.value && !open.value)
  const notice = computed(() => {
    if (blocked.value) return { tone: 'warn', text: `${admin.task.subject}: 처리하고 있어요. 끝나면 결과를 알려 드려요.` }
    const last = admin.taskNotice
    if (!last || last.origin === origin) return last
    return { tone: last.tone, text: `${last.subject}: ${last.text}` }
  })

  let alive = true
  onBeforeUnmount(() => {
    alive = false
    clearNotice() // 이 화면에서 이미 보인 안내다. 떠난 뒤에 끝난 작업의 안내는 다음 화면까지 남는다
  })

  function clearNotice() {
    admin.taskNotice = null
  }

  /** @param {AdminJob} next */
  function ask(next) {
    if (busy.value) return
    job.value = next
    clearNotice()
    open.value = true
  }

  /** 확인 창이 스스로 닫힐 때(취소, Esc) 부른다 */
  function setOpen(value) {
    open.value = value
  }

  async function run() {
    const current = job.value
    if (!current) return
    await admin.runTask({
      subject: current.subject,
      origin,
      run: current.run,
      failure: (e) => failureNotice(e, current.notFoundText),
    })
  }

  watch(
    () => admin.taskDone,
    async () => {
      if (!admin.isAdmin) return // 작업 중 권한을 잃어 화면이 사라진다
      open.value = false
      await reload()
      await nextTick()
      const focused = document.activeElement
      if (alive && (!focused || focused === document.body)) heading.value?.focus()
    },
    { flush: 'sync' }, // 확인 창이 열린 채 작업만 끝난 상태로 그려지지 않게 한다
  )

  return { job, open, busy, blocked, notice, ask, setOpen, clearNotice, run }
}
