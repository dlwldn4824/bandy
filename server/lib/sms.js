/* global process */

import crypto from 'node:crypto'

/**
 * 문자 한 통을 솔라피로 보내는 자리.
 *
 * 인증번호(`phoneAuthApi`)와 예매 알림(`bookingSms`)이 둘 다 여기를
 * 부릅니다. 서명과 전송을 한 군데에 두어야, 키를 바꾸거나 업체를 옮길 때
 * 한 파일만 고칩니다.
 *
 * 지키는 것 셋:
 *
 *  1. **설정이 없으면 아무것도 하지 않습니다.** `{ skipped: true }` 를
 *     돌려줍니다. 키 하나 없다고 예매가 막히면 안 됩니다
 *  2. **던지지 않습니다.** 못 보냈으면 `false` 입니다. 문자는 곁가지라,
 *     문자가 실패했다고 예매나 입금 확인이 실패가 되면 안 됩니다
 *  3. **기다리되 오래 기다리지 않습니다.** Vercel 함수는 응답을 보낸 뒤에
 *     일을 이어 가지 못해서 응답 전에 `await` 해야 하는데, 솔라피가
 *     느리면 예매 화면이 같이 멈춥니다. 몇 초 안에 답이 없으면 놓습니다
 *
 * 솔라피가 돌려준 말은 밖으로 흘리지 않습니다 — 잔액이나 계정 사정이
 * 섞여 있어, 관객 화면에 띄울 말이 아닙니다.
 */

const SOLAPI_BASE = 'https://api.solapi.com'

/** 한 번 부를 때 기다리는 시간 */
export const SMS_TIMEOUT_MS = 4000

/**
 * 이 길이까지가 SMS(18원)이고, 넘으면 LMS(45원)로 넘어갑니다.
 * 한글과 기호는 2바이트, 영문 · 숫자 · 줄바꿈은 1바이트로 셉니다.
 */
export const SMS_MAX_BYTES = 90

/**
 * 중계 서버 — 고정 IP 가 있는 국내 서버 (`relay/sms-relay.mjs`).
 *
 * 솔라피는 문자 발송 키를 「직접 지정한 고정 IP」 에서만 받습니다. 모든 IP
 * 허용도, 클라우드 대역도 안 됩니다. 버셀 함수에는 고정 IP 가 없어서
 * 솔라피를 바로 부르면 거절당합니다. 그래서 `SMS_RELAY_URL` 이 있으면
 * 솔라피 대신 그 서버로 보내고, 그 서버가 같은 요청을 솔라피에 넘깁니다.
 * 서명은 여기서 합니다 — 솔라피 키는 중계 서버에 두지 않습니다.
 *
 * 돌려주는 값:
 *   `null`                    중계를 안 씁니다 (솔라피를 바로 부릅니다)
 *   `{ base, secret }`        이 서버를 거칩니다
 *   `{ broken: true }`        적어 두긴 했는데 쓸 수 없습니다 — 아래 까닭
 *
 * 쓸 수 없는 경우는 둘입니다. 비밀값이 없거나, 주소가 https 가 아닌 경우.
 * 암호화 없이 보내면 전화번호와 문자 내용, 솔라피 서명이 그대로 지나갑니다.
 * 이럴 때 솔라피를 바로 부르는 쪽으로 물러서지 않습니다. 어차피 거절당하고,
 * 「설정했는데 왜 안 가지」 를 찾기만 어려워집니다.
 */
export function smsRelay() {
  const raw = String(process.env.SMS_RELAY_URL || '').trim().replace(/\/+$/, '')
  if (!raw) return null
  const secret = String(process.env.SMS_RELAY_SECRET || '')
  let url
  try {
    url = new URL(raw)
  } catch {
    return { broken: true }
  }
  // 내 컴퓨터에서 시험할 때만 http 를 받습니다
  const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost'
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return { broken: true }
  if (secret.length < 32) return { broken: true }
  return { base: raw, secret }
}

/**
 * 솔라피 키가 둘 다 있고 보낼 번호도 적혀 있어야 보낼 수 있습니다.
 * 중계 서버를 적어 뒀다면 그것도 쓸 수 있는 모양이어야 합니다.
 */
export const smsConfigured = () =>
  Boolean(
    process.env.SOLAPI_API_KEY &&
      process.env.SOLAPI_API_SECRET &&
      process.env.SOLAPI_SENDER,
  ) && !smsRelay()?.broken

/**
 * 숫자만 남깁니다 — 「010-1234-5678」 도 「01012345678」 도 같은 값이 됩니다.
 *
 * 같은 번호를 다르게 적어 보내면 1분 제한을 피해 갈 수 있으니, 저장하기
 * 전에 한 가지 모양으로 만들어 둡니다.
 */
