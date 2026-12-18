/* global process, Buffer */

/**
 * 입금 자동 확인 — 페이싱크(paysync.kr)를 거칩니다.
 *
 * 지금까지는 관객이 계좌로 돈을 보내면 운영진이 은행 앱을 열어 눈으로 맞춰
 * 보고 「확인」 을 눌렀습니다. 예매가 100건이면 100번입니다.
 *
 * 페이싱크는 은행이 보내는 입금 알림 문자를 대신 받아, 우리가 미리 적어 둔
 * 「이 이름으로 이 금액이 들어올 것」(주문)과 맞으면 알려 줍니다. 그래서:
 *
 *   예매가 들어오면      → 페이싱크에 주문을 만듭니다 (이름 · 금액)
 *   돈이 들어오면        → 페이싱크가 우리 주소로 알립니다 (웹훅)
 *   알림을 받으면        → 페이싱크에 그 주문을 **다시 물어보고**, 정말
 *                          결제 완료이고 금액과 계좌가 맞으면 예매를 확인합니다
 *   예매가 취소되면      → 주문을 닫습니다
 *
 * 지키는 것:
 *
 *  - **이게 없어도 예매는 그대로 됩니다.** 키가 없거나 페이싱크가 답이 없으면
 *    지금처럼 운영진이 눌러 확인합니다. 어디서 실패해도 예매를 막지 않습니다
 *  - **알림만 믿고 확인하지 않습니다.** 알림은 「가서 보라」 는 신호로만 쓰고,
 *    확인은 우리 키로 페이싱크에 직접 물어본 답으로 합니다. 알림을 흉내 낸
 *    요청으로 티켓이 나가면 안 됩니다
 *  - **다른 계좌로 들어온 돈으로 확인하지 않습니다.** 페이싱크에 계좌가 여럿
 *    연결돼 있으면 이름과 금액이 같은 남의 입금이 맞을 수 있습니다. 입금된
 *    계좌가 그 동아리 계좌인지 봅니다
 *  - **전화번호는 보내지 않습니다.** 페이싱크에 가는 것은 예매자 이름 · 금액 ·
 *    공연 id 입니다
 *
 * 환경 변수 (셋 다 있어야 켜집니다):
 *   PAYSYNC_API_KEY         페이싱크 API 키 (`sk_live_…`)
 *   PAYSYNC_WEBHOOK_SECRET  웹훅 서명 키 (`whsec_…`)
 *   PAYSYNC_ACCOUNTS        페이싱크에 연결한 계좌번호들, 쉼표로. 하이픈은
 *                           있어도 없어도 됩니다. 여기 적힌 계좌를 쓰는
 *                           동아리의 예매만 자동으로 확인합니다
 *
 * 페이싱크 문서: https://docs.paysync.kr (v2, 2026-12-12 에 읽음).
 * 페이싱크에는 시험 모드가 없어서 실제 서버로는 시험하지 못했습니다.
 */

import crypto from 'node:crypto'
import { getAdminDb } from './firebaseAdmin.js'
import {
  CLUBS_COLLECTION,
  CLUB_EVENTS_COLLECTION,
  EVENT_RESERVATIONS_COLLECTION,
  normalizeBank,
  normalizeCount,
  normalizePayState,
  statusForPayState,
  toMillis,
  amountOf,
  addonDueOf,
} from './bandyCore.js'
import { notifyPaid } from './bookingSms.js'
import { pushPaid } from './push.js'

const PAYSYNC_BASE = 'https://api.paysync.kr'
const PAYSYNC_TIMEOUT_MS = 4000

/** 서명에 적힌 시각이 이보다 오래됐으면 받지 않습니다 (페이싱크 문서: 5분) */
const WEBHOOK_TOLERANCE_S = 300

const digits = (value) => String(value ?? '').replace(/\D/g, '')

/** 페이싱크에 연결한 계좌번호 (숫자만) */
function connectedAccounts() {
  return new Set(
    String(process.env.PAYSYNC_ACCOUNTS || '')
      .split(',')
      .map(digits)
      .filter((n) => n.length >= 6),
  )
}

export const autoDepositConfigured = () =>
  Boolean(process.env.PAYSYNC_API_KEY && process.env.PAYSYNC_WEBHOOK_SECRET) &&
  connectedAccounts().size > 0

/**
 * 페이싱크가 받는 입금자명 — 공백 없이 1~16자.
 *
 * 은행 알림의 입금자명과 한 글자라도 다르면 안 맞습니다. 그래서 예매자
 * 화면이 「이 이름 그대로 보내 주세요」 라고 안내합니다.
 */
