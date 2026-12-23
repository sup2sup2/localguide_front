// 올리기 전에 큰 사진을 줄인다(노트, 투어). 목록에서 여러 사진을 한꺼번에 받으므로 원본(수 MB)을 그대로 두면 느리다.
// 용량만 다룬다. 찍은 위치 같은 촬영 정보는 서버가 모든 업로드에서 지운다.
export const PHOTO_MAX_SIDE = 1600
const QUALITY = 0.85

/** 파일의 앞부분(size바이트, 없으면 전체)을 읽고, 네 글자씩 꺼내는 함수와 함께 돌려준다. */
async function read(file, size) {
  const bytes = new Uint8Array(await (size ? file.slice(0, size) : file).arrayBuffer())
  return { bytes, text: (at) => String.fromCharCode(...bytes.subarray(at, at + 4)) }
}

/**
 * 내용으로 알아낸 사진 형식(이름과 다를 수 있다).
 * - animated: 움직인다(GIF, 움직이는 WebP·PNG). 다시 그리면 첫 장면만 남는다.
 * - jpeg: 투명이 없어 투명한 곳을 찾지 않아도 된다.
 * 휴대폰 사진은 대부분 JPEG이므로, 움직이는지 끝까지 봐야 하는 PNG만 전체를 읽는다.
 */
async function inspect(file) {
  const { bytes: head, text: headText } = await read(file, 32)
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { animated: false, jpeg: true }
  if (headText(0) === 'GIF8') return { animated: true, jpeg: false }
  if (headText(0) === 'RIFF' && headText(8) === 'WEBP') {
    return { animated: headText(12) === 'VP8X' && (head[20] & 0x02) !== 0, jpeg: false }
  }
  return { animated: headText(0) === '\x89PNG' && (await isAnimatedPng(file)), jpeg: false }
}

async function isAnimatedPng(file) {
  const { bytes, text } = await read(file)
  // PNG는 조각(길이 4, 이름 4, 내용, 검사값 4)이 이어진다. 움직이면 그림(IDAT)보다 앞에 acTL이 있다
  const view = new DataView(bytes.buffer)
  for (let at = 8; at + 8 <= bytes.length; at += 12 + view.getUint32(at)) {
    if (text(at + 4) === 'acTL') return true
    if (text(at + 4) === 'IDAT') return false
  }
  return false
}

/** 투명한 곳이 있는지. JPEG에는 투명이 없어 배경이 다른 색으로 채워진다. */
function hasTransparency(context, { width, height }) {
  const { data } = context.getImageData(0, 0, width, height)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

/**
 * 긴 변이 1600px보다 크면 줄인 JPEG를 돌려준다.
 * 작은 사진, 움직이거나 투명한 곳이 있는 사진, 줄이지 못한 사진은 그대로 돌려준다.
 * @param {File} file
 * @returns {Promise<File>}
 */
export async function shrinkPhoto(file) {
  if (/\.gif$/i.test(file.name) || typeof createImageBitmap !== 'function') return file
  let bitmap = null
  try {
    const { animated, jpeg } = await inspect(file)
    if (animated) return file
    bitmap = await createImageBitmap(file)
    const scale = PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height)
    if (scale >= 1) return file
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    if (!jpeg && hasTransparency(context, canvas)) return file
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file
  } finally {
    bitmap?.close()
  }
}
