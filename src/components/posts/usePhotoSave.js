import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { isCommitUnknown, messageOf } from '@/api/errors'
import { uploadFile } from '@/api/files'
import { ApiError, isCanceled } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { shrinkPhoto } from '@/utils/shrinkPhoto'
import { findSaved } from './savedCheck'

const LEAVE = '저장하지 않은 변경이 있어요. 이 화면을 나갈까요?'
const LEAVE_UPLOADING = '아직 저장하는 중이에요. 나가면 저장을 멈추고, 쓰던 내용은 저장되지 않아요. 나갈까요?'
const LEAVE_SENT = '저장 요청을 이미 보냈어요. 나가도 저장될 수 있어요. 나갈까요?'

/** 파일 자체가 문제라 다시 올려도 안 되는 오류 */
const BAD_PHOTO = ['UNSUPPORTED_FILE_TYPE', 'EMPTY_FILE', 'PAYLOAD_TOO_LARGE']

/**
 * 노트와 투어의 저장: 새 사진을 올린 뒤 글을 등록·수정한다. 코스는 사진 없이 등록·수정만 한다.
 * 화면을 떠나면(다른 글로 바뀌는 것 포함) 남은 업로드를 취소하고 등록·수정 요청을 보내지 않는다.
 * 요청을 이미 보냈으면 그대로 두고, 결과가 와도 화면을 옮기거나 알리지 않는다.
 *
 * 등록 요청의 결과를 모르면(응답 끊김, 시간 초과) 다시 누를 때 내 글에서 먼저 찾아 같은 글을 두 번 만들지 않는다.
 * 이번에 올린 사진이 붙은 글만 묻지 않고 이어서 고친다. 그 밖에는 다른 탭이나 기기에서 올린 글일 수 있으므로 늘 묻는다(question).
 * @param {string} [domainType] uploadFile의 용도. 사진이 없는 저장이면 필요 없다
 */
