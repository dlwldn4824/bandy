import { useEffect, useSyncExternalStore } from 'react'
import { ticketFor } from '../../mocks/bandyLight.ts'
import { callEvents, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { getPayer, savePayer, type Payer } from './payer.ts'
import { DEMO } from '../demo.ts'

/**
 * 티켓 하나의 상태 — 예매부터 입장까지.
 *
 * 화면마다 따로 판단하고 있었습니다. 그래서 이렇게 됐습니다.
 *
 *   「입금했어요」 를 누르면 → 운영진이 확인하기도 전에 **「입금 확인됨」 티켓**
 *   입금 대기인 티켓에서도 → **QR 과 입장 번호가 열림**
 *   「예매 취소」 → 아무 일도 안 일어남
 *
 * 셋 다 상태가 한 군데 없어서 생깁니다. 상태를 여기 두고 화면은 읽기만 합니다.
 *
 *   기다림 → (관객) 입금했어요 → 신고함 → (운영진) 확인 → 확인됨 → 입장함
 *                                              └ 취소함 → (운영진) 환불함
 *
 * **확인은 운영진이 누르는 것이지 관객이 누르는 것이 아닙니다.** 관객이 할 수
 * 있는 말은 「보냈어요」 까지입니다. 그 둘을 같은 것으로 치면, 돈이 안 들어온
 * 자리를 확정으로 세어 놓고 공연 날 입구에서 싸우게 됩니다.
 *
 * 참은 **서버**입니다 — 예매 문서의 `payState` 칸. 기기에 적어 두는 것은
 * 화면을 빨리 그리기 위한 사본입니다. 한동안 사본만 있어서, 「입금했어요」
 * 를 눌러도 운영진 목록에는 아무것도 안 떴습니다.
 *
 * 예매를 서버에서 찾는 열쇠는 **이름 + 연락처**입니다 (`pay/payer.ts`).
 */

export type PayState =
  | 'waiting'
  | 'reported'
  | 'confirmed'
  | 'entered'
  | 'cancelled'
  /** 취소한 예매 중 운영진이 돈을 돌려줬다고 표시한 것 */
  | 'refunded'

const KEY = 'bandy.lightui.ticketState'
const listeners = new Set<() => void>()

type Map = Record<string, PayState>

function read(): Map {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Map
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

/**
 * 목에 적힌 글자에서 처음 상태를 읽습니다 — 바꾼 적이 없는 티켓용.
 * 없는 공연이면 기다림으로 둡니다. 어차피 그릴 티켓이 없습니다.
 */
function seed(showId: string): PayState {
  return ticketFor(showId)?.status === '입금 확인됨' ? 'confirmed' : 'waiting'
}

export function set(showId: string, next: PayState) {
  current = { ...current, [showId]: next }
  publish()
}

/**
 * QR 자리에 QR 대신 적는 한 줄 — **언제 열리는지**를 바로 말합니다.
 *
 * 전에는 「QR 은 아직 닫혀 있어요」 라고 적고 그 아래에 까닭을 따로 뒀습니다.
 * 닫혀 있다는 것은 보면 아는 것이고, 궁금한 것은 어떻게 하면 열리느냐입니다.
 */
export const QR_LOCKED: Record<PayState, string> = {
  waiting: 'QR은 입금이 확인되면 열립니다',
  reported: 'QR은 운영진이 확인하면 열립니다',
  confirmed: '',
  entered: '',
  cancelled: '취소한 예매입니다',
  refunded: '환불한 예매입니다',
}

export const COPY: Record<PayState, { pill: string; short: string; guide: string }> = {
  waiting: {
    pill: '입금 전',
    short: '입금이 확인되면 열립니다',
    guide: '입금하신 뒤 「입금했어요」 를 누르시면 운영진에게 알림이 갑니다.',
  },
  reported: {
    pill: '입금 확인 중',
    short: '운영진이 확인하면 열립니다',
    guide:
      '입금했다고 알렸습니다. QR은 운영진이 확인하면 열립니다.',
  },
  confirmed: {
    pill: '입금 확인됨',
    short: '',
    guide: '입구에서 이 화면을 보여 주세요.',
  },
  entered: { pill: '입장함', short: '', guide: '입장이 끝났습니다. 공연 잘 보세요.' },
  cancelled: {
    pill: '취소함',
    short: '취소한 예매라 입장할 수 없습니다',
    guide: '취소한 예매예요. 다시 가려면 공연 화면에서 새로 예매해 주세요.',
  },
  /**
   * 밴디가 돈을 보내지는 않습니다 — 계좌이체라서 운영진이 통장에서
   * 보내고 여기에 표시합니다. 그래도 보여 줘야 합니다. 「운영진이 확인한
   * 뒤 돌려줍니다」 라고 약속해 놓고 돌려받았는지 볼 자리가 없으면,
   * 기다리는 사람은 물어볼 곳을 찾습니다. 밴디에는 그 창구가 없습니다.
   */
  refunded: {
    pill: '환불 완료',
    short: '돌려준 돈이 통장에 들어왔는지 확인해 주세요',
    guide:
      '운영진이 돈을 돌려줬다고 표시했어요. 보낸 계좌로 들어왔는지 확인해 주세요.',
  },
}

/**
 * 서버에 적힌 상태를 받아 사본에 적습니다.
 *
 * 운영진이 확인했는지, 돌려줬는지는 **저쪽에서** 일어납니다. 여기서
 * 물어보지 않으면 이 기기 화면은 영원히 「입금 확인 중」 입니다.
 */
export async function syncTicket(showId: string): Promise<void> {
  const payer = getPayer(showId)
  if (!showId || !payer || onlyInMocks(showId)) return
  try {
    const data = await callEvents<{ reservations?: { eventId?: string; payState?: string }[] }>(
      'my-reservations',
      { name: payer.name, phone: payer.phone },
    )
    const mine = (data.reservations ?? []).find((r) => r.eventId === showId)
    if (!mine) return
    const next = mine.payState as PayState
    if (STATES.includes(next) && snapshot[showId] !== next) set(showId, next)
  } catch {
    // 못 물어봤으면 사본으로 돕니다 — 틀린 값을 새로 적지는 않습니다
  }
}

const STATES: PayState[] = ['waiting', 'reported', 'confirmed', 'entered', 'cancelled', 'refunded']

/**
 * 적어 둔 공연인가 — 서버에 없는 공연입니다.
 *
 * 데모의 티켓 다섯 장은 목에만 있습니다. 그걸 두고 서버에 물어보면 늘
 * 「그런 예매 없음」 이 오고, 화면은 이름을 다시 물어봅니다 — 몇 번
 * 적어도 없는 예매는 안 생깁니다. 그런 되돌이를 만들지 않으려고
 * 갈라 둡니다.
 */
function onlyInMocks(showId: string): boolean {
  // `ticketFor` 는 없을 때 null 을 줍니다 — undefined 와 견주면 늘 참이 됩니다
  return DEMO && ticketFor(showId) !== null
}

/** 데모 공연에서 돌아오는 답 — 이 기기에만 적혔다고 말해 줍니다 */
const LOCAL_ONLY = { ok: true, local: true } as const

/**
 * 올렸는지, 못 올렸는지, 아니면 누구 예매인지를 물어봐야 하는지.
 *
 * `local` 은 데모 공연에서만 옵니다 — 이 기기에만 적혔다는 뜻이고,
 * 화면이 그렇게 말해야 합니다.
 */
export type TicketResult =
  | { ok: true; local?: boolean }
  | { ok: false; need: 'payer' }
  | { ok: false; why: string }

/** 예매자가 한 말을 서버에 올리지 못한 까닭 */
export function ticketFailMessage(error: unknown): string {
  if (error instanceof NoServerError) {
    return '지금 연결이 안 돼서 아직 못 알렸어요. 연결되면 다시 눌러 주세요.'
  }
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'reservation_not_found') {
    return '그 이름과 번호로 예매한 기록이 없어요. 예매할 때 적은 이름과 번호가 맞는지 봐 주세요.'
  }
  if (code.startsWith('already_confirmed') || code.startsWith('already_entered')) {
    return '운영진이 이미 확인했어요. 티켓이 열렸는지 봐 주세요.'
  }
  if (code.startsWith('already_cancelled') || code.startsWith('already_refunded')) {
    return '취소한 예매예요. 공연 화면에서 새로 예매할 수 있어요.'
  }
  return '아직 못 알렸어요. 잠시 뒤 다시 눌러 주세요.'
}

export function useTicketState(showId: string) {
  const all = useSyncExternalStore(subscribe, get, get)
  const state = all[showId] ?? seed(showId)

  // 운영진이 확인했는지는 저쪽에서 일어납니다 — 들어올 때 한 번 물어봅니다
  useEffect(() => {
    void syncTicket(showId)
    // 은행 앱에 다녀오거나 알림을 누르고 돌아왔을 때도 묻습니다. 안 물으면
    // 운영진이 확인한 뒤에도 화면을 닫았다 열어야 QR 이 열립니다
    const again = () => {
      if (document.visibilityState === 'visible') void syncTicket(showId)
    }
    document.addEventListener('visibilitychange', again)
    return () => document.removeEventListener('visibilitychange', again)
  }, [showId])

  return {
    state,
    /** QR 과 입장 번호는 돈이 확인된 뒤에만 */
    canEnter: state === 'confirmed' || state === 'entered',
    copy: COPY[state],
    /**
     * 관객이 할 수 있는 말은 여기까지입니다.
     *
     * 서버에 올라가야 운영진 목록에 「입금 신고」 가 뜹니다. 못 올렸으면
     * **사본도 안 바꿉니다** — 혼자 「알렸음」 으로 바뀌면 운영진은 모르는
     * 채로 기다리는 사람이 생깁니다.
     */
    report: (who?: Payer) => reportPaid(showId, who),
    cancel: (who?: Payer) => cancelBooking(showId, who),
  }
}

/**
 * 「보냈어요」 를 서버에 올립니다.
 *
 * 누구 예매인지(`who`)를 받습니다. 없으면 기기에 적어 둔 것이나 로그인
 * 정보에서 찾고, 그것도 없으면 `need_payer` 로 돌려줍니다 — 화면이 그
 * 자리에서 이름과 번호를 물어봅니다.
 */
export async function reportPaid(
  showId: string,
  who?: Payer,
): Promise<TicketResult> {
  // 적어 둔 공연은 서버에 없습니다 — 물어보면 늘 없다고 합니다
  if (onlyInMocks(showId)) {
    set(showId, 'reported')
    return LOCAL_ONLY
  }
  const payer = who ?? getPayer(showId)
  if (!payer) return { ok: false, need: 'payer' }
  try {
    await callEvents('report-paid', { eventId: showId, name: payer.name, phone: payer.phone })
    savePayer(showId, payer)
    set(showId, 'reported')
    return { ok: true }
  } catch (e) {
    // 이름·번호가 틀렸으면 다시 물어봐야 합니다
    if (e instanceof JoinApiError && e.code === 'reservation_not_found') {
      return { ok: false, need: 'payer' }
    }
    return { ok: false, why: ticketFailMessage(e) }
  }
}

/** 예매를 취소합니다 — 자리가 풀리고, 보낸 돈이 있으면 환불 목록에 섭니다 */
export async function cancelBooking(showId: string, who?: Payer): Promise<TicketResult> {
  if (onlyInMocks(showId)) {
    set(showId, 'cancelled')
    return LOCAL_ONLY
  }
  const payer = who ?? getPayer(showId)
  if (!payer) return { ok: false, need: 'payer' }
  try {
    await callEvents('cancel', { eventId: showId, name: payer.name, phone: payer.phone })
    savePayer(showId, payer)
    set(showId, 'cancelled')
    return { ok: true }
  } catch (e) {
    if (e instanceof JoinApiError && e.code === 'reservation_not_found') {
      return { ok: false, need: 'payer' }
    }
    return { ok: false, why: ticketFailMessage(e) }
  }
}

/** 운영진 쪽 — 목록에서 여러 건을 다루느라 훅 밖에서도 읽고 씁니다 */
export function stateOf(showId: string): PayState {
  return snapshot[showId] ?? seed(showId)
}

export function useTicketStates() {
  const all = useSyncExternalStore(subscribe, get, get)
  return {
    all,
    stateOf: (showId: string) => all[showId] ?? seed(showId),
    confirm: (showId: string) => set(showId, 'confirmed'),
  }
}
