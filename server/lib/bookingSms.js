/* global process, Buffer */

import crypto from 'node:crypto'
import { getAdminDb } from './firebaseAdmin.js'
import { getBearerToken } from './adminToken.js'
import { checkRateLimit, recordRateLimitFailure, getClientIp } from './rateLimit.js'
import { smsConfigured, sendSms, sendSmsMany, fitSms, digitsOf, looksLikeMobile } from './sms.js'
import {
  CLUBS_COLLECTION,
  CLUB_EVENTS_COLLECTION,
  EVENT_RESERVATIONS_COLLECTION,
  normalizeBank,
  normalizeCount,
  normalizePayState,
  normalizeStage,
  toMillis,
} from './bandyCore.js'

/**
 * 예매자에게 가는 알림 문자.
 *
 * 카카오 알림톡은 사업자등록증이 있어야 쓸 수 있어서, 그때까지는 문자로
 * 보냅니다. 문자는 다섯 가지입니다.
 *
 *   예매 접수      새로 예매했을 때 (매수만 고친 것은 아님)
 *   입금 확인      운영진이 통장을 보고 확인했을 때
 *   예매 취소      예매자가 취소했을 때
 *   일정 변경      운영진이 공연 날짜 · 시각 · 공연장을 바꿨을 때
 *   하루 전        공연 전날 오전 (정해진 시각에 도는 작업)
 *
 * 「공연 취소」 는 없습니다. 앱에 공연을 취소하는 동작이 없습니다 —
 * 예매가 있는 공연은 지우기가 막혀 있습니다.
 *
 * **문자는 곁가지입니다.** 여기 있는 함수는 어느 것도 던지지 않습니다.
 * 문자가 안 나갔다고 예매나 입금 확인이 실패가 되면 안 됩니다. 설정
 * (`SOLAPI_*`)이 없으면 데이터베이스도 건드리지 않고 그냥 돌아옵니다.
 *
 * **보내는 번호는 운영자 개인 휴대폰 번호입니다.** 그리고 예매는 로그인
 * 없이도 되고, 적어 낸 전화번호는 확인된 값이 아닙니다. 그래서 막아 두지
 * 않으면 이 길은 「남의 번호로 문자를 뿌리는 길」 이 됩니다. 막는 자리는
 * 아래 「남용 막기」 에 모아 두었습니다.
 */

const TICKETS_URL = 'hibandy.com/ui/tickets'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const KST_OFFSET_MS = 9 * HOUR_MS

/* ───────────────────────── 문안 ───────────────────────── */

/**
 * 문자에 넣기 전에 글을 다듬습니다.
 *
 * 공연 제목 · 공연장 · 동아리 이름은 운영진이 적는 값이고, 동아리 등록은
 * 누구나 그 자리에서 됩니다. 제목에 주소를 적어 두고 남의 번호로 예매하면
 * 그 주소가 운영자 번호로 보낸 문자에 실려 갑니다. 그래서 주소가 눌리는
 * 링크로 읽히지 않게 풉니다 — 「http://」 는 지우고, 글자 사이의 점은
 * 가운뎃점으로 바꿉니다. 「Vol.2」 나 문장 끝의 점은 그대로입니다.
 *
 * 줄바꿈도 한 칸으로 폅니다. 제목에 줄바꿈이 들어오면 문자의 둘째 줄을
 * 마음대로 적을 수 있습니다.
 */
function plain(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/https?:\/\//gi, '')
    .replace(/(?<=[^\s.])\.(?=\p{L})/gu, '·')
    .trim()
}

const titleOf = (value) => plain(value) || '공연'

/** 한국 시간으로 본 날짜와 시각. 서버는 UTC 로 돕니다. */
function kstParts(ms) {
  const d = new Date(ms + KST_OFFSET_MS)
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  }
}

const two = (n) => String(n).padStart(2, '0')
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

/** 「19:00」 */
export function kstTime(ms) {
  const p = kstParts(ms)
  return `${two(p.hour)}:${two(p.minute)}`
}

/** 「12.24 (목) 19:00」 */
export function kstDateTime(ms) {
  const p = kstParts(ms)
  return `${two(p.month)}.${two(p.day)} (${WEEKDAYS[p.weekday]}) ${kstTime(ms)}`
}

/** 「2026-12-24」 — 공연이 한국 날짜로 며칠인지 */
export function kstDay(ms) {
  const p = kstParts(ms)
  return `${p.year}-${two(p.month)}-${two(p.day)}`
}

