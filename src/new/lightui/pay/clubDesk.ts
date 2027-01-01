import { useEffect, useRef, useSyncExternalStore } from 'react'
import { callEvents, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { getMembership, useMembership } from '../auth/membership.ts'
import { remember, usePending, type Pending } from '../local/outbox.ts'
import { fetchClubReservations } from '../tickets/clubReservations.ts'
import { cacheStages } from '../shows/stage.ts'
import type { PayState } from './ticketState.ts'

/**
 * 운영진이 보는 예매 — 입금 확인과 입장 처리가 여기서 서버로 갑니다.
 *
 * 둘 다 `useState` 였습니다. 그래서 공연 당일 입장시킨 기록이 화면 한 번
 * 나가면 전부 날아갔고, 입금 확인은 눌러도 예매자 티켓이 안 열렸습니다.
 * **한 일이 남지 않으면 안 한 것과 같습니다.**
 *
 * 참은 서버입니다(`/api/club-events`). 기기에 들고 있는 것은 화면을 빨리
 * 그리기 위한 사본이고, 아직 못 올린 일은 사본이 아니라 **빚**이라서
 * 따로 셉니다 (`local/outbox.ts`).
 *
 * 되돌리는 길이 세 가지 모두에 있습니다 — 입금 확인, 입장, 환불 표시.
 * 돈과 입구가 걸린 자리라 잘못 누를 수 있고, 한쪽만 있는 길은 잘못
 * 누른 사람을 가둡니다.
 */

/**
 * 예매 한 줄.
 *
 * **연락처는 안 들고 있습니다.** 서버는 같이 주지만(운영진이니까) 이
 * 화면들은 이름과 매수만 그립니다. 안 쓰는 값을 기기에 베껴 두면,
 * 공연 하나가 끝날 때마다 예매자 전화번호가 폰에 쌓입니다.
 */
export interface DeskRow {
  id: string
  /** 입장 코드 — 관객 티켓의 QR 에 든 값. 입구에서 이걸로 줄을 찾습니다 */
  entryCode: string
  eventId: string
  eventTitle: string
  name: string
  /** 전화번호 끝 네 자리 — 같은 이름이 둘일 때 입구에서 가릅니다. 번호 전체는 기기에 두지 않습니다 */
  phoneTail?: string
  headcount: number
  /** 함께 산 굿즈 · 음료 값의 합 — 받을 금액은 티켓 값 × 매수 + 이것입니다 */
  addonTotal: number
  /**
   * 입금 확인 뒤에 더 담아 아직 값을 안 받은 굿즈 · 음료의 합 (addonTotal 안에 들어 있습니다).
   * 티켓 값과 따로 확인합니다 — `confirmAddon`.
   */
  addonDue: number
  /** 그 품목들 — 「핀뱃지 2개, 키링 1개」 */
  dueText: string
  /** 산 굿즈 · 음료 전부 — 입구에서 건네줄 것 */
  goodsText: string
  payState: PayState
  /** 운영진이 입금을 확인한 시각 — 환불할 돈이 있는지가 이걸로 갈립니다 */
  paidAt: number | null
  /** 입금이 맞아서 자동으로 확인된 예매 */
  paidAuto?: boolean
  /**
   * 입금 자동 확인이 어디까지 왔는지 — 서버의 `autoPay` 그대로.
   * 빈 글자면 이 예매는 운영진이 눌러 확인합니다.
   */
  autoPay?: string
  refundedAt: number | null
  /** 취소하며 적은 환불 계좌. 기기에는 적어 두지 않습니다 — 볼 때마다 서버에서 받습니다 */
  refundAccount?: { name: string; account: string; holder: string } | null
  startsAt: number | null
  createdAt: number | null
  attendedAt: number | null
  /** 아직 서버에 못 올린 줄 — 올라간 척하지 않으려고 들고 있습니다 */
  pending?: boolean
  /** 못 올린 일을 적어 둔 시각 */
  pendingAt?: number
}

export interface DeskShow {
  id: string
  title: string
  startsAt: number | null
  venueName: string
  price: number
  capacity: number
  stage: string
}

interface ServerReservation {
  id: string
  entryCode?: string
  eventId?: string
  eventTitle?: string
  name?: string
  phone?: string
  phoneTail?: string
  headcount?: number
  addonTotal?: number
  addons?: { name?: string; qty?: number }[]
  dueAddons?: { name?: string; qty?: number }[]
  addonDue?: number
  payState?: string
  paidAt?: number | null
  paidBy?: string
  autoPay?: string
  refundedAt?: number | null
  refundAccount?: { name: string; account: string; holder: string } | null
  startsAt?: number | null
  createdAt?: number | null
  attendedAt?: number | null
}

interface ServerEvent {
  id: string
  title?: string
  startsAt?: number | null
  venueName?: string
  price?: number
  capacity?: number
  stage?: string
}

type Load = 'idle' | 'loading' | 'ready' | 'offline' | 'refused'

interface Desk {
  clubId: string
  rows: DeskRow[]
  shows: DeskShow[]
  load: Load
  /** 서버가 거절했을 때의 까닭 */
  why: string
}

const EMPTY: Desk = { clubId: '', rows: [], shows: [], load: 'idle', why: '' }

const KEY = 'bandy.lightui.clubDesk'
const listeners = new Set<() => void>()

function read(): Desk {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...EMPTY, ...(JSON.parse(raw) as Desk), load: 'idle' }
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return EMPTY
}