export function depositorName(name) {
  const flat = String(name ?? '').replace(/\s+/g, '')
  const length = Array.from(flat).length
  return length >= 1 && length <= 16 ? flat : ''
}

async function paysyncFetch(method, path, body) {
  const res = await fetch(PAYSYNC_BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.PAYSYNC_API_KEY}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(PAYSYNC_TIMEOUT_MS),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}

let transport = paysyncFetch

/**
 * 페이싱크를 부르는 함수를 바꿔 끼웁니다 — **시험에서만 씁니다.**
 * `(method, path, body) => { status, json }`. 인자 없이 부르면 원래대로.
 */
export function setAutoDepositTransport(fn) {
  transport = typeof fn === 'function' ? fn : paysyncFetch
}

/** 던지지 않습니다. 못 닿으면 `{ status: 0 }` */
async function paysync(method, path, body) {
  try {
    const out = await transport(method, path, body)
    return { status: Number(out?.status) || 0, json: out?.json ?? null }
  } catch (error) {
    // 이름과 금액은 적지 않습니다
    console.error('[autoDeposit] paysync failed:', method, path.split('/').slice(0, 3).join('/'), error?.name || 'error')
    return { status: 0, json: null }
  }
}

const ok2xx = (status) => status >= 200 && status < 300

/** 이 예매가 내야 할 돈과, 그 돈이 들어갈 계좌 */
async function billOf(db, reservation) {
  const [event, club] = await Promise.all([
    reservation.eventId
      ? db.collection(CLUB_EVENTS_COLLECTION).doc(reservation.eventId).get()
      : null,
    reservation.clubId ? db.collection(CLUBS_COLLECTION).doc(reservation.clubId).get() : null,
  ])
  const price = event?.exists ? normalizeCount(event.data()?.price, { max: 1000000, fallback: 0 }) : 0
  const bank = club?.exists ? normalizeBank(club.data()?.bank) : null
  return {
    // 굿즈 · 음료를 담았으면 그 값까지 — 티켓 값만 기다리면 맞게 보낸 돈이 어긋납니다
    // shortcut: 추가 구매분(dueAddons)은 자동 확인이 기다리지 않습니다 — 운영진이 눌러 확인합니다. 자동 확인을 켤 때 주문을 따로 열어야 합니다
    amount: amountOf(price, reservation) - addonDueOf(reservation),
    account: bank ? digits(bank.account) : '',
    startsAt: toMillis(event?.exists ? event.data()?.startsAt : null),
  }
}

/** 주문을 언제까지 열어 둘지 — 공연 다음 날까지. 페이싱크는 1년 안쪽만 받습니다 */
function expiresAtOf(startsAt, now = Date.now()) {
  const want = startsAt ? startsAt + 24 * 3600 * 1000 : now + 30 * 24 * 3600 * 1000
  const min = now + 3600 * 1000
  const max = now + 364 * 24 * 3600 * 1000
  return Math.floor(Math.min(max, Math.max(min, want)) / 1000)
}

/**
 * 예매에 맞는 주문을 페이싱크에 열어 둡니다.
 *
 * 새 예매 · 매수를 고친 예매 · 확인을 물린 예매 뒤에 부릅니다. 이미 맞는
 * 주문이 열려 있으면 아무 일도 하지 않습니다.
 *
 * 던지지 않고, 결과로 예매를 막지 않습니다. 못 열면 `autoPayState` 에 까닭을
 * 적고 끝납니다 — 그 예매는 운영진이 눌러 확인합니다.
 */