export function digitsOf(value) {
  return String(value || '').replace(/\D/g, '')
}

/** 한국 휴대폰 번호인지 — 010 으로 시작하는 열한 자리 */
export function looksLikeMobile(digits) {
  return /^01[016789]\d{7,8}$/.test(digits)
}

/* ───────────────────────── 길이 ───────────────────────── */

const bytesOfChar = (ch) => (ch.codePointAt(0) < 0x80 ? 1 : 2)

/**
 * 통신사가 세는 대로 바이트를 셉니다 (EUC-KR).
 *
 * `Buffer.byteLength` 는 UTF-8 로 세어서 한글이 3바이트로 나옵니다. 그걸로
 * 재면 45자짜리 문자가 135바이트로 보여, 멀쩡한 SMS 를 줄이게 됩니다.
 */
export function smsBytes(text) {
  let bytes = 0
  for (const ch of String(text ?? '')) bytes += bytesOfChar(ch)
  return bytes
}

/**
 * 글을 `maxBytes` 안에 들어가게 줄입니다. 줄였으면 끝에 「…」 를 붙입니다.
 *
 * 글자 중간에서 자르지 않습니다 — 한글 반쪽이 남으면 깨진 글자로 갑니다.
 */
export function shortenToBytes(text, maxBytes) {
  const value = String(text ?? '')
  if (smsBytes(value) <= maxBytes) return value

  const ellipsis = '…'
  const room = maxBytes - smsBytes(ellipsis)
  let out = ''
  let used = 0
  for (const ch of value) {
    const size = bytesOfChar(ch)
    if (used + size > room) break
    out += ch
    used += size
  }
  // 띄어쓰기에서 끊겼으면 「공연 …」 이 아니라 「공연…」 으로
  return out.trimEnd() + ellipsis
}

/** 줄여도 이만큼은 남아야 어느 공연인지 알아봅니다 (한글 네 자 + 「…」) */
const MIN_TITLE_BYTES = 10

/**
 * 문자가 90바이트 안에 들어가게 **제목만** 줄입니다.
 *
 * `build(title)` 은 제목을 받아 문자 전체를 돌려주는 함수입니다. 계좌번호나
 * 주소는 한 글자만 빠져도 못 쓰는 값이라 줄이지 않습니다.
 *
 * 제목을 알아볼 수 없을 만큼 줄여야 맞는 경우에는 줄이지 않고 그대로
 * 보냅니다. 어차피 LMS 로 갈 문자라면 제목을 온전히 두는 쪽이 낫습니다.
 */
export function fitSms(title, build, maxBytes = SMS_MAX_BYTES) {
  const whole = String(title ?? '')
  const full = build(whole)
  const over = smsBytes(full) - maxBytes
  if (over <= 0) return full

  const budget = smsBytes(whole) - over
  if (budget < MIN_TITLE_BYTES) return full

  const fitted = build(shortenToBytes(whole, budget))
  return smsBytes(fitted) <= maxBytes ? fitted : full
}

/* ───────────────────────── 전송 ───────────────────────── */

/**
 * 솔라피 인증 머리말.
 *
 * HMAC 서명을 헤더에 넣는 방식입니다. 날짜와 한 번만 쓰는 값(salt)을
 * 서명에 같이 넣어, 같은 서명을 주워다 다시 쓰지 못하게 합니다.
 */
function solapiAuthHeader() {
  const date = new Date().toISOString()
  const salt = crypto.randomBytes(32).toString('hex')
  const signature = crypto
    .createHmac('sha256', process.env.SOLAPI_API_SECRET)
    .update(date + salt)
    .digest('hex')
  return `HMAC-SHA256 apiKey=${process.env.SOLAPI_API_KEY}, date=${date}, salt=${salt}, signature=${signature}`
}

/**
 * 솔라피에 보냅니다.
 *
 * 한 통은 `send`, 여러 통은 `send-many/detail` 입니다. 뒤쪽은 솔라피
 * 공식 Node SDK(v5.5.0)가 부르던 길로, 한 번에 10,000건까지 받고 일부만
 * 실패하면 `failedMessageList` 에 실패한 번호를 적어 줍니다. 그 전 것인
 * `send-many` 는 어느 번호가 실패했는지 알려 주지 않습니다.
 *
 * `allowDuplicates` 를 켭니다 — 한 번호로 가는 두 통이 서로 다른 공연
 * 것일 수 있습니다.
 */