let current = read()
let snapshot = current

function publish() {
  snapshot = current
  try {
    // 베껴 두는 것은 목록뿐입니다 — 상태는 들어올 때마다 다시 봅니다
    localStorage.setItem(
      KEY,
      // 남의 계좌번호는 기기에 남기지 않습니다
      JSON.stringify({ clubId: current.clubId, rows: current.rows.map((r) => ({ ...r, refundAccount: null })), shows: current.shows }),
    )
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

function toPayState(value: string | undefined): PayState {
  const states: PayState[] = ['waiting', 'reported', 'confirmed', 'entered', 'cancelled', 'refunded']
  return states.includes(value as PayState) ? (value as PayState) : 'waiting'
}

function fromServer(r: ServerReservation): DeskRow {
  return {
    id: r.id,
    entryCode: r.entryCode || '',
    eventId: r.eventId || '',
    eventTitle: r.eventTitle || '',
    name: r.name || '',
    phoneTail: String(r.phoneTail || r.phone || '').replace(/\D/g, '').slice(-4),
    headcount: r.headcount ?? 1,
    addonTotal: Number(r.addonTotal) || 0,
    addonDue: Number(r.addonDue) || 0,
    dueText: (r.dueAddons ?? []).map((a) => `${a.name ?? ''} ${a.qty ?? 1}개`).join(', '),
    goodsText: (r.addons ?? []).map((a) => `${a.name ?? ''} ${a.qty ?? 1}개`).join(', '),
    payState: toPayState(r.payState),
    paidAt: r.paidAt ?? null,
    paidAuto: r.paidBy === 'auto',
    autoPay: r.autoPay || '',
    refundedAt: r.refundedAt ?? null,
    refundAccount: r.refundAccount ?? null,
    startsAt: r.startsAt ?? null,
    createdAt: r.createdAt ?? null,
    attendedAt: r.attendedAt ?? null,
  }
}

function myClubId() {
  return getMembership()?.clubId ?? ''
}

let loadingFor = ''

/**
 * 우리 동아리 예매와 공연을 받아 옵니다.
 *
 * 공연까지 같이 받는 까닭은 **금액**입니다. 예매 한 줄에는 매수만 있고
 * 티켓값은 공연 문서에 있습니다. 적어 둔 금액을 그리면 값을 고친 뒤에
 * 입금 관리가 영원히 옛 금액으로 돈을 받습니다.
 */
export async function loadDesk(force = false): Promise<void> {
  const clubId = myClubId()
  if (!clubId) return
  if (loadingFor === clubId && !force) return
  loadingFor = clubId

  if (current.clubId !== clubId) {
    // 동아리가 바뀌었으면 남의 예매를 그리고 있을 수는 없습니다
    current = { ...EMPTY, clubId, load: 'loading' }
  } else {
    current = { ...current, load: 'loading', why: '' }
  }
  publish()

  try {
    const [res, events] = await Promise.all([
      fetchClubReservations<{ reservations?: ServerReservation[] }>(clubId, true),
      callEvents<{ events?: ServerEvent[] }>('list', { clubId, includePast: true }),
    ])
    const shows = (events.events ?? []).map((e) => ({
      id: e.id,
      title: e.title || '',
      startsAt: e.startsAt ?? null,
      venueName: e.venueName || '',
      price: e.price ?? 0,
      capacity: e.capacity ?? 0,
      stage: e.stage || 'selling',
    }))
    current = {
      clubId,
      rows: (res.reservations ?? []).map(fromServer),
      shows,
      load: 'ready',
      why: '',
    }
    // 단계도 같은 응답에 있습니다 — 공연마다 또 물어볼 일이 없습니다
    cacheStages(shows.map((s) => ({ id: s.id, stage: s.stage })))
    publish()
  } catch (e) {
    loadingFor = ''
    if (e instanceof NoServerError) {
      // 베껴 둔 목록은 그대로 그립니다. 다만 지금 것이 아니라고 말합니다.
      current = { ...current, clubId, load: 'offline', why: '' }
    } else {
      current = {
        ...current,
        clubId,
        load: 'refused',
        why: e instanceof JoinApiError ? e.code : 'server_error',
      }
    }
    publish()
  }
}

/** 서버가 돌려준 한 줄로 갈아 끼웁니다 */
function put(row: DeskRow) {
  current = { ...current, rows: current.rows.map((r) => (r.id === row.id ? row : r)) }
  publish()
}

type Act = 'mark-attended' | 'club-confirm-paid' | 'club-mark-refunded'

/**
 * 한 줄을 서버에 올립니다.
 *
 * 올라가면 서버가 돌려준 줄로 갈아 끼웁니다. **끊겨 있으면 적어 두고**
 * (`outbox`) 돌아옵니다 — 그 줄은 화면에서 「아직 안 올라감」 으로
 * 보입니다. 거절당하면 까닭을 그대로 올려 보냅니다. 부르는 쪽이 그
 * 자리에서 사람 말로 바꿔 말해야 합니다.
 */
async function send(action: Act, reservationId: string, extra: Record<string, unknown>) {
  const clubId = myClubId()
  if (!clubId) throw new JoinApiError('no_club')
  const body = { clubId, reservationId, ...extra }
  try {
    const data = await callEvents<{ reservation?: ServerReservation }>(action, body)
    if (data.reservation) put(fromServer(data.reservation))
  } catch (e) {
    if (e instanceof NoServerError) {
      remember(action, body, `${action}:${reservationId}`)
      return
    }
    throw e
  }
}

interface FeedEntry {
  code?: string
  attended?: boolean
  at?: number
  goods?: string
  due?: number
}

const FEED_MS = 4000
let feedSeen = 0

/**
 * 다른 기기에서 처리한 입장을 받아 옵니다 — 입구 아이패드에서 찍으면 운영진
 * 컴퓨터에도 몇 초 안에 표시됩니다.
 *
 * 명단을 통째로 다시 받지 않습니다. 서버가 적어 둔 최근 입장 몇 건만 읽어
 * 들고 있는 명단에 반영합니다. 명단에 없는 코드(방금 한 예매)가 오면 그때만
 * 명단을 다시 받습니다.
 */
async function pullEntryFeed() {
  const clubId = myClubId()
  if (!clubId || current.clubId !== clubId || current.load === 'loading') return
  const data = await callEvents<{ feed?: FeedEntry[] }>('club-entry-feed', { clubId })
  const fresh = (data.feed ?? []).filter((e) => typeof e.at === 'number' && e.at > feedSeen)
  if (fresh.length === 0 || current.clubId !== clubId) return
  let unknown = false
  let rows = current.rows
  for (const e of fresh) {
    const at = e.at as number
    feedSeen = at
    if (!rows.some((r) => r.entryCode !== '' && r.entryCode === e.code)) {
      unknown = true
      continue
    }
    rows = rows.map((r) => {
      if (r.entryCode === '' || r.entryCode !== e.code) return r
      if (e.attended === false) {
        return r.payState === 'entered' ? { ...r, payState: 'confirmed' as PayState, attendedAt: null } : r
      }
      return {
        ...r,
        payState: 'entered' as PayState,
        attendedAt: at,
        goodsText: e.goods ?? r.goodsText,
        addonDue: e.due ?? r.addonDue,
      }
    })
  }
  current = { ...current, rows }
  publish()
  if (unknown) void loadDesk(true)
}

/** 입장 관리 화면이 켜 두는 동안 최근 입장을 몇 초마다 받습니다. 화면이 가려져 있으면 쉽니다 */
export function useEntryFeed(on: boolean) {
  useEffect(() => {
    if (!on) return
    const tick = () => {
      // 끊겨 있으면 다음 차례에 다시 받습니다
      if (document.visibilityState === 'visible') void pullEntryFeed().catch(() => {})
    }
    // 가려져 있던 동안의 것은 최근 몇 건을 넘었을 수 있습니다 — 명단을 다시 받습니다
    const back = () => {
      if (document.visibilityState === 'visible') void loadDesk(true)
    }
    const id = window.setInterval(tick, FEED_MS)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', back)
    }
  }, [on])
}

/** 통장을 보고 확인합니다. `paid: false` 로 물릴 수 있습니다 */
export function confirmPaid(reservationId: string, paid = true) {
  return send('club-confirm-paid', reservationId, { paid })
}

/**
 * 추가 구매분의 입금을 확인합니다 — 티켓의 입금 상태는 그대로 둡니다.
 * 끊겨 있을 때 적어 두지 않습니다. 적어 두는 줄(`overlay`)은 티켓 상태를 바꿔 보여 주는 것이라 여기에 맞지 않습니다.
 */
export async function confirmAddon(reservationId: string) {
  const clubId = myClubId()
  if (!clubId) throw new JoinApiError('no_club')
  const data = await callEvents<{ reservation?: ServerReservation }>('club-confirm-paid', {
    clubId,
    reservationId,
    addon: true,
  })
  if (data.reservation) put(fromServer(data.reservation))
}

/** 돌려줬다고 표시합니다. 밴디가 돈을 보내는 것은 아닙니다 */
export function markRefunded(reservationId: string, refunded = true) {
  return send('club-mark-refunded', reservationId, { refunded })
}

/**
 * 입장시킵니다. `attended: false` 로 물릴 수 있습니다.
 *
 * **기기에 먼저 적습니다.** 다른 둘과 달리 서버 대답을 기다리지 않습니다 —
 * 공연장 와이파이는 끊기기만 하는 게 아니라 **느립니다.** 서른 초 동안
 * 돌고 있으면 입구에 선 사람은 처리가 안 된 줄 알고 한 번 더 누릅니다.
 *
 * 적어 두면 그 줄은 그 자리에서 「입장」 으로 보이고, 올라갈 때까지
 * 「아직 안 올라감 N건」 에 같이 셉니다. 올라간 척은 하지 않습니다.
 */
export function markAttended(reservationId: string, attended = true) {
  const clubId = myClubId()
  if (!clubId) return
  remember(
    'mark-attended',
    { clubId, reservationId, attended },
    `mark-attended:${reservationId}`,
  )
}

/** 못 올린 일을 줄에 얹습니다 — 올라간 척하지 않으려고 */
function overlay(rows: DeskRow[], pending: Pending[]): DeskRow[] {
  if (pending.length === 0) return rows
  return rows.map((row) => {
    const p = pending.find((x) => x.body.reservationId === row.id)
    if (!p) return row
    const state =
      p.action === 'mark-attended'
        ? p.body.attended === false
          ? 'confirmed'
          : 'entered'
        : p.action === 'club-confirm-paid'
          ? p.body.paid === false
            ? 'reported'
            : 'confirmed'
          : p.body.refunded === false
            ? 'cancelled'
            : 'refunded'
    return { ...row, payState: state as PayState, pending: true, pendingAt: p.at }
  })
}

/** 서버가 거절한 까닭을 사람 말로 — 그 자리에서 무엇을 하면 되는지까지 */
export function deskFailMessage(error: unknown): string {
  const code =
    typeof error === 'string' ? error : error instanceof JoinApiError ? error.code : ''
  if (code.startsWith('not_confirmed')) {
    return '입금 확인 전입니다. 입금 관리에서 확인하면 입장 처리할 수 있습니다.'
  }
  if (code.startsWith('not_cancelled')) {
    return '취소하지 않은 예매입니다. 예매자가 취소한 뒤에 환불 표시를 할 수 있습니다.'
  }
  if (code === 'never_paid') return '입금된 금액이 없어 환불할 금액이 없습니다.'
  if (code === 'already_cancelled') return '취소한 예매라 입금 확인을 할 수 없습니다.'
  if (code === 'not_a_manager') return '운영진만 할 수 있습니다. 운영진에게 요청해 주세요.'
  if (code === 'forbidden') return '우리 동아리 예매가 아닙니다.'
  if (code === 'reservation_not_found') {
    return '그 예매를 찾을 수 없습니다. 새로고침한 뒤 다시 확인해 주세요.'
  }
  if (code === 'no_club') return '동아리에 가입해야 이용할 수 있습니다.'
  if (code === 'club_not_found') {
    return '서버에서 우리 동아리를 찾지 못했습니다. 로그아웃했다가 다시 로그인해 주세요.'
  }
  return '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
}

/** 오늘인가 — 공연 당일 화면이 오늘 공연만 보게 */
export function isToday(ms: number | null): boolean {
  if (!ms) return false
  const a = new Date(ms)
  const b = new Date()
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  )
}

