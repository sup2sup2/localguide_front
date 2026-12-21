import { http } from './http'

/** 채팅 첨부 허용 확장자와 크기(백엔드 기준) */
export const CHAT_FILE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf', 'txt', 'zip']
export const MAX_FILE_BYTES = 10 * 1024 * 1024

/**
 * 파일 업로드(회원, multipart).
 * @param {File|Blob} file
 * @param {string} [domainType] 기본 'CHAT'
 * @param {{signal?: AbortSignal, onProgress?: (ratio: number) => void}} [options]
 * @returns {Promise<{fileId: string, domainType: string, originalName: string, contentType: string, fileSize: number}>}
 */
export function uploadFile(file, domainType = 'CHAT', { signal, onProgress } = {}) {
  const form = new FormData()
  form.append('file', file)
  form.append('domainType', domainType)
  return http.post('/files', form, {
    signal,
    timeout: 60000,
    onUploadProgress: onProgress
      ? (e) => {
          if (e.total) onProgress(e.loaded / e.total)
        }
      : undefined,
  })
}

/**
 * 파일 내려받기. Bearer가 필요해서 <img src>로는 못 쓴다.
 * 받은 Blob은 URL.createObjectURL로 쓰고, 다 쓰면 URL.revokeObjectURL로 해제한다.
 * @param {string} fileId
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<Blob>}
 */
export function downloadBlob(fileId, { signal } = {}) {
  return http.get(`/files/${encodeURIComponent(fileId)}/download`, {
    responseType: 'blob',
    raw: true,
    signal,
    timeout: 60000,
  })
}
