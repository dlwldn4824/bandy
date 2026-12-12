import crypto from 'node:crypto'
import nodemailer from 'nodemailer'

/**
 * 학교 메일 인증 — 동아리에 학교 딱지를 다는 유일한 자동 경로.
 *
 * 전에는 「동아리 공식 인스타그램 계정에서 코드를 밴디로 보내 주세요」 였습니다.
 * 그건 실제로는 못 합니다 — 밴디 계정이 DM 을 받아야 하고, 사람이 그걸 봐야
 * 하고, 동아리는 그동안 기다려야 합니다. 되는 척하는 인증은 없는 것만
 * 못합니다.
 *
 * 학교 메일함은 그 학교 사람만 엽니다. 그 학교가 동아리에 적힌 학교와
 * 같은지까지 봅니다 (`schoolDomains.js`). 사람 손이 안 갑니다. 학교가 없는 밴드(직장인·연합·지역)는 딱지 없이 그냥 씁니다 —
 * 딱지가 없다고 못 쓰게 하면 그 동아리들은 들어올 자리가 없습니다.
 *
 * 로그인 코드(emailAuthApi)와 **일부러 따로** 둡니다. 섞으면 동아리 인증용
 * 코드로 그 주소에 로그인할 수 있게 됩니다.
 */

/**
 * 주소 모양만 봅니다. 학교 메일인지, 그 동아리의 학교 것인지는
 * `schoolDomains.js` 가 봅니다.
 */
export const MAIL_RE = /^[^\s@]+@([a-z0-9.-]+\.[a-z]{2,})$/i

export const CODE_TTL_MS = 10 * 60 * 1000
export const MAX_ATTEMPTS = 5
export const RESEND_COOLDOWN_MS = 60 * 1000

export const mailConfigured = () =>
  Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD)

/**
 * 코드를 응답에 담아도 되는 자리인가.
 *
 * 메일 설정이 없을 때 코드를 그대로 돌려주고 있었습니다. 집에서 화면이
 * 막히지 않게 하려던 건데, 운영에서도 똑같이 돌았습니다. 그러면 남의
 * 주소로 코드를 받아 그대로 로그인합니다 — 이메일 로그인에서는 남의
 * 계정이 되고, 학교 인증에서는 아무 학교나 자기 것이 됩니다.
 *
 * 올라간 곳에서는 절대 안 됩니다. Vercel 은 운영이든 미리보기든
 * VERCEL 을 세워 두고, 미리보기도 주소만 알면 누구나 엽니다.
 */
export function canRevealCode() {
  if (process.env.VERCEL) return false
  if (process.env.NODE_ENV === 'production') return false
  return true
}

/** 주소를 같이 넣어, 다른 주소의 같은 코드로는 맞지 않게 합니다 */
export function hashCode(email, code) {
  return crypto.createHash('sha256').update(`club:${email}:${code}`).digest('hex')
}

/** Math.random 은 예측 가능합니다. 인증 코드에는 쓰면 안 됩니다. */
export function newCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
}

function body(code, clubName) {
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;max-width:420px;margin:0 auto;padding:32px 24px;color:#17181c">
  <p style="margin:0 0 6px;font-size:13px;color:#8a8f98">BANDY · 밴디</p>
  <h1 style="margin:0 0 20px;font-size:22px;letter-spacing:-0.5px">${clubName} 학교 인증</h1>
  <p style="margin:0 0 18px;font-size:14px;line-height:1.8;color:#5c616b">아래 여섯 자리를 밴디 화면에 넣어 주세요.</p>
  <p style="margin:0 0 20px;font-size:34px;font-weight:700;letter-spacing:6px">${code}</p>
  <p style="margin:0;font-size:13px;color:#8a8f98">10분 안에 넣어 주세요. 본인이 보낸 게 아니면 그냥 두시면 됩니다.</p>
</div>`
}

export async function sendSchoolCode(email, code, clubName) {
  await nodemailer
    .createTransport({
      service: 'gmail',
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    })
    .sendMail({
      from: `BANDY 밴디 <${process.env.GMAIL_USER}>`,
      to: email,
      subject: `[밴디] ${clubName} 학교 인증 코드 ${code}`,
      html: body(code, clubName),
      text: `밴디 학교 인증 코드: ${code}\n10분 안에 넣어 주세요.`,
    })
}