/**
 * 운영진 화면이 쓰는 훅.
 *
 * 못 올린 일이 다 올라가면 목록을 다시 받습니다 — 그래야 서버가 적은
 * 시각(입장 시각 같은 것)이 화면에 들어옵니다.
 */
export function useDesk() {
  const desk = useSyncExternalStore(subscribe, get, get)
  const { membership } = useMembership()
  const clubId = membership?.clubId ?? ''
  const { waiting, refused } = usePending()

  useEffect(() => {
    void loadDesk()
  }, [clubId])

  /**
   * 못 올린 일이 다 올라간 순간 한 번만 다시 받습니다. 그래야 서버가
   * 적은 입장 시각이 화면에 들어옵니다 — 들어올 때마다 받으면 공연장
   * 한 칸짜리 연결로 같은 목록을 계속 긁습니다.
   */
  const waitingCount = waiting.length
  const had = useRef(0)
  useEffect(() => {
    if (had.current > 0 && waitingCount === 0) void loadDesk(true)
    had.current = waitingCount
  }, [waitingCount])

  return {
    rows: overlay(desk.clubId === clubId ? desk.rows : [], waiting),
    shows: desk.clubId === clubId ? desk.shows : [],
    load: desk.load,
    why: desk.why,
    /** 아직 못 올린 건수 — 화면에 그대로 보여 줍니다 */
    waiting,
    refused,
    reload: () => void loadDesk(true),
  }
}