async function solapiTransport(messages, { timeoutMs = SMS_TIMEOUT_MS } = {}) {
  const single = messages.length === 1
  // 중계 서버가 있으면 같은 길을 그 서버에서 부릅니다 (위 `smsRelay`)
  const relay = smsRelay()
  if (relay?.broken) return { ok: false }
  const res = await fetch(
    `${relay ? relay.base : SOLAPI_BASE}/messages/v4/${single ? 'send' : 'send-many/detail'}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: solapiAuthHeader(),
        ...(relay ? { 'X-Relay-Secret': relay.secret } : {}),
      },
      body: JSON.stringify(single ? { message: messages[0] } : { messages, allowDuplicates: true }),
      signal: AbortSignal.timeout(timeoutMs),
    },
  )
  if (!res.ok) return { ok: false }
  if (single) return { ok: true }

  // 몸통을 못 읽어도 접수는 된 것입니다 — 200 을 받았습니다
  const body = await res.json().catch(() => null)
  const failedTo = Array.isArray(body?.failedMessageList)
    ? body.failedMessageList.map((m) => digitsOf(m?.to)).filter(Boolean)
    : []
  return { ok: failedTo.length < messages.length, failedTo }
}

let transport = solapiTransport

/**
 * 전송을 바꿔 끼웁니다 — **시험에서만 씁니다.**
 *
 * 시험이 진짜 솔라피를 부르면 돈이 나가고 누군가의 폰이 울립니다. 대신
 * 받은 것을 모아 두는 함수를 끼워, 무엇이 누구에게 나갔을지를 봅니다.
 * 인자 없이 부르면 원래대로 돌아갑니다.
 *
 * 끼우는 함수는 `[{ to, from, text }]` 를 받고, `true` · `false` 또는
 * `{ ok, failedTo: [번호] }` 를 돌려줍니다.
 */
export function setSmsTransport(fn) {
  transport = typeof fn === 'function' ? fn : solapiTransport
}

async function deliver(messages, options) {
  const everyone = () => messages.map((m) => m.to)
  try {
    const out = await transport(messages, options)
    if (out === true) return { ok: true, failedTo: [] }
    if (!out || out.ok !== true) return { ok: false, failedTo: everyone() }
    return { ok: true, failedTo: Array.isArray(out.failedTo) ? out.failedTo : [] }
  } catch (error) {
    // 시간 초과도 여기로 옵니다. 번호와 문자 내용은 적지 않습니다.
    console.error('[sms] send failed:', error?.name || 'error')
    return { ok: false, failedTo: everyone() }
  }
}

/** 보낼 수 있는 것만 남깁니다 — 휴대폰 번호이고 내용이 있는 것 */
function sendable(list) {
  const from = digitsOf(process.env.SOLAPI_SENDER)
  const out = []
  for (const item of Array.isArray(list) ? list : []) {
    const to = digitsOf(item?.to)
    const text = String(item?.text ?? '')
    // 집 전화로는 문자가 안 갑니다. 보내면 실패 건만 쌓입니다.
    if (!looksLikeMobile(to) || !text.trim()) continue
    out.push({ to, from, text })
  }
  return out
}

/**
 * 한 통을 보냅니다.
 *
 * 돌려주는 값:
 *   `{ skipped: true }`  설정이 없어 안 보냈습니다
 *   `true`               솔라피가 받았습니다
 *   `false`              못 보냈습니다 (휴대폰 번호가 아닌 것도 여기)
 */
export async function sendSms(to, text, options) {
  if (!smsConfigured()) return { skipped: true }
  const messages = sendable([{ to, text }])
  if (messages.length === 0) return false
  const out = await deliver(messages, options)
  return out.ok
}

/**
 * 여러 명에게 한 번에 보냅니다 — `[{ to, text }]`.
 *
 * 돌려주는 값:
 *   `{ skipped: true }`              설정이 없어 안 보냈습니다
 *   `{ ok, sent, failedTo: [번호] }`  `ok` 는 한 통이라도 받아졌는가
 *
 * 휴대폰 번호가 아닌 줄은 조용히 뺍니다. `failedTo` 에는 솔라피가 받지
 * 않은 번호만 들어갑니다.
 */
export async function sendSmsMany(list, options) {
  if (!smsConfigured()) return { skipped: true }
  const messages = sendable(list)
  if (messages.length === 0) return { ok: true, sent: 0, failedTo: [] }
  const out = await deliver(messages, options)
  const failed = new Set(out.failedTo)
  const sent = out.ok ? messages.filter((m) => !failed.has(m.to)).length : 0
  return { ok: out.ok, sent, failedTo: [...failed] }
}