export async function openInvoice(db, ref) {
  if (!autoDepositConfigured()) return { skipped: 'not_configured' }
  try {
    const snap = await ref.get()
    if (!snap.exists) return { skipped: 'no_reservation' }
    const cur = snap.data() || {}
    const payState = normalizePayState(cur.payState, cur.status)
    if (payState !== 'waiting' && payState !== 'reported') return { skipped: 'not_waiting' }

    const bill = await billOf(db, cur)
    const open = cur.autoPayState === 'pending' && cur.autoPayInvoiceId
    // 열어 둔 주문이 있는데 더는 받을 수 없게 됐으면 닫습니다
    const drop = async (why) => {
      if (open) {
        await paysync('POST', `/v2/invoices/${cur.autoPayInvoiceId}/cancel`, { reason: why })
        await ref.set({ autoPayState: 'closed' }, { merge: true })
      }
      return { skipped: why }
    }

    // 무료 공연이거나, 이 동아리 계좌가 페이싱크에 연결돼 있지 않습니다
    if (bill.amount <= 0) return drop('free')
    if (!bill.account || !connectedAccounts().has(bill.account)) return drop('account_not_connected')

    const name = depositorName(cur.name)
    if (!name) {
      await drop('name_unfit')
      await ref.set({ autoPayState: 'name_unfit', autoPayInvoiceId: null }, { merge: true })
      return { state: 'name_unfit' }
    }

    if (open) {
      if (cur.autoPayAmount === bill.amount && cur.autoPayName === name) return { state: 'pending' }
      // 매수를 고쳐 금액이 달라졌습니다. 열린 주문의 금액을 고칩니다
      const patched = await paysync('PATCH', `/v2/invoices/${cur.autoPayInvoiceId}`, {
        amount: bill.amount,
        customer: { name },
      })
      if (ok2xx(patched.status)) {
        await ref.set({ autoPayAmount: bill.amount, autoPayName: name, autoPayAt: new Date() }, { merge: true })
        return { state: 'pending' }
      }
      // 못 고쳤으면 닫고 새로 엽니다. 옛 금액의 주문이 남아 있으면 안 됩니다
      await paysync('POST', `/v2/invoices/${cur.autoPayInvoiceId}/cancel`, { reason: 'amount_changed' })
    }

    const made = await paysync('POST', '/v2/invoices', {
      customer: { name },
      amount: bill.amount,
      expiresAt: expiresAtOf(bill.startsAt),
      metadata: { eventId: String(cur.eventId || '').slice(0, 120) },
      // 안내 메일은 밴디가 따로 알립니다. 메일 주소도 보내지 않습니다
      sendGuideEmail: false,
    })
    const invoiceId = made.json?.data?.id
    if (ok2xx(made.status) && typeof invoiceId === 'string' && invoiceId) {
      await ref.set(
        {
          autoPayInvoiceId: invoiceId,
          autoPayState: 'pending',
          autoPayAmount: bill.amount,
          autoPayName: name,
          autoPayAt: new Date(),
        },
        { merge: true },
      )
      return { state: 'pending' }
    }

    // 409: 같은 이름 · 같은 금액의 주문이 이미 열려 있습니다. 둘 중 누가
    // 보낸 돈인지 가릴 수 없으니 이 예매는 운영진이 확인합니다
    const state = made.status === 409 ? 'conflict' : 'failed'
    await ref.set({ autoPayInvoiceId: null, autoPayState: state, autoPayAt: new Date() }, { merge: true })
    return { state }
  } catch (error) {
    console.error('[autoDeposit] open failed:', error?.message || error)
    return { state: 'failed' }
  }
}

/**
 * 열어 둔 주문을 닫습니다 — 예매가 취소됐거나 운영진이 손으로 확인했을 때.
 *
 * 안 닫으면, 같은 이름과 금액으로 뒤에 들어온 남의 입금이 이 주문에 맞습니다.
 * `reservation` 은 닫기 전의 예매 값입니다. 던지지 않습니다.
 */
export async function closeInvoice(ref, reservation, reason = 'closed') {
  if (!autoDepositConfigured()) return { skipped: 'not_configured' }
  if (reservation?.autoPayState !== 'pending' || !reservation?.autoPayInvoiceId) return { skipped: 'no_invoice' }
  try {
    const out = await paysync('POST', `/v2/invoices/${reservation.autoPayInvoiceId}/cancel`, {
      reason: String(reason).slice(0, 200),
    })
    // 이미 결제됐거나 취소된 주문(409)도 닫힌 것입니다
    const closed = ok2xx(out.status) || out.status === 409 || out.status === 404
    await ref.set({ autoPayState: closed ? 'closed' : 'close_failed' }, { merge: true })
    return { state: closed ? 'closed' : 'close_failed' }
  } catch (error) {
    console.error('[autoDeposit] close failed:', error?.message || error)
    return { state: 'close_failed' }
  }
}

// ── 웹훅 ───────────────────────────────────────────────────────

/**
 * 요청 몸통의 원래 바이트. 서명은 이 바이트로 계산돼 있어서, JSON 으로 풀었다
 * 다시 묶은 글자로는 맞춰 볼 수 없습니다 (띄어쓰기 하나만 달라도 틀립니다).
 *
 * 서버가 몸통을 이미 풀어 버려 원래 바이트를 못 얻으면 `null` 입니다.
 */
