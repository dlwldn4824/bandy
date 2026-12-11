import { useSyncExternalStore } from 'react'
import { getSession } from '../auth/kakao.ts'

/**
 * 이 기기가 어느 이름·번호로 예매했는지.
 *
 * 서버의 예매는 **이름 + 연락처**로 찾습니다 (`reservationId` 가
 * `공연id__번호` 입니다). 로그인하지 않고도 예매되는 길이 있어서, 계정
 * 하나로 찾을 수가 없습니다.
 *
 * 그래서 예매할 때 적은 둘을 기기에 남깁니다. 남기지 않으면 「입금했어요」
 * 를 눌러도 어느 예매를 두고 하는 말인지 서버가 알 수 없고, 돌려받았는지도
 * 볼 수 없습니다. **문의해 달라고 할 창구가 없으니** 그 자리에서 다시
 * 물어보는 것이 유일한 길입니다 (`D3Deposit` 의 시트).
 *
 * 번호는 그 기기 사람 자신의 것입니다. 밖으로 보내는 것은 예매를 찾을
 * 때 우리 서버로 가는 것뿐입니다.
 */

export interface Payer {
  name: string
  /** 숫자만 — 서버도 숫자만 보고 찾습니다 (guestNormalize.js) */
  phone: string
}

const KEY = 'bandy.lightui.payer'
const listeners = new Set<() => void>()

function read(): Record<string, Payer> {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Record<string, Payer>
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return {}
}

let current = read()
let snapshot = current

function publish() {
  snapshot = current
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* 저장이 막혀도 이번 세션 동안은 동작합니다 */
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const get = () => snapshot

export function digitsOf(phone: string): string {
  return String(phone ?? '').replace(/\D/g, '')
}

/** 쓸 만한 값인지 — 반쪽짜리로 서버를 부르면 404 만 돌아옵니다 */
export function payerReady(p: Payer | null): p is Payer {
  return Boolean(p && p.name.trim() && digitsOf(p.phone).length >= 10)
}

/**
 * 이 공연을 누구 이름으로 예매했나.
 *
 * 적어 둔 것이 없으면 로그인 정보에서 봅니다 — 예매 화면이 그 둘을
 * 미리 채워 주므로 대개 같은 값입니다. 그래도 **추측이라서**, 서버가
 * 못 찾으면 화면이 다시 물어봅니다.
 */
export function getPayer(showId: string): Payer | null {
  const saved = snapshot[showId]
  if (payerReady(saved)) return saved
  const me = getSession()
  const guess = { name: me?.nickname ?? '', phone: digitsOf(me?.phone ?? '') }
  return payerReady(guess) ? guess : null
}

export function savePayer(showId: string, payer: Payer) {
  if (!showId) return
  current = { ...current, [showId]: { name: payer.name.trim(), phone: digitsOf(payer.phone) } }
  publish()
}

export function usePayer(showId: string): Payer | null {
  useSyncExternalStore(subscribe, get, get)
  return getPayer(showId)
}
