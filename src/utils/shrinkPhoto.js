// 올리기 전에 큰 사진을 줄인다. 목록에서 여러 투어의 사진을 한꺼번에 받으므로 원본(수 MB)을 그대로 두면 느리다.
// 다시 그린 사진에는 찍은 위치 같은 촬영 정보도 남지 않는다.
export const PHOTO_MAX_SIDE = 1600
const QUALITY = 0.85

/**
 * 긴 변이 1600px보다 크면 줄인 JPEG를 돌려준다. 작은 사진, 움직일 수 있는 gif, 줄이지 못한 사진은 그대로 돌려준다.
 * @param {File} file
 * @returns {Promise<File>}
 */
export async function shrinkPhoto(file) {
  if (/\.gif$/i.test(file.name) || typeof createImageBitmap !== 'function') return file
  let bitmap = null
  try {
    bitmap = await createImageBitmap(file)
    const scale = PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height)
    if (scale >= 1) return file
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')
    // JPEG에는 투명이 없어 비는 자리가 검게 나오므로 흰색을 먼저 깐다
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file
  } finally {
    bitmap?.close()
  }
}
