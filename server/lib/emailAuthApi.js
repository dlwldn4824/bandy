import crypto from 'node:crypto'
import { mailConfigured, sendMail } from './mailer.js'
import { getAdminDb } from './firebaseAdmin.js'
import { getClientIp, checkRateLimit, recordRateLimitFailure, resetRateLimit } from './rateLimit.js'
import { issueSessionToken } from './sessionToken.js'
import { canRevealCode } from './schoolMail.js'
import { USERS_COLLECTION } from './userRecord.js'

/**
 * 이메일 로그인 — 인증 코드 보내기 · 맞춰 보기.
 *
 * 예매 안내 메일(sendEmailApi)은 관리자 토큰이 있어야 쓰는데, 가입 인증은
 * 로그인 전에 불러야 해서 따로 둡니다. 로그인 없이 열려 있는 입구라
 * 막아야 할 게 셋입니다.
 *
 *  1. **코드를 그대로 저장하지 않습니다.** 해시만 둡니다. DB 를 들여다봐도
 *     남의 코드로 들어갈 수 없게.
 *  2. **보내는 횟수를 제한합니다.** 같은 주소로 1분에 한 번, 같은 IP 에서
 *     한 시간에 열 번. 안 막으면 남의 메일함에 코드를 퍼부을 수 있습니다.
 *  3. **맞춰 보는 횟수도 제한합니다.** 다섯 번 틀리면 그 코드는 버립니다.
 *     여섯 자리는 100만 가지뿐이라 무제한이면 금방 뚫립니다.
 *
 * 코드는 응답으로 돌려주지 않습니다 — 메일을 받은 사람만 알아야 합니다.
 * 다만 메일 설정이 없으면 화면 흐름이 막히므로, 그때만 돌려줍니다.
 */

const COLLECTION = 'emailAuthCodes'
const CODE_TTL_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 5
const RESEND_COOLDOWN_MS = 60 * 1000

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function hashCode(email, code) {
  // 주소를 같이 넣어, 다른 주소의 같은 코드로는 맞지 않게 합니다
  return crypto.createHash('sha256').update(`${email}:${code}`).digest('hex')
}

function newCode() {
  // Math.random 은 예측 가능합니다. 인증 코드에는 쓰면 안 됩니다.
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
}

/** 주소를 문서 id 로 — 그대로 쓰면 점·슬래시가 경로가 됩니다 */
const docIdFor = (email) => crypto.createHash('sha256').update(email).digest('hex').slice(0, 40)

