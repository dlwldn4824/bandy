import { mailConfigured, sendMail } from './mailer.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'

export async function handleSendEmailRequest(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'method_not_allowed' })
  }

  const token = getBearerToken(req)
  if (!verifyAdminToken(token)) {
    return res.status(401).json({ success: false, error: 'unauthorized' })
  }

  try {
    const { to, toName, subject, html, text } = req.body || {}

    if (!to || !toName) {
      return res.status(400).json({ success: false, error: '받는 사람 정보가 필요합니다.' })
    }

    if (!mailConfigured()) {
      return res.status(503).json({ success: false, error: 'email_not_configured' })
    }

    const via = await sendMail({
      to,
      subject: subject || '공연 예매 안내',
      html,
      text: text || (typeof html === 'string' ? html.replace(/<[^>]*>/g, '') : ''),
    })
    return res.status(200).json({ success: true, via })
  } catch (error) {
    console.error('[sendEmailApi] error:', error)
    return res.status(500).json({
      success: false,
      error: error.message || '이메일 전송에 실패했습니다.',
    })
  }
}
