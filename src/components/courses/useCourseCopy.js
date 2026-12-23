import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router'
import { createCourse, getCourse } from '@/api/courses'
import { usePhotoSave } from '@/components/posts/usePhotoSave'
import { useAuthStore } from '@/stores/auth'
import { buildCopyRequest } from './courseModel'
import { savedCourseKind } from './savedCourse'

const GONE = '원본 코스가 지워졌거나 비공개로 바뀌어 복사할 수 없어요.'
const MINE = '내가 만든 코스라 복사하지 않아도 돼요.'

/** 방금 복사해 만든 코스의 번호. 그 상세가 한 번만 안내를 보인다 */
let copiedId = null

/** 방금 복사한 코스의 상세인지. 한 번 물으면 지운다 */
export function takeCopied(courseId) {
  const copied = copiedId != null && copiedId === String(courseId)
  copiedId = null
  return copied
}

/**
 * 남의 공개 코스를 내 코스로 저장한다. 저장된 값을 그대로 보내므로 경로를 다시 계산하지 않는다.
 * 보던 코스가 다시 읽히는 동안에도 오류가 남도록 화면(라우트 컴포넌트)에서 부르고, CourseCopy가 보인다.
 * @param {() => string|null|undefined} courseId 지금 보는 코스
 */
export function useCourseCopy(courseId) {
  const router = useRouter()
  const auth = useAuthStore()
  const { saving, error: saveError, message: saveMessage, question, save, stop, confirmLeave } = usePhotoSave()

  /** 저장하기 전에 원본이 아직 공개인지 확인하는 중 */
  const checking = ref(false)
  const sourceError = ref(null)
  const sourceMessage = ref('')
  let seq = 0
  /** 결과를 모르는 저장에 보낸 본문. 다시 눌러도 같은 본문으로 찾거나 보낸다 */
  let pending = null
  /** 복사해 만든 코스. 상세로 옮기지 못했을 때 다시 눌러 또 만들지 않게 한다 */
  let created = null
  /** 앞의 두 값을 만든 회원 */
  let owner = null

  function cancelCheck() {
    seq += 1
    checking.value = false
  }

  function reset() {
    cancelCheck()
    stop()
    sourceError.value = null
    pending = null
    created = null
  }

  let current = courseId()
  watch(courseId, (id) => {
    // 다시 읽는 동안에는 비어 있을 수 있다. 같은 코스로 돌아오면 그대로 둔다
    if (!id || id === current) return
    if (current) reset()
    current = id
  })
  // usePhotoSave처럼, 세션이 끝나며 실패한 이유는 이 뒤에 오므로 바로(sync) 비워야 남는다
  watch(
    () => auth.user?.userId,
    () => {
      sourceError.value = null
    },
    { flush: 'sync' },
  )
  onBeforeUnmount(cancelCheck)

  function leave() {
    if ((saving.value || pending) && !confirmLeave(true)) return false
    cancelCheck()
    return true
  }
  onBeforeRouteLeave(leave)
  onBeforeRouteUpdate((to, from) => to.path === from.path || leave())

  function open() {
    copiedId = created
    return router.push(`/courses/${encodeURIComponent(created)}`)
  }

  function failSource(e, text = '') {
    sourceError.value = e
    sourceMessage.value = text
  }

  /** 지금 저장된 원본으로 본문을 만든다. 복사할 수 없으면 이유를 남기고 null */
  async function prepare(id) {
    const mine = ++seq
    checking.value = true
    try {
      const source = await getCourse(id)
      if (mine !== seq) return null
      if (source.editable) {
        failSource('INVALID_REQUEST', MINE)
        return null
      }
      return buildCopyRequest(source)
    } catch (e) {
      if (mine === seq) failSource(e, ['NOT_FOUND', 'FORBIDDEN'].includes(e?.code) ? GONE : '')
      return null
    } finally {
      if (mine === seq) checking.value = false
    }
  }

  async function copy() {
    const id = courseId()
    const by = auth.user?.userId
    if (checking.value || saving.value || !id || !by) return
    if (owner !== by) {
      reset()
      owner = by
    }
    if (created) {
      await open()
      return
    }
    sourceError.value = null
    saveError.value = null
    const body = pending || (await prepare(id))
    if (!body || auth.user?.userId !== by) return
    await save({
      create: {
        body: () => body,
        post: createCourse,
        put: async (_id, _body, saved) => saved, // 이미 저장된 복사본은 그대로 쓴다
        kind: savedCourseKind,
      },
      done: (res, leaving) => {
        pending = null
        created = String(res.courseId)
        if (!leaving && auth.user?.userId === by) open()
      },
      failed: (e) => {
        if (e?.code === 'OUTCOME_UNKNOWN') pending = body
      },
    })
  }

  return {
    copy,
    busy: computed(() => checking.value || saving.value),
    error: computed(() => sourceError.value || saveError.value),
    message: computed(() => (sourceError.value ? sourceMessage.value : saveMessage.value)),
    question,
  }
}