/** 줄 끝에 붙는 칸이 비었으면 빈칸도 남기지 않습니다 */
const joinWords = (...words) => words.filter(Boolean).join(' ')

/**
 * 예매 접수.
 *
 * 돈을 받는 공연이고 동아리가 계좌를 적어 두었으면 계좌와 금액을 같이
 * 보냅니다. 무료 공연이거나 계좌가 아직 없으면 티켓 주소만 보냅니다 —
 * 보낼 곳 없이 「입금해 주세요」 라고 하면 예매자가 할 수 있는 일이 없습니다.
 */
export function receiptText({ title, bank, amount }) {
  const account = normalizeBank(bank)
  const won = normalizeCount(amount, { max: 100000000, fallback: 0 })
  if (account && won > 0) {
    const bankLine = `${plain(account.name)} ${account.account} ${plain(account.holder)}`
    return fitSms(
      titleOf(title),
      (t) => `[밴디] ${t} 예매 접수\n${bankLine}\n${won.toLocaleString('ko-KR')}원 입금 후 QR 발급`,
    )
  }
  return fitSms(titleOf(title), (t) => `[밴디] ${t} 예매 접수\n${TICKETS_URL}`)
}

/** 입금 확인. 무료 공연에서는 낸 돈이 없으니 「예매 확정」 이라고 적습니다 */
export function paidText({ title, free = false }) {
  const what = free ? '예매 확정' : '입금 확인'
  return fitSms(
    titleOf(title),
    (t) => `[밴디] ${t} ${what}. 입장 QR이 발급되었습니다.\n${TICKETS_URL}`,
  )
}

/**
 * 예매 취소. 낸 돈이 있으면 누가 돌려주는지 적습니다.
 *
 * 밴디가 돈을 받지 않습니다(동아리 계좌로 바로 보냅니다). 돌려주는 것도
 * 동아리라서, 그 말을 안 적으면 예매자는 밴디에 환불을 묻습니다.
 */
export function cancelText({ title, paid = false, clubName = '' }) {
  const refund = paid ? ` 환불은 ${plain(clubName) || '동아리'}에서 진행합니다.` : ''
  return fitSms(titleOf(title), (t) => `[밴디] ${t} 예매가 취소되었습니다.${refund}`)
}

/** 일정 · 장소 변경 — 바뀐 뒤의 값을 적습니다 */
export function changeText({ title, startsAt, venueName = '' }) {
  const where = joinWords(kstDateTime(startsAt), plain(venueName))
  return fitSms(titleOf(title), (t) => `[밴디] ${t} 일정 변경\n${where}\n${TICKETS_URL}`)
}

/** 하루 전 */
export function remindText({ title, startsAt, venueName = '' }) {
  const where = joinWords(kstTime(startsAt), plain(venueName))
  return fitSms(
    titleOf(title),
    (t) => `[밴디] 내일 ${t}\n${where}\n입장 시 티켓 QR을 보여 주세요.`,
  )
}

/* ───────────────────────── 남용 막기 ───────────────────────── */

/**
 * 알림 문자 전체의 하루 상한.
 *
 * **500통** — SMS 로 9,000원, 전부 LMS 여도 22,500원입니다. 대학 밴드
 * 공연은 관객이 100~200명이라, 한 공연의 일정 변경(최대 200통)과 다른
 * 공연의 하루 전 문자(최대 200통)가 같은 날 겹치고 그날 들어온 예매 접수
 * 문자까지 더해도 이 안에 들어옵니다. 이걸 넘는 날은 공연이 잘돼서가
 * 아니라 누가 두드리고 있거나 코드가 잘못 돌고 있는 날입니다. 그때 잃는
 * 돈과, 운영자 번호로 나가는 문자의 수를 여기서 끊습니다.
 *
 * 인증번호 문자는 여기에 넣지 않습니다. 그쪽은 제한이 따로 있고
 * (`phoneAuthApi`), 알림이 상한에 닿았다고 로그인까지 막히면 안 됩니다.
 */
export const DAILY_SMS_MAX = 500
const DAILY_SCOPE = 'booking-sms-day'

/**
 * 로그인 없이 일으킬 수 있는 문자는 IP 하나에서 한 시간에 다섯 통.
 *
 * 예매와 취소는 쪽지 없이 됩니다. 예매 접수만 막으면, 문자 없이 예매하고
 * 취소하기를 되풀이해 취소 문자를 뿌릴 수 있어서 둘을 따로 셉니다.
 * 넘으면 **예매와 취소는 그대로 받고 문자만 건너뜁니다.**
 */
