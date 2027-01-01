import { useEffect, useSyncExternalStore } from 'react'
import { callEvents, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import type { BankAccount } from '../pay/bankAccount.ts'
import { bookingNameOf, getSession } from '../auth/kakao.ts'
import { onCameBack } from '../cameBack.ts'
import { set as setTicketState, type PayState } from '../pay/ticketState.ts'

/**
 * 관객의 예매. **서버에 남습니다.**
 *
 * 한동안 예매가 기기에만 적혔습니다. 그래서 이렇게 됐습니다.
 *
 *   관객이 예매해도 → 운영진은 누가 왔는지 영영 모릅니다
 *   브라우저 기록을 지우면 → 티켓이 통째로 사라집니다
 *   폰을 바꾸면 → 어제 산 티켓을 찾을 길이 없습니다
 *
 * 서버 쪽 길은 처음부터 있었고 부르는 데가 없었습니다. 여기가 그 자리입니다.
 *
 * 기기에 베껴 두는 것은 그대로 둡니다 — 화면을 열자마자 그릴 것이 있어야
 * 티켓이 한 번 비었다가 차지 않습니다. **참은 서버 쪽입니다.** 그래서 서버가
 * 안 될 때 만든 사본에는 `pending` 을 세워 두고, 화면이 그걸 숨기지 않습니다.
 * 올라간 척하면 관객은 예매된 줄 알고 공연장에 옵니다.
 *
 * 신원은 **이름과 연락처**입니다 (서버 `handleMyReservations`·`handleCancel`).
 * 로그인 쪽지가 아닙니다 — 로그인 없이도 예매되는 길을 열어 두었기
 * 때문입니다. 그래서 예매할 때 적은 이름과 연락처를 들고 있다가 그걸로
 * 다시 찾습니다. 그 둘이 같으면 다른 기기에서도 같은 티켓이 보입니다.
 */

/** 서버가 돌려주는 예매 한 건 (`serializeReservation`) */
interface ServerReservation {
  id: string
  entryCode?: string
  eventId?: string
  eventTitle?: string
  clubId?: string
  clubName?: string
  name?: string
  phone?: string
  headcount?: number
  addons?: { id?: string; name?: string; price?: number; qty?: number }[]
  addonTotal?: number
  dueAddons?: { id?: string; qty?: number }[]
  addonDue?: number
  payState?: string
  autoPay?: string
  startsAt?: number | null
  createdAt?: number | null
}

export interface Reservation {
  /** 서버가 준 예매 번호. 아직 못 올린 사본은 `device:<공연>` 입니다 */
  id: string
  /**
   * 입장 코드 — 티켓의 QR 에 들어가는 값.
   *
   * 예매 번호에는 연락처가 들어 있어서 QR 에 넣을 수 없습니다. 찍으면
   * 누구든 읽습니다. 코드가 생기기 전에 들어온 예매에는 없고, 그런
   * 티켓은 입구에서 이름으로 찾습니다.
   */
  entryCode: string
  eventId: string
  eventTitle: string
  clubId: string
  clubName: string
  name: string
  phone: string
  headcount: number
  /** 함께 산 굿즈 · 음료 (예매할 때의 값) */
  addons?: { id: string; name: string; price: number; qty: number }[]
  /** 그 합계 — 티켓 값 × 매수에 더해 보낼 금액이 됩니다 */
  addonTotal?: number
  /**
   * 입금이 확인된 뒤에 더 담아 아직 값을 안 낸 것 — 품목별 개수와 그 합계.
   * 티켓의 입금 상태와 따로 받습니다 (서버 `add-goods`).
   */
  dueAddons?: { id: string; qty: number }[]
  addonDue?: number
  payState: PayState
  /** 공연 시각 (밀리초). 모르면 0 */
  startsAt: number
  createdAt: number
  /**
   * 입금이 들어오면 자동으로 확인되는 예매인지. 이름과 금액으로 맞추므로
   * 이럴 때만 「이 이름 그대로 보내 주세요」 를 보여 줍니다.
   */
  autoPay?: boolean
  /** 아직 서버에 안 올라간 기기 사본 — 화면에 그대로 적습니다 */
  pending?: boolean
  /** 서버가 거절한 까닭 (마감·매진 등). 사본을 지우기 전에 알려 줍니다 */
  failed?: string
}

/** 예매할 때 적은 이름과 연락처 — 이 둘이 티켓을 찾는 열쇠입니다 */
export interface Booker {
  name: string
  phone: string
}

const KEY = 'bandy.lightui.reservations'
const BOOKER_KEY = 'bandy.lightui.booker'

const PAY_STATES: PayState[] = ['waiting', 'reported', 'confirmed', 'entered', 'cancelled']

const digits = (phone: string) => String(phone ?? '').replace(/\D/g, '')

/** 서버에 못 걸었을 때 — 부르는 쪽이 기기 사본으로 물러납니다 */
export class BusyError extends Error {
  constructor() {
    super('busy')
    this.name = 'BusyError'
  }
}

function toPayState(value: unknown): PayState {
  return PAY_STATES.includes(value as PayState) ? (value as PayState) : 'waiting'
}

function fromServer(r: ServerReservation): Reservation {
  return {
    id: r.id,
    entryCode: r.entryCode ?? '',
    eventId: r.eventId || '',
    eventTitle: r.eventTitle || '',
    clubId: r.clubId || '',
    clubName: r.clubName || '',
    name: r.name || '',
    phone: digits(r.phone || ''),
    headcount: r.headcount && r.headcount > 0 ? r.headcount : 1,
    addons: (r.addons ?? []).map((a) => ({
      id: a.id ?? '',
      name: a.name ?? '',
      price: Number(a.price) || 0,
      qty: Number(a.qty) || 1,
    })),
    addonTotal: Number(r.addonTotal) || 0,
    dueAddons: (r.dueAddons ?? []).map((a) => ({ id: a.id ?? '', qty: Number(a.qty) || 0 })),
    addonDue: Number(r.addonDue) || 0,
    payState: toPayState(r.payState),
    autoPay: r.autoPay === 'pending',
    startsAt: r.startsAt || 0,
    createdAt: r.createdAt || 0,
  }
}

interface Snapshot {
  items: Reservation[]
  /** 서버에 못 물어봤습니다 — 지금 보이는 건 기기 사본뿐입니다 */
  offline: boolean
}

function read(): Reservation[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Reservation[]
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return []
}

let current: Snapshot = { items: read(), offline: false }
let snapshot = current
const listeners = new Set<() => void>()

function publish() {
  snapshot = current
  try {
    localStorage.setItem(KEY, JSON.stringify(current.items))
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

function put(next: Reservation) {
  current = {
    ...current,
    items: [...current.items.filter((r) => r.eventId !== next.eventId), next],
  }
  publish()
}

function drop(eventId: string) {
  current = { ...current, items: current.items.filter((r) => r.eventId !== eventId) }
  publish()
}

export function getBooker(): Booker | null {
  try {
    const raw = localStorage.getItem(BOOKER_KEY)
    if (raw) {
      const saved = JSON.parse(raw) as Booker
      if (saved?.name && digits(saved.phone).length >= 9) {
        return { name: saved.name.trim(), phone: digits(saved.phone) }
      }
    }
  } catch {
    /* 사생활 보호 모드 등 */
  }
  /**
   * 적어 둔 것이 없으면 로그인에서 가져옵니다. 로그인한 사람의 티켓이
   * 다른 기기에서도 보여야 하는데, 그 기기에는 예매할 때 적은 것이
   * 없습니다. 이름은 닉네임, 연락처는 예매할 때 저장해 둔 값입니다.
   */
  const me = getSession()
  const phone = digits(me?.phone ?? '')
  const name = bookingNameOf(me)
  if (name && phone.length >= 9) return { name, phone }
  return null
}

/*
  예매자 이름이 사람 이름처럼 보이는가.

  운영진은 이 이름으로 입금자를 찾고 입구에서 사람을 확인합니다. 「y」
  「이름 없음」 같은 예매가 들어오면 누구인지 알 길이 없습니다. 막는 것:
  - 한 글자 (y, 김)
  - 자리만 채우는 말 (이름 없음, 없음, 익명, 실명, test …)
  - 자음 · 모음만 (ㅇㅇ, ㅋㅋ)
  - 숫자 · 기호가 섞인 것
  한글 · 영문과 띄어쓰기, 가운뎃점 · 하이픈 · 아포스트로피는 됩니다
  (외국인 이름 「Kim Min-ji」 「O'Neil」). 서버(bandyCore.looksLikeRealName)와
  같은 규칙입니다.
*/
const NOT_NAMES = new Set(['밴디사용자', '이름없음', '이름미입력', '이름', '실명', '없음', '미입력', '익명', '무명', '모름', '비공개', '닉네임', '테스트', '관객', '예매자', '아무개', 'test', 'name', 'none', 'unknown', 'asdf', 'qwer'])

export function looksLikeRealName(name: string): boolean {
  const raw = name.trim()
  if (!raw || raw.length > 30) return false
  const compact = raw.replace(/\s/g, '').toLowerCase()
  if (NOT_NAMES.has(compact)) return false
  if (/^[ㄱ-ㅎㅏ-ㅣ]+$/.test(compact)) return false
  if (!/^[가-힣a-zA-Z][가-힣a-zA-Z .·'-]*$/.test(raw)) return false
  return compact.replace(/[.·'-]/g, '').length >= 2
}

/*
  학교 · 학과 이름처럼 보이는가. 목록에 없으면 직접 적게 했더니 「ㅇ」 한
  글자로 가입이 됐습니다. 두 글자 이상이고 낱자음 · 낱모음이 없어야 합니다.
  shortcut: 화면에서만 봅니다. 주소를 직접 불러 넣는 것까지 막으려면 서버 me-save 에도 같은 검사를 둡니다.
*/
export function looksLikeSchoolName(name: string): boolean {
  const compact = name.replace(/\s/g, '')
  return compact.length >= 2 && !/[ㄱ-ㅎㅏ-ㅣ]/.test(compact)
}

/** 닉네임 — 두 글자 이상, 카카오 기본값(「밴디 사용자」) · 자음만(「ㄹㅇㅇ」) 은 안 받습니다 */
export function looksLikeNickname(name: string | undefined): boolean {
  return nicknameProblem(name) === ''
}

/** 닉네임이 왜 안 되는지 — 되면 빈 글자 */
export function nicknameProblem(name: string | undefined): string {
  const compact = String(name || '').replace(/\s/g, '')
  if (!compact) return '닉네임을 입력해 주세요.'
  if (/^[ㄱ-ㅎㅏ-ㅣ]+$/.test(compact)) return '자음이나 모음만 있는 닉네임은 사용할 수 없습니다.'
  if (compact.length < 2) return '닉네임이 너무 짧습니다. 2자 이상 입력해 주세요.'
  if (compact === '밴디사용자') return '「밴디 사용자」는 기본 이름이라 사용할 수 없습니다. 다른 닉네임을 입력해 주세요.'
  return ''
}

/* 휴대폰 번호처럼 보이는가 — 010-0000-0000 · 010-1111-1111 · 010-1234-5678 같은 자리 채우기는 막습니다 (서버 bandyCore 와 같은 규칙) */
export function looksLikeRealPhone(phone: string): boolean {
  const d = phone.replace(/\D/g, '')
  if (!/^01[016789]\d{7,8}$/.test(d)) return false
  const rest = d.slice(3)
  return !/^(\d)\1+$/.test(rest) && !['12345678', '1234567', '87654321'].includes(rest)
}

export function saveBooker(who: Booker) {
  try {
    localStorage.setItem(
      BOOKER_KEY,
      JSON.stringify({ name: who.name.trim(), phone: digits(who.phone) }),
    )
  } catch {
    /* 저장이 막히면 이번 탭에서만 다시 묻습니다 */
  }
}

/** 같은 예매가 두 번 들어가지 않게 — 같은 공연·같은 연락처는 한 번만 보냅니다 */
const inFlight = new Set<string>()

interface ReserveInput {
  eventId: string
  name: string
  phone: string
  headcount: number
  /** 굿즈 · 음료 — 공연의 판매 목록 id 와 개수. 값은 서버가 정합니다 */
  addons?: { id: string; qty: number }[]
  /** 관객이 속한 동아리 — 교류로 들어온 관객인지 세는 데 씁니다 */
  sourceClubId?: string
  /** 서버에 못 올렸을 때 사본에 적어 둘 것 */
  eventTitle?: string
  startsAt?: number
}

/** 서버에만 보냅니다. 못 걸면 `NoServerError` 가 그대로 올라옵니다 */
async function sendReserve(input: ReserveInput): Promise<Reservation> {
  const phone = digits(input.phone)
  const name = input.name.trim()
  const key = `${input.eventId}|${phone}`
  if (inFlight.has(key)) throw new BusyError()
  inFlight.add(key)
  try {
    const data = await callEvents<{ reservation?: ServerReservation }>('reserve', {
      eventId: input.eventId,
      name,
      phone,
      headcount: input.headcount,
      ...(input.addons?.length ? { addons: input.addons } : {}),
      ...(input.sourceClubId ? { sourceClubId: input.sourceClubId } : {}),
    })
    if (!data.reservation) throw new JoinApiError('no_reservation')
    const saved = fromServer(data.reservation)
    put(saved)
    // 서버가 말한 상태를 기기 사본에도 옮겨 둡니다 — QR 은 이 값으로 열립니다
    setTicketState(saved.eventId, saved.payState)
    return saved
  } finally {
    inFlight.delete(key)
  }
}

/**
 * 예매 한 건. 서버가 받아 주면 그 예매 번호가 참이고, 서버에 못 걸면
 * 기기 사본을 두되 **아직 안 올라갔다는 것을 숨기지 않습니다.**
 */
export async function reserve(
  input: ReserveInput,
): Promise<{ at: 'server' | 'device'; reservation: Reservation }> {
  const phone = digits(input.phone)
  const name = input.name.trim()
  saveBooker({ name, phone })
  try {
    return { at: 'server', reservation: await sendReserve(input) }
  } catch (e) {
    if (!(e instanceof NoServerError)) throw e
    const copy: Reservation = {
      id: `device:${input.eventId}`,
      // 서버에 못 올린 예매에는 입장 코드가 없습니다 — QR 도 안 열립니다
      entryCode: '',
      eventId: input.eventId,
      eventTitle: input.eventTitle ?? '',
      clubId: '',
      clubName: '',
      name,
      phone,
      headcount: input.headcount,
      payState: 'waiting',
      startsAt: input.startsAt ?? 0,
      createdAt: Date.now(),
      pending: true,
    }
    put(copy)
    return { at: 'device', reservation: copy }
  }
}

/**
 * 예매한 뒤에 굿즈 · 음료만 더 담습니다.
 *
 * `addons` 는 담고 싶은 **전체 목록**입니다 (서버 `add-goods`). 서버가 받아 준
 * 뒤에만 기기 사본을 바꿉니다 — 재고와 돈이 걸려 있어 못 걸었을 때 적어 두지 않습니다.
 */
export async function addGoods(eventId: string, addons: { id: string; qty: number }[]): Promise<Reservation> {
  const r = snapshot.items.find((x) => x.eventId === eventId && !x.pending)
  if (!r) throw new JoinApiError('reservation_not_found')
  const data = await callEvents<{ reservation?: ServerReservation }>('add-goods', {
    eventId,
    phone: r.phone,
    addons,
  })
  if (!data.reservation) throw new JoinApiError('no_reservation')
  const saved = fromServer(data.reservation)
  put(saved)
  return saved
}

export function goodsFailMessage(error: unknown): string {
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'addon_sold_out') return '재고가 부족한 상품이 있습니다. 수량을 줄여 다시 시도해 주세요.'
  if (code === 'reservation_not_found') return '이 공연의 예매를 찾지 못했습니다. 예매하신 계정으로 로그인했는지 확인해 주세요.'
  if (code === 'login_required') return '로그인한 뒤에 추가 구매할 수 있습니다. 다시 로그인해 주세요.'
  if (code === 'rate_limited') return '요청이 너무 많습니다. 10분 뒤에 다시 해 주세요.'
  if (code.startsWith('not_selling') || code === 'event_closed') return '예매가 마감되어 굿즈 · 음료를 추가할 수 없습니다.'
  if (code.startsWith('already_')) return '취소한 예매에는 굿즈 · 음료를 추가할 수 없습니다.'
  return '추가 구매를 접수하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'
}

/**
 * 못 올린 사본을 다시 보냅니다.
 *
 * 서버의 예매는 **한 공연 · 한 연락처 = 한 예약** 이라(`reservationId`)
 * 같은 것을 두 번 보내도 두 건이 되지 않습니다. 그래서 다시 보내는 것이
 * 안전합니다.
 */
export async function pushPending(): Promise<void> {
  const waiting = snapshot.items.filter((r) => r.pending && !r.failed)
  for (const r of waiting) {
    try {
      await sendReserve({
        eventId: r.eventId,
        name: r.name,
        phone: r.phone,
        headcount: r.headcount,
        eventTitle: r.eventTitle,
        startsAt: r.startsAt,
      })
    } catch (e) {
      if (e instanceof NoServerError || e instanceof BusyError) return
      // 서버가 거절했습니다 (마감·매진 등). 올라간 척하지 않고 까닭을 남깁니다
      put({ ...r, failed: e instanceof JoinApiError ? e.code : 'server_error' })
    }
  }
}

/** 올라가지 못한 사본을 관객이 치웁니다 — 서버에는 없는 예매입니다 */
export function forgetPending(eventId: string) {
  const r = snapshot.items.find((x) => x.eventId === eventId)
  if (!r?.pending) return
  drop(eventId)
  setTicketState(eventId, 'cancelled')
}

let loadedFor = ''

/**
 * 내 예매를 서버에서 받아 옵니다 — 어느 기기에서든 같은 티켓이 보이게.
 */
export async function loadMyReservations(force = false) {
  const who = getBooker()
  if (!who) return
  const key = `${who.name}|${who.phone}`
  if (loadedFor === key && !force) return
  try {
    const data = await callEvents<{ reservations?: ServerReservation[] }>('my-reservations', {
      name: who.name,
      phone: who.phone,
    })
    const mine = (data.reservations ?? []).map(fromServer)
    const onServer = new Set(mine.map((r) => r.eventId))
    current = {
      items: [
        // 다른 신원으로 적어 둔 사본은 그대로 둡니다 (기기를 같이 쓰는 경우)
        ...current.items.filter((r) => r.phone !== who.phone && !r.pending),
        // 아직 서버에 없는 사본은 남겨 둡니다 — 지우면 「예매한 적 없음」 이 됩니다
        ...current.items.filter((r) => r.pending && !onServer.has(r.eventId)),
        ...mine,
      ],
      offline: false,
    }
    loadedFor = key
    publish()
    mine.forEach((r) => setTicketState(r.eventId, r.payState))
    void pushPending()
  } catch (e) {
    if (e instanceof NoServerError) {
      current = { ...current, offline: true }
      publish()
      return
    }
    console.warn('[reservations] 조회 실패', e)
  }
}

// 입금 확인 · 입장 처리는 운영진 쪽에서 바뀝니다. 앱으로 돌아오면 다시 받습니다
onCameBack(() => void loadMyReservations(true))

/**
 * 예매 취소.
 *
 * 서버가 받아 준 뒤에만 취소로 적습니다. 못 걸었는데 취소로 적어 두면
 * 관객은 취소된 줄 알고, 서버에는 자리가 그대로 잡혀 있습니다.
 */
/** 돈을 냈거나 냈다고 알린 예매 — 취소하면 돌려받을 돈이 있을 수 있습니다 */
export const mayOweRefund = (r: Reservation | null) => r?.payState === 'reported' || r?.payState === 'confirmed'

export async function cancelReservation(eventId: string, refundAccount?: BankAccount): Promise<void> {
  const r = snapshot.items.find((x) => x.eventId === eventId)
  if (!r) throw new JoinApiError('reservation_not_found')
  if (r.pending) {
    // 서버에 올라간 적이 없으니 취소할 것도 없습니다. 사본만 치웁니다
    forgetPending(eventId)
    return
  }
  // 환불 계좌는 서버로만 보냅니다 — 이 기기에는 적어 두지 않습니다
  await callEvents('cancel', { eventId, name: r.name, phone: r.phone, ...(refundAccount ? { refundAccount } : {}) })
  put({ ...r, payState: 'cancelled' })
  setTicketState(eventId, 'cancelled')
}

/**
 * 취소할 수 없는 때. **화면에 미리 적어 두고**, 막혔으면 그 자리에서 까닭을
 * 말합니다 — 「문의해 주세요」 로 넘길 창구가 밴디에는 없습니다.
 */
export const CANCEL_RULES = [
  // 한 줄에 한 문장 — 두 문장을 붙이면 휴대폰 폭에서 말 중간에 줄이 바뀝니다
  '입장 처리 전이면 언제든 직접 취소할 수 있습니다.',
  '취소하면 좌석이 바로 반환됩니다.',
  '다시 예매하려면 남은 좌석이 있어야 합니다.',
  /*
    환불 금액 · 기한은 적지 않습니다. 전에는 「공연 3일 전까지 전액 환불」 이라고 적혀
    있었는데, 누구도 정한 적 없는 기준이었습니다. 돈은 동아리 계좌로 들어가고 환불도
    동아리가 직접 이체합니다 (`club-mark-refunded`) — 밴디가 약속할 수 있는 것이 아닙니다.
  */
  '입금한 뒤 취소하면 환불은 공연을 연 동아리가 직접 보내 드립니다.',
  '환불 기준은 공연을 연 동아리가 정합니다.',
]

export function cancelBlock(r: Reservation | null): string | null {
  if (!r) return '이 공연의 예매를 찾지 못했습니다. 내 티켓에서 다시 찾아보세요.'
  if (r.payState === 'cancelled') return '이미 취소한 예매입니다.'
  if (r.payState === 'entered') {
    return '이미 입장한 티켓은 취소할 수 없습니다.'
  }
  return null
}

export function reserveFailMessage(error: unknown): string {
  if (error instanceof BusyError) return '예매를 접수하고 있습니다. 잠시만 기다려 주세요.'
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'reservation_exists') return '이 연락처로 다른 이름의 예매가 이미 있습니다. 처음 예매하신 이름으로 다시 시도해 주세요.'
  if (code === 'paid_locked') return '입금이 확인된 예매는 매수나 굿즈를 바꿀 수 없습니다. 더 필요하시면 운영진에게 문의해 주세요.'
  if (code === 'addon_sold_out') return '선택한 굿즈 · 음료 중 품절된 상품이 있습니다. 제외하고 다시 예매해 주세요.'
  if (code === 'sold_out') return '남은 좌석이 부족합니다. 매수를 줄이거나 다른 공연을 선택해 주세요.'
  if (code === 'not_selling_draft') return '아직 예매를 열지 않은 공연입니다.'
  if (code === 'not_selling_gathering') return '아직 공연팀을 모으는 중이라 예매를 받지 않습니다.'
  if (code === 'not_selling_closed' || code === 'event_closed') return '예매가 마감된 공연입니다.'
  if (code === 'not_selling_today' || code === 'not_selling_done') {
    return '예매가 끝난 공연입니다. 현장 입장은 공연장에서 확인해 주세요.'
  }
  if (code === 'event_not_found') return '그 공연을 찾지 못했습니다. 주소가 바뀌었을 수 있습니다.'
  if (code === 'rate_limited') return '요청이 너무 많습니다. 10분 뒤에 다시 해 주세요.'
  if (code === 'invalid_payload') return '이름과 연락처를 다시 확인해 주세요.'
  if (code === 'invalid_name') return '예매하시는 분의 실명을 입력해 주세요. 한 글자나 「이름 없음」 같은 이름으로는 예매할 수 없습니다.'
  if (code === 'invalid_real_name') return '실명을 입력해 주세요. 한 글자나 「이름 없음」 같은 이름으로는 예매할 수 없습니다.'
  if (code === 'invalid_phone') return '연락처를 정확히 입력해 주세요. 입장 확인과 안내 문자에 쓰입니다.'
  if (code === 'login_required') return '로그인한 뒤에 예매할 수 있습니다. 다시 로그인해 주세요.'
  if (code === 'real_name_required') return '예매는 실명으로만 받습니다. 마이 › 프로필에서 실명을 입력해 주세요.'
  return '예매를 접수하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
}

export function cancelFailMessage(error: unknown): string {
  if (error instanceof NoServerError) {
    return '서버에 연결하지 못해 취소하지 못했습니다. 인터넷을 확인하고 다시 눌러 주세요.'
  }
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'reservation_not_found') {
    return '그 예매를 찾지 못했습니다. 이름이나 연락처가 예매할 때와 다를 수 있습니다.'
  }
  if (code === 'invalid_refund_account') return '환불 계좌를 다시 확인해 주세요. 계좌번호는 숫자와 - 만 입력할 수 있습니다.'
  return '취소하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
}

/** 서버가 거절한 사본 — 왜 안 들어갔는지 그 자리에서 말합니다 */
export function pendingFailMessage(r: Reservation): string {
  return reserveFailMessage(new JoinApiError(r.failed ?? 'server_error'))
}

/**
 * 지금 보고 있는 사람의 예매만 고릅니다.
 *
 * 한 기기로 둘이 예매할 수 있습니다 (친구 폰을 빌리는 일). 베껴 둔 것을
 * 그대로 그리면 **남의 이름과 매수가 내 티켓에 뜹니다.** 신원은 서버와
 * 같은 기준으로 봅니다 — 이름과 연락처 둘 다.
 */
function onlyMine(items: Reservation[]): Reservation[] {
  const who = getBooker()
  if (!who) return []
  return items.filter((r) => r.phone === who.phone && r.name === who.name)
}

export function useMyReservations() {
  const all = useSyncExternalStore(subscribe, get, get)
  useEffect(() => {
    void loadMyReservations()
  }, [])
  return {
    items: onlyMine(all.items),
    offline: all.offline,
    reload: () => loadMyReservations(true),
  }
}

/** 이 공연의 내 예매 하나 */
export function useReservation(eventId: string) {
  const all = useSyncExternalStore(subscribe, get, get)
  useEffect(() => {
    void loadMyReservations()
  }, [])
  return {
    reservation: onlyMine(all.items).find((r) => r.eventId === eventId) ?? null,
    offline: all.offline,
  }
}