export function usePhotoSave(domainType) {
  const auth = useAuthStore()
  const saving = ref(false)
  const progress = ref('')
  const error = ref(null)
  /** error 대신 보일 문구. error가 있을 때만 쓴다 */
  const message = ref('')
  /**
   * 저장을 잠시 멈추고 사용자에게 묻는 것. SaveQuestion이 보인다.
   * @type {import('vue').ShallowRef<{found: Array<object>, answer: (choice: 'use'|'new'|null) => void}|null>}
   */
  const question = shallowRef(null)
  /** @type {{controller: AbortController, sent: boolean, leaving: boolean}|null} 진행 중인 저장 */
  let run = null
  /**
   * 결과를 모르는 등록. 저장에 성공하거나 화면이 바뀔 때까지 둔다.
   * - sent: 보낸 본문들
   * - known: 다시 보내기로 했을 때 이미 있던 내 글. 이번 것이 아니라고 했으므로 다시 묻지 않는다
   * - target: 저장된 것으로 확인한 글. 이제부터는 새로 만들지 않고 이 글을 고친다
   * @type {{sent: object[], known: Set<string>|null, target: {id: string, saved: object, body: object|null}|null}|null}
   */
  let unsure = null

  // 로그아웃하거나 다시 로그인하면 앞의 오류를 치운다. 세션이 끝나며 실패한 요청의 오류는 토큰을 비운 뒤에 오므로,
  // 바로(sync) 비워야 그 이유가 지워지지 않는다.
  watch(
    () => auth.user?.userId,
    () => {
      error.value = null
      question.value?.answer(null)
    },
    { flush: 'sync' },
  )

  function fail(e, text = '') {
    error.value = e
    message.value = text
  }

  /** 아직 올리지 않은 사진을 올린다. 다시 저장할 때 이미 올린 사진은 건너뛴다. */
  async function upload(photos, signal) {
    const waiting = photos.filter((p) => !p.fileId)
    for (const [i, photo] of waiting.entries()) {
      progress.value = `사진을 올리고 있어요. ${i + 1}/${waiting.length}`
      const file = await shrinkPhoto(photo.file)
      if (signal.aborted) return
      try {
        photo.fileId = (await uploadFile(file, domainType, { signal })).fileId
      } catch (e) {
        if (e && e.status !== 401 && !isCanceled(e)) e.notice = photoNotice(e, photos.indexOf(photo), photo.file)
        throw e
      }
      if (signal.aborted) return
    }
    progress.value = ''
  }

  function photoNotice(e, index, file) {
    const which = `${index + 1}번째 사진(${file.name})을`
    return BAD_PHOTO.includes(e.code)
      ? `${which} 올릴 수 없어요. 빼거나 다른 사진으로 바꿔 주세요.`
      : `${which} 올리지 못했어요. ${messageOf(e)}`
  }

  function ask(found) {
    return new Promise((resolve) => {
      question.value = {
        found,
        answer: (choice) => {
          question.value = null
          resolve(choice)
        },
      }
    })
  }

  /** 이번에 올린 사진이 붙어 있어 틀림없는 글. 사진은 한 글에만 붙는다 */
  const sureOf = (found) => found.find((f) => f.sure) || null

  /** 결과를 모르는 등록이 저장됐는지 확인한다. @returns {Promise<boolean>} 이어서 저장할지 */
  async function settle(kind, signal) {
    if (unsure.target) return true
    let result
    try {
      result = await findSaved(kind, unsure.sent)
    } catch (e) {
      if (e && e.status !== 401) e.notice = `앞에서 보낸 것이 저장됐는지 확인하지 못했어요. ${messageOf(e)}`
      throw e
    }
    if (signal.aborted) return false
    const fresh = result.found.filter((f) => !unsure.known?.has(f.id))
    unsure.target = sureOf(fresh)
    if (unsure.target) return true

    const choice = await ask(fresh)
    if (signal.aborted) return false
    if (choice === 'use') unsure.target = fresh[0]
    else if (choice === 'new') unsure.known = new Set(result.ids)
    else fail(new ApiError(0, 'OUTCOME_UNKNOWN'))
    return !!choice
  }

  /** 등록한다. 앞에서 보낸 것이 이미 저장됐으면 그 글을 지금 내용으로 고친다. */
  async function createOnce(create, fileIds, current) {
    const { body: bodyOf, post, put, kind } = create
    const { signal } = current.controller
    const body = bodyOf(fileIds)
    const target = unsure?.target
    if (target) {
      // 찾은 글이 지금 내용과 같으면 고칠 것이 없다
      if (JSON.stringify(target.body) === JSON.stringify(body)) return target.saved
      target.body = null // 수정의 응답도 끊길 수 있으므로 이 뒤로는 늘 보낸다
      try {
        return await put(target.id, body, target.saved)
      } catch (e) {
        if (e?.status !== 404) throw e
        if (!signal.aborted) unsure = null
        throw new ApiError(404, 'SAVED_POST_GONE', '', e)
      }
    }
    const online = navigator.onLine !== false // 인터넷이 끊긴 채 보낸 요청은 서버에 닿지 않는다
    try {
      return await post(body)
    } catch (e) {
      // 확인할 때는 없던 앞의 등록이 그사이 저장됐으면, 그 글에 붙은 사진을 또 보낸 것이 되어 400이 온다
      if (unsure && e?.status === 400 && fileIds.length) {
        let target
        try {
          target = sureOf((await findSaved(kind, unsure.sent)).found)
        } catch (cause) {
          throw cause?.status === 401 ? cause : new ApiError(0, 'OUTCOME_UNKNOWN', '', cause)
        }
        if (!target || signal.aborted || current.leaving) throw e
        unsure.target = target
        return createOnce(create, fileIds, current)
      }
      if (signal.aborted || !online || !isCommitUnknown(e) || isCanceled(e)) throw e
      unsure = { sent: [...(unsure?.sent || []), body], known: unsure?.known || null, target: null }
      throw new ApiError(e.status, 'OUTCOME_UNKNOWN', '', e)
    }
  }

  /**
   * @template T
   * @param {Object} job send(수정)와 create(등록) 가운데 하나를 준다
   * @param {Array<{fileId: string|null, file: File|null}>} [job.photos] 보여 줄 순서. 화면이 정리돼도 영향받지 않게 여기서 복사한다
   * @param {(fileIds: string[]) => Promise<T>} [job.send] 수정 요청. 화면이 그대로일 때만 부른다
   * @param {{body: (fileIds: string[]) => object, post: (body: object) => Promise<T>, put: (id: string, body: object, saved: object) => Promise<T>, kind: object}} [job.create]
   *   post는 등록, put은 이미 저장된 글(saved)을 고치는 요청이고 결과에 글 번호가 있어야 한다. kind는 findSaved의 것
   * @param {(result: T, leaving: boolean) => void} job.done leaving이면 다른 화면으로 가는 중이므로 옮기지 않는다
   * @param {(error: any) => void} [job.failed]
   */
  async function save({ photos = [], send, create, done, failed }) {
    if (run) return
    const current = { controller: new AbortController(), sent: false, leaving: false }
    const { signal } = current.controller
    run = current
    saving.value = true
    fail(null)
    try {
      const list = [...photos]
      if (create && unsure && !(await settle(create.kind, signal))) return
      await upload(list, signal)
      if (signal.aborted) return
      current.sent = true
      const fileIds = list.map((p) => p.fileId)
      const result = await (create ? createOnce(create, fileIds, current) : send(fileIds))
      if (run !== current) return
      unsure = null
      done(result, current.leaving)
    } catch (e) {
      if (run !== current) return
      fail(e, e?.notice)
      failed?.(e)
    } finally {
      if (run === current) reset()
    }
  }

  function reset() {
    run = null
    saving.value = false
    progress.value = ''
  }

  function abort() {
    run?.controller.abort()
    question.value?.answer(null)
    reset()
    error.value = null
  }

  /** 화면이 다른 글로 바뀌거나 사라질 때 부른다 */
  function stop() {
    abort()
    unsure = null
  }
  onBeforeUnmount(stop)

  /**
   * 라우터의 이탈 가드. 나가기로 했으면 다음 화면을 받는 동안에도 저장되지 않게 바로 멈춘다.
   * @param {boolean} dirty 저장하지 않은 변경이 있는지
   */
  function confirmLeave(dirty) {
    if (dirty) {
      const text = run?.sent || unsure ? LEAVE_SENT : run ? LEAVE_UPLOADING : LEAVE
      if (!window.confirm(text)) return false
    }
    if (run?.sent) run.leaving = true
    else if (run) abort() // 나가지 못하고 남을 수 있으므로 결과를 모르는 등록(unsure)은 기억해 둔다
    return true
  }

  return { saving, progress, error, message, question, save, stop, confirmLeave }
}
