import { renderTicketImage, type TicketImageInput } from './ticketImage.ts'
import { kakaoJsKey } from '../auth/kakao.ts'
import { renderConnectionImage, type ConnectionImageInput } from './connectionImage.ts'

/**
 * 공유 — 문자 · 링크 복사 · 인스타 스토리.
 *
 * 전부 브라우저에서 끝나는 것만 구현했습니다. 서버·딥링크가 붙어야 하는 곳은
 * 아래 TODO 로 표시해 두었습니다.
 */

export type ShareResult = 'done' | 'copied' | 'downloaded' | 'unsupported' | 'failed'

/** 문자 앱 열기 — 본문에 초대 링크를 넣습니다 */
export function shareBySms(text: string, link: string): ShareResult {
  try {
    const body = encodeURIComponent(`${text}\n${link}`)
    // iOS 는 `&`, 안드로이드는 `?` 를 쓰는데 둘 다 body 만 넘기면 통합니다
    window.location.href = `sms:?body=${body}`
    return 'done'
  } catch {
    return 'failed'
  }
}

/**
 * 글자를 클립보드에 넣습니다. 됐으면 true.
 *
 * `navigator.clipboard` 는 없는 자리가 많습니다 — 카카오톡 · 인스타그램 안에서
 * 열린 브라우저, 다른 앱에 끼워 넣은 화면, https 가 아닌 주소. 초대 링크는
 * 단톡에서 눌러 들어오니 그런 자리에서 열리는 일이 제일 많습니다. 그래서
 * 안 되면 예전 방식(글자를 골라 놓고 복사 명령)으로 한 번 더 해 봅니다.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 아래 예전 방식으로 넘어갑니다 */
  }
  return copyTheOldWay(text)
}

function copyTheOldWay(text: string): boolean {
  const area = document.createElement('textarea')
  area.value = text
  // 화면이 움직이거나 자판이 올라오지 않게 — 안 보이는 자리에, 읽기 전용으로
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '0'
  area.style.left = '0'
  area.style.opacity = '0'
  area.style.fontSize = '16px'
  document.body.appendChild(area)
  const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
  let ok = false
  try {
    area.focus({ preventScroll: true })
    area.select()
    area.setSelectionRange(0, text.length)
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  before?.focus({ preventScroll: true })
  return ok
}

/** 링크 복사 — 끝내 안 되면 실패를 돌려주고 화면에서 직접 고르게 합니다 */
export async function copyLink(link: string): Promise<ShareResult> {
  return (await copyText(link)) ? 'copied' : 'failed'
}

/**
 * 카카오톡 공유.
 *
 * 전에는 **말없이 문자 앱을 열었습니다.** 카카오 아이콘을 눌렀는데 문자가
 * 열리면 잘못 눌렀다고 생각합니다. 키가 없으면 없다고 말합니다.
 *
 * TODO: `VITE_KAKAO_JS_KEY` 가 들어오면 `Kakao.Share.sendDefault` 로 보냅니다.
 *       키 없이 미리 짜 두면 시험할 수 없어서 그때 붙입니다.
 */
export function shareByKakao(): ShareResult {
  return 'unsupported'
}

/**
 * 카카오 공유를 띄울 수 있는지.
 *
 * 키가 있어도 아직 아닙니다 — SDK 공유를 안 붙였습니다. 붙이면 이 값이
 * `kakaoJsKey() !== undefined` 가 됩니다. 그 전까지는 기기 공유 시트
 * (`shareHere`)로 보냅니다. 휴대폰에서는 거기 카카오톡이 들어 있습니다.
 */
export const KAKAO_SHARE_READY = false

/** 키는 들어와 있는지 — 「무엇이 없어서 안 되는지」 를 말할 때 씁니다 */
export function hasKakaoKey() {
  return kakaoJsKey() !== undefined
}

/**
 * 기기가 가진 공유 시트 — 휴대폰에서는 여기에 카카오톡이 들어 있습니다.
 * 키 없이 카카오로 보낼 수 있는 유일한 길이라 기본으로 둡니다.
 */
export function canShareHere() {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
}

export async function shareHere(title: string, text: string, link: string): Promise<ShareResult> {
  if (!canShareHere()) return 'unsupported'
  try {
    await navigator.share({ title, text, url: link })
    return 'done'
  } catch (e) {
    // 사용자가 시트를 닫은 것은 실패가 아닙니다
    if (e instanceof DOMException && e.name === 'AbortError') return 'done'
    return 'failed'
  }
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  // 바로 거두면 사파리는 받기를 시작하기도 전에 주소가 죽습니다
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * 만든 그림을 내보냅니다.
 *
 * 휴대폰에서는 기기의 공유 창으로 보냅니다 — 거기에 「이미지 저장」 과
 * 인스타그램이 같이 있습니다. 내려받기 링크는 홈 화면에 추가한 아이폰 앱과
 * 앱 안 브라우저에서 눌러도 아무 일이 없는 때가 많습니다. 공유 창이 없거나
 * 그림을 못 받는 기기(데스크톱)에서는 지금처럼 내려받습니다.
 */
async function sendImage(blob: Blob, filename: string): Promise<ShareResult> {
  const file = new File([blob], filename, { type: blob.type || 'image/png' })
  const touch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0
  if (touch && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'done'
    } catch (e) {
      // 사용자가 창을 닫은 것은 실패가 아닙니다. 그 밖에는 내려받기로 넘어갑니다
      if (e instanceof DOMException && e.name === 'AbortError') return 'done'
    }
  }
  download(blob, filename)
  return 'downloaded'
}

/**
 * 인스타 스토리용 1080×1920 이미지를 만들어 내려받습니다.
 * TODO: `instagram-stories://share` 딥링크. 모바일 웹에서는 지원이 들쭉날쭉해서
 *       지금은 이미지 저장 + 「인스타에 올리기」 안내로만 둡니다.
 */
export async function downloadStoryImage(input: TicketImageInput): Promise<ShareResult> {
  try {
    const blob = await renderTicketImage(input, 'story')
    return await sendImage(blob, 'bandy-story.png')
  } catch {
    return 'failed'
  }
}

/**
 * 공연별 OG 썸네일 주소.
 * TODO: 서버가 붙으면 `/api/og/:eventId` 가 1200×630 PNG 를 그려 줍니다.
 *       캐시 때문에 버전 쿼리를 붙입니다.
 */
export function ogImageUrl(eventId: string, version = 1) {
  return `/api/og/${eventId}?v=${version}`
}

/** 「올해 만난 밴드」 카드를 만들어 내려받습니다 (인스타 세로 1080×1350) */
export async function downloadConnectionImage(
  input: ConnectionImageInput,
): Promise<ShareResult> {
  try {
    const blob = await renderConnectionImage(input)
    return await sendImage(blob, `bandy-${input.year}-connections.png`)
  } catch {
    return 'failed'
  }
}