export const PUBLIC_SMS_PER_HOUR = 5
const RECEIPT_IP_SCOPE = 'booking-sms-receipt-ip'
const CANCEL_IP_SCOPE = 'booking-sms-cancel-ip'

/**
 * 일정 변경 문자는 공연 하나에 하루 세 번.
 *
 * 날짜를 이리저리 바꿀 때마다 예매자 전원에게 문자가 갑니다. 시각을 잘못
 * 적어 한두 번 고치는 것은 받아 주고, 그 뒤로는 그날은 보내지 않습니다.
 */
export const CHANGE_SMS_PER_DAY = 3
const CHANGE_SCOPE = 'booking-sms-change'

/** 하루 전 작업이 겹쳐 돌지 않게 — 같은 날짜 것은 10분에 한 번 */
const REMIND_LOCK_SCOPE = 'booking-sms-remind'
const REMIND_LOCK_MS = 10 * 60 * 1000

/**
 * 하루 상한에서 `want` 통을 덜어 냅니다. 돌려주는 값은 보내도 되는 통 수.
 *
 * 보내기 **전에** 셉니다. 보낸 뒤에 세면 같은 때 들어온 요청 둘이 서로
 * 남은 수를 넉넉하게 봅니다. 못 보낸 통도 세어지지만, 상한은 돈을 아끼는
 * 장부가 아니라 끊는 자리라 넉넉한 쪽보다 박한 쪽이 맞습니다.
 *
 * `whole` 을 켜면 전부 보낼 수 있을 때만 덜어 냅니다. 모자라면 0 을
 * 돌려주고 남은 수는 건드리지 않습니다.
 */
async function takeDailyBudget(want, { whole = false } = {}) {
  if (want <= 0) return 0
  const gate = await checkRateLimit(DAILY_SCOPE, 'all', {
    maxFailures: DAILY_SMS_MAX,
    windowMs: DAY_MS,
  })
  if (!gate.allowed) return 0
  const left = DAILY_SMS_MAX - (gate.failures ?? 0)
  if (whole && left < want) return 0
  const granted = Math.min(want, left)
  if (granted > 0) {
    await recordRateLimitFailure(DAILY_SCOPE, 'all', { windowMs: DAY_MS, count: granted })
  }
  return granted
}

/** 이 열쇠로 한 번 더 해도 되는가. 되면 한 번 센 것으로 적습니다 */
async function takeOne(scope, key, max, windowMs) {
  const gate = await checkRateLimit(scope, key, { maxFailures: max, windowMs })
  if (!gate.allowed) return false
  await recordRateLimitFailure(scope, key, { windowMs })
  return true
}

/**
 * 한 통을 보냅니다. 하루 상한을 넘었으면 보내지 않습니다.
 *
 * 돌려주는 값은 `{ sent: 0 | 1, skipped?: 까닭 }` 입니다.
 */
async function sendOne(to, text) {
  if ((await takeDailyBudget(1)) < 1) return { sent: 0, skipped: 'daily_limit' }
  const ok = await sendSms(to, text)
  return ok === true ? { sent: 1 } : { sent: 0, skipped: 'send_failed' }
}

/** 문자를 받을 수 있는 번호인가 — 집 전화로 예매한 사람도 있습니다 */
const mobileOf = (phone) => {
  const digits = digitsOf(phone)
  return looksLikeMobile(digits) ? digits : ''
}

/** 살아 있는 예매 — 취소하거나 환불받은 사람에게는 알릴 것이 없습니다 */
function isLive(reservation) {
  const state = normalizePayState(reservation?.payState, reservation?.status)
  return state !== 'cancelled' && state !== 'refunded'
}

/**
 * 던지지 않게 감쌉니다.
 *
 * 속도 제한이 데이터베이스를 쓰기 때문에 여기서도 실패할 수 있습니다.
 * 그 실패가 예매 응답까지 올라가면 안 됩니다. 번호와 문자 내용은 적지
 * 않습니다.
 */
async function quietly(kind, work) {
  if (!smsConfigured()) return { sent: 0, skipped: 'sms_not_configured' }
  try {
    return await work()
  } catch (error) {
    console.error(`[bookingSms] ${kind} failed:`, error?.message || error)
    return { sent: 0, skipped: 'error' }
  }
}

