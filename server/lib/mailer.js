import nodemailer from 'nodemailer'

/**
 * 메일 보내기 — 한 곳.
 *
 * 전에는 세 군데(이메일 로그인, 학교 인증, 옛 send-email)가 저마다 개인
 * Gmail 로 보냈습니다. Gmail 은 하루에 보낼 수 있는 수가 정해져 있어서,
 * 가입이 몰리는 날 그 수를 넘으면 그날 남은 사람은 로그인 코드를 못
 * 받습니다. 받는 쪽에서도 개인 주소에서 온 코드 메일은 스팸으로 빠지기
 * 쉽습니다.
 *
 * 이제 메일 발송 서비스(Resend)가 있으면 그쪽으로 보내고, 실패하면 Gmail 로
 * 한 번 더 보냅니다. 둘 중 하나만 있어도 됩니다.
 *
 *   RESEND_API_KEY   Resend 의 API 키
 *   MAIL_FROM        보내는 사람. Resend 에서 확인한 도메인의 주소여야 합니다
 *                    예: BANDY 밴디 <보낼주소@확인한도메인>
 *   GMAIL_USER · GMAIL_APP_PASSWORD   지금까지 쓰던 Gmail (예비)
 */

const env = () => process.env
const resendReady = () => Boolean(env().RESEND_API_KEY && env().MAIL_FROM)
const gmailReady = () => Boolean(env().GMAIL_USER && env().GMAIL_APP_PASSWORD)

/** 문의가 도착할 밴디 메일 — 따로 정했으면 그쪽, 아니면 보내는 데 쓰는 Gmail */
export const contactInbox = () => (env().CONTACT_EMAIL || env().GMAIL_USER || '').trim()

/** 보낼 길이 하나라도 있는가 */
export const mailConfigured = () => resendReady() || gmailReady()

async function viaResend({ to, subject, html, text, replyTo }) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env().RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env().MAIL_FROM, to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      const detail = await res.json().catch(() => ({}))
      const e = new Error(`resend ${res.status} ${detail?.name || ''}`.trim())
      e.status = res.status
      throw e
    }
  } finally {
    clearTimeout(timer)
  }
}

let gmail = null
async function viaGmail({ to, subject, html, text, replyTo }) {
  // 연결을 한 번만 만듭니다 — 보낼 때마다 새로 맺으면 몰릴 때 느려집니다
  if (!gmail) {
    gmail = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: env().GMAIL_USER, pass: env().GMAIL_APP_PASSWORD },
    })
  }
  await gmail.sendMail({ from: `BANDY 밴디 <${env().GMAIL_USER}>`, to, subject, html, text, ...(replyTo ? { replyTo } : {}) })
}

let senders = { resend: viaResend, gmail: viaGmail }

/** 시험에서 실제로 보내는 자리를 바꿔 끼웁니다 */
export function setMailSenders(next) {
  senders = next ? { ...senders, ...next } : { resend: viaResend, gmail: viaGmail }
}

/**
 * 메일 한 통. 못 보내면 던집니다 — 로그인 코드는 못 보냈다고 화면에
 * 말해야 합니다.
 *
 * @returns {Promise<'resend' | 'gmail'>} 어느 길로 보냈는지
 */
export async function sendMail(mail) {
  let first = null
  if (resendReady()) {
    try {
      await senders.resend(mail)
      return 'resend'
    } catch (error) {
      // 하루 한도를 넘었거나 서비스가 잠깐 넘어졌으면 Gmail 로 한 번 더
      first = error
      console.warn('[mail] Resend 로 못 보냈습니다', error?.status || error?.message || error)
    }
  }
  if (gmailReady()) {
    await senders.gmail(mail)
    return 'gmail'
  }
  if (first) throw first
  const e = new Error('mail_not_configured')
  e.code = 'not_configured'
  throw e
}
