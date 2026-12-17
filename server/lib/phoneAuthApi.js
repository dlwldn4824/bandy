/*
  이 파일은 서버에서만 돕니다. eslint 설정은 브라우저 쪽을 보고 있어서
  Node 전역을 모르는데, 그걸 그냥 두면 오류 수가 늘어납니다.
  설정을 건드리는 대신 이 파일에만 알려 줍니다 — 설정은 다른 세션도
  함께 쓰는 것이라 제가 손댈 자리가 아닙니다.
*/
/* global Buffer */

import crypto from 'node:crypto'
import { getClientIp, checkRateLimit, recordRateLimitFailure } from './rateLimit.js'
import { canRevealCode } from './schoolMail.js'
import { smsConfigured, digitsOf, looksLikeMobile, sendSms } from './sms.js'

// 번호를 다듬는 함수와 설정 확인은 문자 모듈로 옮겼습니다. 이 파일에서
// 꺼내 쓰던 자리가 그대로 돌게 이름은 여기서도 내보냅니다.
export { smsConfigured, digitsOf, looksLikeMobile }

/**
 * 전화번호 확인 — 여섯 자리를 문자로 보내고 맞춰 봅니다.
 *
 * **이것은 「번호 확인」이고 「본인확인」이 아닙니다.** 둘은 법적으로 다른
 * 일입니다. 이름·생년월일을 통신사 정보와 대조하는 본인확인은 정보통신망법
 * 제23조의3 에 따라 지정받은 본인확인기관만 할 수 있습니다. 여기서 보는
 * 것은 「이 번호를 지금 들고 있는가」 하나뿐이라 그 지정이 필요하지
 * 않습니다. 그래서 이름도 생년월일도 묻지 않습니다 — 물으면 안 됩니다.
 * (docs/송금확인-전화인증.md)
 *
 * 메일 확인(emailAuthApi)과 같은 모양입니다. 막아야 할 것도 같습니다:
 *
 *  1. **코드를 그대로 저장하지 않습니다.** 해시만 둡니다
 *  2. **보내는 횟수를 제한합니다.** 같은 번호로 1분에 한 번, 같은 IP 에서
 *     한 시간에 열 번. 문자는 건당 돈이 나가므로 안 막으면 남의 번호에
 *     코드를 퍼부으면서 우리 충전금이 같이 빠집니다
 *  3. **맞춰 보는 횟수도 제한합니다.** 다섯 번 틀리면 그 코드는 버립니다
 *
 * 문자 설정(`SOLAPI_*`)이 없으면 **번호 확인만 안 되고 나머지는 그대로
 * 돌아갑니다.** 예매에 연락처가 필수가 됐는데, 키 하나 없다고 예매까지
 * 막히면 안 됩니다.
 */

const COLLECTION = 'phoneAuthCodes'
const CODE_TTL_MS = 5 * 60 * 1000
const MAX_ATTEMPTS = 5
const RESEND_COOLDOWN_MS = 60 * 1000
const SEND_IP_SCOPE = 'phoneAuthSendIp'
const SEND_IP_WINDOW_MS = 60 * 60 * 1000
const SEND_IP_MAX = 10

function hashCode(phone, code) {
  // 번호를 같이 넣어, 다른 번호의 같은 코드로는 맞지 않게 합니다
  return crypto.createHash('sha256').update(`phone:${phone}:${code}`).digest('hex')
}

function newCode() {
  // Math.random 은 예측 가능합니다. 인증 코드에는 쓰면 안 됩니다.
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
}

/** 번호를 문서 id 로 — 번호를 그대로 문서 이름에 쓰면 목록만 봐도 다 읽힙니다 */
const docIdFor = (phone) => crypto.createHash('sha256').update(phone).digest('hex').slice(0, 40)

/**
 * 인증번호 문자.
 *
 * 90바이트를 넘으면 SMS 가 아니라 LMS 로 넘어가 요금이 뜁니다. 짧게 둡니다.
 * 서명과 전송은 `sms.js` 에 있습니다 — 예매 알림 문자와 같이 씁니다.
 */