/* ───────────────────────── 보내는 자리 ───────────────────────── */

/**
 * 예매 접수 문자.
 *
 * 로그인 없는 사람이 남의 번호를 적어 일으킬 수 있는 문자라, 여기에만
 * IP 제한이 한 겹 더 있습니다.
 *
 * `reservation` 은 방금 적은 예매, `price` 는 공연의 한 장 값입니다.
 */
export function notifyReceipt(db, req, { reservation, price }) {
  return quietly('receipt', async () => {
    const to = mobileOf(reservation?.phone)
    if (!to) return { sent: 0, skipped: 'not_mobile' }

    if (!(await takeOne(RECEIPT_IP_SCOPE, getClientIp(req), PUBLIC_SMS_PER_HOUR, HOUR_MS))) {
      return { sent: 0, skipped: 'ip_limit' }
    }

    const unit = normalizeCount(price, { max: 1000000, fallback: 0 })
    const headcount = normalizeCount(reservation.headcount, { min: 1, max: 20, fallback: 1 })

    // 계좌는 그 공연을 연 동아리 것을 지금 읽습니다 — 예매 문서에 베껴
    // 두면 동아리가 계좌를 바꾼 뒤에도 옛 계좌가 나갑니다
    let bank = null
    if (unit > 0 && reservation.clubId) {
      const club = await db.collection(CLUBS_COLLECTION).doc(reservation.clubId).get()
      bank = club.exists ? normalizeBank(club.data()?.bank) : null
    }

    // 무료 공연은 예매하는 순간 확정입니다 — 「접수」가 아니라 「확정」을 보냅니다
    if (unit === 0) return sendOne(to, paidText({ title: reservation.eventTitle, free: true }))
    return sendOne(to, receiptText({ title: reservation.eventTitle, bank, amount: unit * headcount }))
  })
}

/**
 * 입금 확인 문자 — **예매 하나에 한 번만.**
 *
 * 확인은 취소했다가 다시 누를 수 있습니다(잘못 누른 것을 되돌리는 길).
 * 누를 때마다 보내면 그 단추가 문자를 뿌리는 단추가 됩니다. 보낸 시각을
 * 예매에 적어 두고(`paidSmsAt`), 적혀 있으면 다시 보내지 않습니다. 취소한
 * 뒤 다시 예매하면 이 칸은 비워집니다 (`handleReserve`).
 *
 * `ref` 는 예매 문서, `reservation` 은 확인을 적기 **전**의 값입니다.
 */
export function notifyPaid(db, { ref, reservation }) {
  return quietly('paid', async () => {
    if (reservation?.paidSmsAt) return { sent: 0, skipped: 'already_sent' }
    const to = mobileOf(reservation?.phone)
    if (!to) return { sent: 0, skipped: 'not_mobile' }

    // 제목은 지금 공연 문서의 것을 씁니다. 예매에 적힌 제목은 예매한 날의
    // 것이라 그 뒤에 고쳤으면 다릅니다. 무료 공연인지도 여기서 봅니다.
    let title = reservation.eventTitle
    let free = false
    if (reservation.eventId) {
      const event = await db.collection(CLUB_EVENTS_COLLECTION).doc(reservation.eventId).get()
      if (event.exists) {
        title = event.data()?.title || title
        free = normalizeCount(event.data()?.price, { fallback: 0 }) === 0
      }
    }

    const out = await sendOne(to, paidText({ title, free }))
    if (out.sent) await ref.set({ paidSmsAt: new Date() }, { merge: true })
    return out
  })
}

/**
 * 예매 취소 문자. `reservation` 은 취소를 적기 전의 값입니다.
 *
 * 취소도 쪽지 없이 되는 길이라 IP 제한을 같이 겁니다.
 */
export function notifyCancelled(req, { reservation }) {
  return quietly('cancel', async () => {
    const to = mobileOf(reservation?.phone)
    if (!to) return { sent: 0, skipped: 'not_mobile' }

    if (!(await takeOne(CANCEL_IP_SCOPE, getClientIp(req), PUBLIC_SMS_PER_HOUR, HOUR_MS))) {
      return { sent: 0, skipped: 'ip_limit' }
    }

    return sendOne(
      to,
      cancelText({
        title: reservation.eventTitle,
        paid: Boolean(reservation.paidAt),
        clubName: reservation.clubName,
      }),
    )
  })
}

