import crypto from 'crypto'

/**
 * 로그인한 사람의 신원 토큰.
 *
 * 새 앱(`/ui`)에는 서버가 아는 신원이 없었습니다. 누가 누구인지를 기기 안
 * localStorage 의 `BandyUser` 하나로만 들고 있어서, 가입 신청을 서버에 붙이는
 * 순간 `userId` 를 몸통에 적어 보내는 꼴이 됩니다. 그러면 남의 id 를 적어
 * **자기 신청을 자기가 승인**할 수 있습니다. 그래서 로그인할 때 서버가 서명한
 * 쪽지를 하나 내주고, 그 뒤로는 그 쪽지에 적힌 uid 만 믿습니다.
 *
 * `adminToken.js` 와 같은 방식(HMAC)이고 비밀값도 같은 것을 돌려 쓸 수 있게
 * 두었습니다. 다른 점은 `kind` 입니다 — 운영자 토큰을 사용자 토큰 자리에
 * 넣어도 통하지 않게 서로를 구분합니다.
 */

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30 // 30일

function getSecret() {
  return (
    process.env.SESSION_TOKEN_SECRET ||
    process.env.ADMIN_TOKEN_SECRET ||
    process.env.ADMIN_ACTION_PASSWORD ||
    process.env.ADMIN_LOGIN_CODE ||
    ''
  )
}

function sign(payloadBase64) {
  return crypto.createHmac('sha256', getSecret()).update(payloadBase64).digest('base64url')
}

/** 비밀값이 없으면 null — 토큰 없이도 로그인 자체는 그대로 됩니다 */
export function issueSessionToken(uid) {
  if (!getSecret() || !uid || typeof uid !== 'string') return null
  const payload = JSON.stringify({ kind: 'user', uid, exp: Date.now() + TOKEN_TTL_MS })
  const payloadBase64 = Buffer.from(payload, 'utf8').toString('base64url')
  return `${payloadBase64}.${sign(payloadBase64)}`
}

/** 맞으면 uid, 아니면 null */
export function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !getSecret()) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null

  const [payloadBase64, signature] = parts
  const expected = sign(payloadBase64)

  const sigBuf = Buffer.from(signature)
  const expectedBuf = Buffer.from(expected)
  if (sigBuf.length !== expectedBuf.length) return null
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null

  try {
    const payload = JSON.parse(Buffer.from(payloadBase64, 'base64url').toString('utf8'))
    if (payload.kind !== 'user') return null
    if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null
    return typeof payload.uid === 'string' && payload.uid ? payload.uid : null
  } catch {
    return null
  }
}