async function rawBodyOf(req) {
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody
  if (typeof req.rawBody === 'string') return Buffer.from(req.rawBody)
  if (Buffer.isBuffer(req.body)) return req.body
  if (typeof req.body === 'string') return Buffer.from(req.body)
  if (typeof req.on !== 'function' || req.readableEnded || req.complete || req.readable === false) return null
  return new Promise((resolve) => {
    const chunks = []
    const done = (value) => { clearTimeout(timer); resolve(value) }
    // 이미 읽힌 흐름은 끝났다는 신호도 안 줍니다. 오래 기다리지 않습니다
    const timer = setTimeout(() => done(chunks.length ? Buffer.concat(chunks) : null), 1500)
    req.on('data', (c) => chunks.push(Buffer.from(c)))
    req.on('end', () => done(chunks.length ? Buffer.concat(chunks) : null))
    req.on('error', () => done(null))
  })
}

/**
 * 서명이 맞는지 — Standard Webhooks 방식 (페이싱크 문서).
 *
 *   서명할 글자:  `{webhook-id}.{webhook-timestamp}.{몸통}`
 *   열쇠:         서명 키에서 `whsec_` 를 떼고 Base64 로 푼 값
 *   서명:         HMAC-SHA256 을 Base64 로. 머리에는 `v1,<서명>` 으로 옵니다
 */
export function verifyWebhookSignature({ id, timestamp, signature, body, secret, now = Date.now() }) {
  if (!id || !timestamp || !signature || !secret) return false
  const at = Number(timestamp)
  if (!Number.isFinite(at) || Math.abs(now / 1000 - at) > WEBHOOK_TOLERANCE_S) return false
  const key = Buffer.from(String(secret).replace(/^whsec_/, ''), 'base64')
  if (key.length === 0) return false
  const want = crypto
    .createHmac('sha256', key)
    .update(Buffer.concat([Buffer.from(`${id}.${timestamp}.`), Buffer.isBuffer(body) ? body : Buffer.from(String(body))]))
    .digest()
  // 키를 바꾸는 동안에는 서명이 여럿 올 수 있습니다 (빈칸으로 나눠서)
  return String(signature)
    .split(/\s+/)
    .some((part) => {
      const [version, value] = part.split(',')
      if (version !== 'v1' || !value) return false
      const got = Buffer.from(value, 'base64')
      return got.length === want.length && crypto.timingSafeEqual(got, want)
    })
}

/** 예매를 확인으로 바꿉니다. 페이싱크에 다시 물어본 주문(`invoice`)을 받습니다 */
async function settle(db, ref, invoice) {
  if (invoice?.status !== 'PAID') return { status: 200, json: { ok: true, settled: false, reason: 'not_paid' } }

  const cur = (await ref.get()).data() || {}
  const bill = await billOf(db, cur)
  const paidAmount = Number.isFinite(invoice.paidAmount) ? invoice.paidAmount : invoice.amount
  const diff = Number(invoice.amountDiff) || 0
  if (bill.amount <= 0 || paidAmount !== bill.amount || diff !== 0) {
    // 매수를 고쳤거나 값을 바꾼 뒤에 옛 금액이 들어왔습니다
    await ref.set({ autoPayState: 'amount_mismatch' }, { merge: true })
    return { status: 200, json: { ok: true, settled: false, reason: 'amount_mismatch' } }
  }

  // 입금된 계좌가 이 동아리 계좌인지. 대시보드에서 손으로 결제 완료한
  // 주문에는 입금이 달려 있지 않습니다 — 그건 사람이 보고 누른 것입니다
  if (invoice.matchedTransactionId) {
    const tx = await paysync('GET', `/v2/transactions/${invoice.matchedTransactionId}`)
    if (!ok2xx(tx.status)) return { status: 503, json: { ok: false, error: 'lookup_failed' } }
    if (!bill.account || digits(tx.json?.data?.bankAccount?.number) !== bill.account) {
      await ref.set({ autoPayState: 'wrong_account' }, { merge: true })
      return { status: 200, json: { ok: true, settled: false, reason: 'wrong_account' } }
    }
  }

  const payState = normalizePayState(cur.payState, cur.status)
  if (payState === 'waiting' || payState === 'reported') {
    await ref.set(
      {
        payState: 'confirmed',
        status: statusForPayState('confirmed'),
        paidAt: new Date(),
        paidBy: 'auto',
        autoPayState: 'paid',
        updatedAt: new Date(),
      },
      { merge: true },
    )
    await notifyPaid(db, { ref, reservation: cur })
    await pushPaid(db, cur)
    return { status: 200, json: { ok: true, settled: true } }
  }

  // 취소한 뒤에 돈이 들어왔습니다. 되살리지 않습니다 — 운영진이 돌려줍니다
  const cancelled = payState === 'cancelled' || payState === 'refunded'
  await ref.set({ autoPayState: cancelled ? 'paid_after_cancel' : 'paid' }, { merge: true })
  return { status: 200, json: { ok: true, settled: false, reason: cancelled ? 'cancelled' : 'already_confirmed' } }
}