/** 날짜 · 시각이 바뀌었는가. 분까지만 봅니다 — 초가 다른 것은 같은 시각입니다 */
const sameMinute = (a, b) => Math.floor((a || 0) / 60000) === Math.floor((b || 0) / 60000)

/**
 * 일정 · 장소 변경 문자 — 살아 있는 예매 전원에게.
 *
 * `before` 는 고치기 전의 공연, `after` 는 고친 뒤의 공연입니다. 바뀐 것이
 * 없거나 공연이 이미 지났으면 아무것도 하지 않습니다.
 *
 * 공연장은 **새 값이 있을 때만** 바뀐 것으로 칩니다. 공연장 칸을 비운
 * 것은 알려 줄 장소가 없는 것이라 문자로 보낼 말이 없습니다.
 */
export function notifyChanged(db, { eventId, before, after, now = Date.now() }) {
  const startsAt = toMillis(after?.startsAt)
  const venueName = String(after?.venueName || '')
  const timeMoved = !sameMinute(toMillis(before?.startsAt), startsAt)
  const venueMoved = Boolean(venueName) && venueName !== String(before?.venueName || '')
  if (!eventId || !startsAt || startsAt <= now || !(timeMoved || venueMoved)) {
    return Promise.resolve({ sent: 0, skipped: 'nothing_to_tell' })
  }

  return quietly('change', async () => {
    const snap = await db
      .collection(EVENT_RESERVATIONS_COLLECTION)
      .where('eventId', '==', eventId)
      .get()

    const text = changeText({ title: after.title, startsAt, venueName })
    const messages = []
    for (const doc of snap.docs) {
      const data = doc.data() || {}
      const to = isLive(data) ? mobileOf(data.phone) : ''
      if (to) messages.push({ to, text })
    }
    if (messages.length === 0) return { sent: 0 }

    // 받을 사람이 있을 때만 셉니다 — 예매가 없는 공연을 고치는 것까지
    // 세면, 정작 알려야 할 때 횟수가 남아 있지 않습니다
    if (!(await takeOne(CHANGE_SCOPE, eventId, CHANGE_SMS_PER_DAY, DAY_MS))) {
      return { sent: 0, skipped: 'change_limit' }
    }

    // 일부에게만 「바뀌었다」 고 알리면 누가 받았는지 아무도 모릅니다.
    // 다 못 보낼 바에는 보내지 않고, 운영진이 공지로 알리게 둡니다.
    if ((await takeDailyBudget(messages.length, { whole: true })) < messages.length) {
      return { sent: 0, skipped: 'daily_limit' }
    }

    const out = await sendSmsMany(messages)
    return { sent: out.sent ?? 0, ...(out.ok ? {} : { skipped: 'send_failed' }) }
  })
}

/* ───────────────────────── 하루 전 ───────────────────────── */

/** 조용한 시간 — 한국 시간 9시부터 20시 전까지만 보냅니다 */
const REMIND_FROM_HOUR = 9
const REMIND_UNTIL_HOUR = 20

/**
 * 내일 공연의 예매자에게 하루 전 문자를 보냅니다.
 *
 * 「내일」 은 한국 날짜로 봅니다. 서버 시계(UTC)로 보면 한국의 내일 0시~
 * 9시 공연이 오늘 것으로 잡힙니다.
 *
 * **두 번 돌아도 두 번 가지 않습니다.** 보낸 예매에 `remindedAt` 을
 * 적고, 적힌 예매는 건너뜁니다. 어느 날 공연에 대한 것이었는지도 같이
 * 적어(`remindedFor`), 문자가 나간 뒤 공연 날짜가 바뀌면 새 날짜 전날에
 * 다시 보냅니다.
 *
 * 공연을 날짜 범위로 묻지 않고 전부 읽어 여기서 거릅니다. 데이터베이스
 * 어댑터(`supabaseDb`)의 where 가 같음(==)만 받고, 다른 연산자는 멈추게
 * 되어 있습니다. 공연 수는 하루 한 번 다 읽어도 될 만큼입니다.
 */