function mailBody(code) {
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;max-width:420px;margin:0 auto;padding:32px 24px;color:#17181c">
  <p style="margin:0 0 6px;font-size:13px;color:#8a8f98">BANDY · 밴디</p>
  <h1 style="margin:0 0 20px;font-size:22px;letter-spacing:-0.5px">인증 코드</h1>
  <p style="margin:0 0 18px;font-size:14px;line-height:1.8;color:#5c616b">
    아래 6자리를 밴디 화면에 입력해 주세요.
  </p>
  <p style="margin:0 0 18px;padding:16px;background:#f5f5f6;border-radius:14px;
            font-size:30px;font-weight:800;letter-spacing:8px;text-align:center">${code}</p>
  <p style="margin:0;font-size:12.5px;line-height:1.75;color:#8a8f98">
    10분 안에 넣어야 합니다. 요청한 적이 없다면 이 메일은 그냥 버리셔도 됩니다 —
    누군가 주소를 잘못 적었을 뿐이고, 이 메일만으로는 아무 일도 일어나지 않습니다.
  </p>
</div>`
}

async function sendCode(req, res) {
  const email = String(req.body?.email || '').trim().toLowerCase()
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ success: false, error: 'invalid_email' })
  }

  const ip = getClientIp(req)
  const ipGate = await checkRateLimit('emailAuthSendIp', ip, {
    maxFailures: 10,
    windowMs: 60 * 60 * 1000,
  })
  if (!ipGate.allowed) {
    return res.status(429).json({ success: false, error: 'too_many_requests' })
  }

  let db
  try {
    db = getAdminDb()
  } catch {
    return res.status(503).json({ success: false, error: 'server_not_configured' })
  }

  const ref = db.collection(COLLECTION).doc(docIdFor(email))
  const now = Date.now()

  const existing = await ref.get()
  if (existing.exists) {
    const sentAt = existing.data()?.sentAt ?? 0
    if (now - sentAt < RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (now - sentAt)) / 1000)
      return res.status(429).json({ success: false, error: 'cooldown', retryAfterSec: waitSec })
    }
  }

  const code = newCode()
  await ref.set({
    email,
    codeHash: hashCode(email, code),
    sentAt: now,
    expiresAt: now + CODE_TTL_MS,
    attempts: 0,
  })

  if (!mailConfigured()) {
    await recordRateLimitFailure('emailAuthSendIp', ip, { windowMs: 60 * 60 * 1000 })
    // 집에서는 코드를 돌려줘 화면을 이어 볼 수 있게 합니다. 올라간 곳에서
    // 그러면 남의 주소로 코드를 받아 그대로 그 사람이 됩니다.
    if (canRevealCode()) {
      return res.status(200).json({ success: true, delivered: false, devCode: code })
    }
    return res.status(503).json({ success: false, error: 'email_not_configured' })
  }

  try {
    await sendMail({
      to: email,
      subject: `[밴디] 인증 코드 ${code}`,
      html: mailBody(code),
      text: `밴디 인증 코드: ${code}\n10분 안에 입력해 주세요.`,
    })
  } catch {
    return res.status(502).json({ success: false, error: 'send_failed' })
  }

  await recordRateLimitFailure('emailAuthSendIp', ip, { windowMs: 60 * 60 * 1000 })
  return res.status(200).json({ success: true, delivered: true })
}

/**
 * 보낸 코드와 맞춰 보고, 맞으면 버립니다.
 *
 * **로그인과 「내 메일 확인」 둘이 같이 씁니다.** 로그인은 이게 맞으면
 * 쪽지를 내주고, 메일 확인은 이미 로그인한 사람의 줄에 확인한 때를 적습니다.
 * 코드를 맞춰 보는 규칙(만기·시도 횟수·시간 일정한 비교)을 한 군데만
 * 두려고 떼어 냈습니다 — 두 벌이면 한쪽만 고치는 날이 옵니다.
 *
 * 쪽지는 여기서 안 내줍니다. 부르는 쪽이 자기 신원으로 알아서 합니다.
 */
export async function consumeEmailCode(db, rawEmail, rawCode) {
  const email = String(rawEmail || '').trim().toLowerCase()
  const code = String(rawCode || '').trim()
  if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
    return { ok: false, status: 400, error: 'invalid_input' }
  }

  const ref = db.collection(COLLECTION).doc(docIdFor(email))
  const snap = await ref.get()
  if (!snap.exists) return { ok: false, status: 400, error: 'no_pending_code' }

  const data = snap.data() || {}
  if (Date.now() > (data.expiresAt ?? 0)) {
    await ref.delete()
    return { ok: false, status: 400, error: 'expired' }
  }
  if ((data.attempts ?? 0) >= MAX_ATTEMPTS) {
    await ref.delete()
    return { ok: false, status: 429, error: 'too_many_attempts' }
  }

  // 길이가 같은 두 해시를 시간 일정하게 견줍니다 — 글자별로 비교하면
  // 걸린 시간으로 몇 자리까지 맞았는지가 새어 나갑니다.
  const given = Buffer.from(hashCode(email, code), 'hex')
  const want = Buffer.from(String(data.codeHash || ''), 'hex')
  const ok = given.length === want.length && crypto.timingSafeEqual(given, want)

  if (!ok) {
    await ref.update({ attempts: (data.attempts ?? 0) + 1 })
    return { ok: false, status: 400, error: 'wrong_code' }
  }

  // 한 번 쓴 코드는 바로 버립니다
  await ref.delete()
  return { ok: true, email }
}

async function verifyCode(req, res) {
  let db
  try {
    db = getAdminDb()
  } catch {
    return res.status(503).json({ success: false, error: 'server_not_configured' })
  }

  const out = await consumeEmailCode(db, req.body?.email, req.body?.code)
  if (!out.ok) return res.status(out.status).json({ success: false, error: out.error })

  await resetRateLimit('emailAuthSendIp', getClientIp(req))

  // 로그인 횟수 — 가입을 끝낸(줄이 있는) 사람만 셉니다. 못 세도 로그인은 됩니다
  try {
    const user = db.collection(USERS_COLLECTION).doc(`email:${out.email}`)
    const snap = await user.get()
    if (snap.exists) await user.update({ loginCount: (Number(snap.data()?.loginCount) || 0) + 1, lastLoginAt: new Date() })
  } catch {
    /* 세는 것보다 로그인이 먼저입니다 */
  }

  // 클라이언트가 쓰는 id 와 같은 값으로 서명합니다 (`email:<주소>`) — 다르면
  // 로그인한 사람과 신청한 사람이 서버에서 다른 사람이 됩니다.
  return res
    .status(200)
    .json({ success: true, email: out.email, token: issueSessionToken(`email:${out.email}`) })
}

export async function handleEmailAuthRequest(req, res, action) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'method_not_allowed' })
  }
  if (action === 'send') return sendCode(req, res)
  if (action === 'verify') return verifyCode(req, res)
  return res.status(404).json({ success: false, error: 'not_found' })
}
