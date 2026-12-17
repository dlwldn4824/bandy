/**
 * 올린 사진 한 장을 다루는 일.
 *
 * 포스터 올리기 안에만 있었습니다. 동아리 표지도 같은 일을 하는데,
 * 거기서 또 쓰려고 베끼면 한쪽만 고쳐지는 날이 옵니다. 줄이는 치수나
 * 실패했을 때 할 말 같은 것들이 그렇습니다.
 */
import { JoinApiError } from './auth/bandyApi.ts'

/** 긴 변 치수. 포스터도 표지도 화면에 띄우기엔 이만하면 넉넉합니다 */
const MAX_EDGE = 1400

/**
 * 브라우저에서 먼저 줄입니다.
 *
 * 요즘 폰 사진은 한 장에 5MB 가 넘는데, 서버리스 함수가 받는 몸통이
 * 그만큼 넉넉하지 않습니다. 그대로 보내면 올리기가 통째로 막힙니다.
 */
export function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('no_canvas'))
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('not_an_image'))
    }
    img.src = url
  })
}

/**
 * 사진이 안 올라간 까닭을 사람 말로.
 *
 * 「다시 골라 주세요」 만 띄우면, 다시 골라도 안 되는 경우에 할 수 있는
 * 게 없습니다. 저장소가 아직 안 켜진 것은 고르는 사람 잘못이 아닙니다.
 */
export function uploadFailMessage(error: unknown, what = '사진'): string {
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'storage_not_configured') {
    return `${what} 보관함이 아직 준비되지 않았습니다. 조금 뒤에 다시 해 주세요.`
  }
  if (code === 'image_too_large' || code === 'image_too_big') {
    return '사진이 너무 큽니다. 다른 사진을 선택해 주세요.'
  }
  if (code === 'not_an_image' || code === 'invalid_image') {
    return '사진 파일이 아닙니다. 이미지 파일을 선택해 주세요.'
  }
  if (code === 'not_a_manager') return `운영진만 ${what}을 바꿀 수 있습니다.`
  return `${what}을 올리지 못했습니다. 잠시 뒤 다시 선택해 주세요.`
}