export async function runReminders(db, { now = Date.now() } = {}) {
  if (!smsConfigured()) return { ok: true, sent: 0, skipped: 'sms_not_configured' }

  const hour = kstParts(now).hour
  if (hour < REMIND_FROM_HOUR || hour >= REMIND_UNTIL_HOUR) {
    return { ok: true, sent: 0, skipped: 'quiet_hours' }
  }

  // 한국 날짜로 내일 0시부터 모레 0시 전까지
  const today = kstParts(now)
  const from = Date.UTC(today.year, today.month - 1, today.day + 1) - KST_OFFSET_MS
  const until = from + DAY_MS
  const showDay = kstDay(from)

  if (!(await takeOne(REMIND_LOCK_SCOPE, showDay, 1, REMIND_LOCK_MS))) {
    return { ok: true, sent: 0, skipped: 'already_running' }
  }

  const events = (await db.collection(CLUB_EVENTS_COLLECTION).get()).docs
    .map((d) => ({ id: d.id, ...(d.data() || {}) }))
    .filter((e) => {
      const startsAt = toMillis(e.startsAt)
      // 초안은 판 적이 없는 공연입니다
      return startsAt && startsAt >= from && startsAt < until && normalizeStage(e.stage) !== 'draft'
    })

  let sent = 0
  let held = 0
  for (const event of events) {
    const startsAt = toMillis(event.startsAt)
    const text = remindText({ title: event.title, startsAt, venueName: event.venueName })

    const snap = await db
      .collection(EVENT_RESERVATIONS_COLLECTION)
      .where('eventId', '==', event.id)
      .get()

    const due = []
    for (const doc of snap.docs) {
      const data = doc.data() || {}
      if (!isLive(data)) continue
      // 날짜가 안 적힌 옛 표시는 이 공연 것으로 봅니다
      if (data.remindedAt && (!data.remindedFor || data.remindedFor === showDay)) continue
      const to = mobileOf(data.phone)
      if (to) due.push({ id: doc.id, to, text })
    }
    if (due.length === 0) continue

    const granted = await takeDailyBudget(due.length)
    const batch = due.slice(0, granted)
    held += due.length - batch.length
    if (batch.length === 0) continue

    // 여러 통이라 조금 더 기다립니다
    const out = await sendSmsMany(batch, { timeoutMs: 8000 })
    if (!out.ok) {
      held += batch.length
      continue
    }

    const failed = new Set(out.failedTo || [])
    const delivered = batch.filter((m) => !failed.has(m.to))
    held += batch.length - delivered.length
    await Promise.all(
      delivered.map((m) =>
        db
          .collection(EVENT_RESERVATIONS_COLLECTION)
          .doc(m.id)
          .set({ remindedAt: new Date(), remindedFor: showDay }, { merge: true }),
      ),
    )
    sent += delivered.length
  }

  // `held` 는 이번에 못 보낸 수입니다. 표시를 안 했으니 다음에 돌 때 갑니다.
  return { ok: true, day: showDay, events: events.length, sent, held }
}

/** 두 글자를 걸린 시간이 같게 견줍니다 */
function sameSecret(given, want) {
  const a = Buffer.from(String(given || ''))
  const b = Buffer.from(String(want || ''))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/**
 * `/api/cron/remind` — Vercel 크론이 하루 한 번 GET 으로 부릅니다.
 *
 * `CRON_SECRET` 이 버셀에 있으면 Vercel 이 `Authorization: Bearer <값>` 을
 * 붙여 부르고, 여기서는 그 값이 맞을 때만 돕니다. 없으면 누구나 부를 수
 * 있지만 일으킬 수 있는 일은 「어차피 오늘 나갈 문자를 조금 일찍 내보내는
 * 것」 뿐입니다 — 두 번 가지 않고, 밤에는 가지 않습니다.
 *
 * 돌려주는 것은 숫자뿐입니다. 번호나 이름은 내보내지 않습니다.
 */
export async function handleRemindCronRequest(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false })
  }

  const secret = process.env.CRON_SECRET
  if (secret && !sameSecret(getBearerToken(req), secret)) {
    return res.status(401).json({ ok: false, error: 'unauthorized' })
  }

  // 설정이 없으면 데이터베이스를 열 것도 없습니다
  if (!smsConfigured()) {
    return res.status(200).json({ ok: true, sent: 0, skipped: 'sms_not_configured' })
  }

  let db
  try {
    db = getAdminDb()
  } catch {
    return res.status(503).json({ ok: false, error: 'server_not_configured' })
  }

  try {
    return res.status(200).json(await runReminders(db))
  } catch (error) {
    console.error('[bookingSms] remind failed:', error?.message || error)
    return res.status(500).json({ ok: false, error: 'internal_error' })
  }
}