const codeText = (code) => `[밴디] 인증번호 ${code}\n5분 안에 입력해 주세요.`

/**
 * 코드를 보냅니다.
 *
 * 설정이 없으면 집에서는 코드를 돌려주고(화면을 이어 볼 수 있게), 올라간
 * 곳에서는 「지금은 못 한다」고 말합니다. 올라간 곳에서 코드를 돌려주면
 * 남의 번호로 코드를 받아 그 번호가 자기 것인 척할 수 있습니다.
 */
export async function sendPhoneCode(db, req, rawPhone) {
  const phone = digitsOf(rawPhone)
  if (!looksLikeMobile(phone)) {
    return { status: 400, json: { ok: false, error: 'invalid_phone' } }
  }

  const ip = getClientIp(req)
  const gate = await checkRateLimit(SEND_IP_SCOPE, ip, {
    maxFailures: SEND_IP_MAX,
    windowMs: SEND_IP_WINDOW_MS,
  })
  if (!gate.allowed) {
    return { status: 429, json: { ok: false, error: 'too_many_requests' } }
  }

  const ref = db.collection(COLLECTION).doc(docIdFor(phone))
  const now = Date.now()

  const existing = await ref.get()
  if (existing.exists) {
    const sentAt = existing.data()?.sentAt ?? 0
    if (now - sentAt < RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (now - sentAt)) / 1000)
      return { status: 429, json: { ok: false, error: 'cooldown', retryAfterSec: waitSec } }
    }
  }

  const code = newCode()
  await ref.set({
    // 번호 자체는 남겨 둡니다 — 누구에게 보냈는지 모르면 문의를 받을 수
    // 없습니다. 문서 이름은 해시라서 목록만으로는 안 읽힙니다.
    phone,
    codeHash: hashCode(phone, code),
    sentAt: now,
    expiresAt: now + CODE_TTL_MS,
    attempts: 0,
  })

  if (!smsConfigured()) {
    await recordRateLimitFailure(SEND_IP_SCOPE, ip, { windowMs: SEND_IP_WINDOW_MS })
    if (canRevealCode()) {
      return { status: 200, json: { ok: true, delivered: false, devCode: code } }
    }
    return { status: 503, json: { ok: false, error: 'sms_not_configured' } }
  }

  // 인증번호는 사람이 화면 앞에서 기다리는 문자라 조금 더 기다려 줍니다
  const sent = await sendSms(phone, codeText(code), { timeoutMs: 8000 })
  if (sent !== true) {
    return { status: 502, json: { ok: false, error: 'send_failed' } }
  }

  await recordRateLimitFailure(SEND_IP_SCOPE, ip, { windowMs: SEND_IP_WINDOW_MS })
  return { status: 200, json: { ok: true, delivered: true } }
}

/**
 * 보낸 코드와 맞춰 보고, 맞으면 버립니다.
 *
 * 쪽지는 여기서 안 내줍니다 — 부르는 쪽이 자기 신원으로 알아서 합니다.
 * 메일 쪽에서 그걸 안 갈라 둔 탓에, 카카오로 들어온 사람이 메일을
 * 확인하면 서버에서 다른 사람이 되는 일이 있었습니다.
 */
export async function consumePhoneCode(db, rawPhone, rawCode) {
  const phone = digitsOf(rawPhone)
  const code = String(rawCode || '').trim()
  if (!looksLikeMobile(phone) || !/^\d{6}$/.test(code)) {
    return { ok: false, status: 400, error: 'invalid_input' }
  }

  const ref = db.collection(COLLECTION).doc(docIdFor(phone))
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
  const given = Buffer.from(hashCode(phone, code), 'hex')
  const want = Buffer.from(String(data.codeHash || ''), 'hex')
  const ok = given.length === want.length && crypto.timingSafeEqual(given, want)

  if (!ok) {
    await ref.update({ attempts: (data.attempts ?? 0) + 1 })
    return { ok: false, status: 400, error: 'wrong_code' }
  }

  await ref.delete()
  return { ok: true, phone }
}