/**
 * 대시보드에서 매칭을 풀었습니다 (잘못 맞은 입금). 자동으로 확인했던 예매를
 * 「확인 필요」 로 돌려놓습니다. 이미 입장한 예매는 건드리지 않습니다.
 */
async function unsettle(ref, invoice) {
  if (invoice?.status !== 'PENDING') return { status: 200, json: { ok: true, settled: false } }
  const cur = (await ref.get()).data() || {}
  if (cur.paidBy !== 'auto' || normalizePayState(cur.payState, cur.status) !== 'confirmed') {
    return { status: 200, json: { ok: true, settled: false } }
  }
  await ref.set(
    {
      payState: 'reported',
      status: statusForPayState('reported'),
      paidAt: null,
      paidBy: null,
      autoPayState: 'pending',
      updatedAt: new Date(),
    },
    { merge: true },
  )
  return { status: 200, json: { ok: true, reopened: true } }
}

/**
 * 페이싱크가 부르는 주소 — `POST /api/paysync/webhook`.
 *
 * 2xx 가 아니면 페이싱크가 다시 보냅니다 (최대 7번). 그래서 「우리 일이
 * 아닌 알림」 에는 200 으로 답하고, 「잠깐 못 본 것」 에만 5xx 로 답합니다.
 */
export async function handleAutoDepositWebhook(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })
  if (!autoDepositConfigured()) {
    return res.status(200).json({ ok: true, skipped: 'not_configured' })
  }

  const raw = await rawBodyOf(req)
  const header = (name) => {
    const value = req.headers?.[name]
    return Array.isArray(value) ? value[0] : value
  }
  const signed = (body) =>
    verifyWebhookSignature({
      id: header('webhook-id'),
      timestamp: header('webhook-timestamp'),
      signature: header('webhook-signature'),
      body,
      secret: process.env.PAYSYNC_WEBHOOK_SECRET,
    })

  let event = null
  if (raw) {
    // 원래 바이트가 있으면 서명이 맞아야만 받습니다
    if (!signed(raw)) return res.status(401).json({ ok: false, error: 'bad_signature' })
    try {
      event = JSON.parse(raw.toString('utf8'))
    } catch {
      return res.status(400).json({ ok: false, error: 'invalid_json' })
    }
  } else {
    /**
     * 서버가 몸통을 이미 풀어 버려 원래 바이트가 없습니다. 다시 묶은 글자로
     * 서명이 맞으면 좋고, 안 맞아도 받기는 합니다 — 아래에서 우리 키로
     * 페이싱크에 직접 물어본 답만 믿으므로, 서명 없는 알림으로 할 수 있는
     * 일은 「우리가 아는 주문 하나를 다시 확인하게 하는 것」 뿐입니다.
     */
    event = req.body && typeof req.body === 'object' ? req.body : null
    if (event && !signed(JSON.stringify(event))) {
      console.warn('[autoDeposit] webhook without verifiable signature — lookup only')
    }
  }

  const type = event?.type
  const invoiceId = event?.data?.id
  if ((type !== 'invoice.paid' && type !== 'invoice.reopened') || !/^ivc_[A-Za-z0-9_-]{6,80}$/.test(String(invoiceId || ''))) {
    return res.status(200).json({ ok: true, ignored: true })
  }

  let db
  try {
    db = getAdminDb()
  } catch {
    return res.status(503).json({ ok: false, error: 'server_not_configured' })
  }

  try {
    // 우리가 연 주문이 아니면 페이싱크에 물어볼 것도 없습니다
    const found = await db
      .collection(EVENT_RESERVATIONS_COLLECTION)
      .where('autoPayInvoiceId', '==', invoiceId)
      .limit(1)
      .get()
    if (found.empty) return res.status(200).json({ ok: true, ignored: true })
    const ref = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(found.docs[0].id)

    const looked = await paysync('GET', `/v2/invoices/${invoiceId}`)
    if (looked.status === 404) return res.status(200).json({ ok: true, ignored: true })
    if (!ok2xx(looked.status) || !looked.json?.data) {
      return res.status(503).json({ ok: false, error: 'lookup_failed' })
    }

    const out = type === 'invoice.paid' ? await settle(db, ref, looked.json.data) : await unsettle(ref, looked.json.data)
    return res.status(out.status).json(out.json)
  } catch (error) {
    console.error('[autoDeposit] webhook failed:', error?.message || error)
    return res.status(500).json({ ok: false, error: 'internal_error' })
  }
}
