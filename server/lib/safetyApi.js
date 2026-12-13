import { getAdminDb, mapFirestoreError } from './firebaseAdmin.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import { verifySessionToken } from './sessionToken.js'
import { checkRateLimit, recordRateLimitFailure, getClientIp } from './rateLimit.js'
import { normalizeText, normalizeCount, randomId, toMillis } from './bandyCore.js'
import { contactInbox, mailConfigured, sendMail } from './mailer.js'

/**
 * 신고.
 *
 * 화면에는 「접수했습니다. 확인한 뒤 24시간 안에 조치합니다」 라고 적혀
 * 있었습니다. 신고는 기기 안(localStorage)에만 쌓였습니다 — 아무에게도
 * 닿지 않았고, 다른 기기로 가면 그마저 사라졌습니다. 지킬 수 없는
 * 약속을 적어 둔 것이 신고가 안 되는 것보다 나쁩니다.
 *
 * 그래서 둘을 같이 합니다. 신고가 서버에 남고(여기), 운영자 화면이
 * 그걸 봅니다(S32). 그리고 화면 글자를 **실제로 되는 것**에 맞춥니다 —
 * 밴디 운영자는 몇 명이고 당직이 없으니 「24시간」 은 못 지킵니다.
 *
 * 차단은 여기 두지 않았습니다. 차단은 보는 사람 쪽에서 거르는 일이라
 * 기기에 있어도 뜻이 있습니다 (다른 기기에서 같지 않은 건 남은 문제).
 * 신고는 받을 사람이 있어야 뜻이 생깁니다.
 */

const REPORTS_COLLECTION = 'reports'

/** 무엇을 신고하는가 — `src/new/lightui/safety/report.ts` 의 ReportKind 와 같습니다 */
const KINDS = ['message', 'guestbook', 'profile', 'club']

/** 운영자가 보고 옮기는 칸 */
const STATES = ['new', 'reviewing', 'done', 'dismissed']

const USER_ACTIONS = new Set(['report', 'contact'])
const ADMIN_ACTIONS = new Set(['admin-reports', 'admin-set-state'])

const REPORT_SCOPE = 'safety-report'
const CONTACTS_COLLECTION = 'contacts'
const CONTACT_SCOPE = 'contact-form'
const CONTACT_KINDS = new Set(['bug', 'question', 'other'])
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalizeKind(value) {
  const v = normalizeText(value, 20)
  return KINDS.includes(v) ? v : 'profile'
}

function normalizeReportState(value) {
  const v = normalizeText(value, 20)
  return STATES.includes(v) ? v : 'new'
}

/**
 * 운영자에게 보여 줄 한 줄.
 *
 * 신고한 사람의 id 는 운영자에게 보입니다 — 같은 사람이 아무나 쉰 번
 * 신고하는 것을 가릴 길이 그것뿐입니다. 신고당한 쪽에는 안 보냅니다
 * (내보내는 길 자체가 없습니다).
 */
function serializeReport(id, data = {}) {
  return {
    id,
    kind: normalizeKind(data.kind),
    targetId: data.targetId || '',
    targetName: data.targetName || '',
    reason: data.reason || '',
    detail: data.detail || '',
    byUserId: data.byUserId || '',
    state: normalizeReportState(data.state),
    at: toMillis(data.createdAt),
    handledAt: toMillis(data.handledAt),
  }
}

/**
 * 신고를 남깁니다 — 로그인한 사람만.
 *
 * 로그인을 요구하는 이유: 신고가 누구에게서 온 것인지 모르면, 한 사람이
 * 싫어하는 동아리를 수백 번 신고해도 가릴 수 없습니다. 그러면 운영자가
 * 볼 목록이 쓸 수 없게 됩니다.
 */
async function handleReport(db, body, uid, req) {
  if (!uid) return { status: 401, json: { ok: false, error: 'unauthorized' } }

  const targetId = normalizeText(body.targetId, 200)
  const reason = normalizeText(body.reason, 60)
  if (!targetId || !reason) return { status: 400, json: { ok: false, error: 'invalid_payload' } }

  const clientIp = getClientIp(req)
  const limit = await checkRateLimit(REPORT_SCOPE, clientIp, {
    maxFailures: 30,
    windowMs: 60 * 60 * 1000,
  })
  if (!limit.allowed) {
    return {
      status: 429,
      json: { ok: false, error: 'rate_limited', retryAfterMs: limit.retryAfterMs },
    }
  }
  await recordRateLimitFailure(REPORT_SCOPE, clientIp, { windowMs: 60 * 60 * 1000 })

  /**
   * 같은 사람이 같은 것을 두 번 신고하면 한 줄입니다.
   *
   * 줄을 둘 만들면 운영자 목록이 같은 신고로 찹니다. 「보냈는데 반응이
   * 없네」 하고 한 번 더 누르는 건 사람이 하는 일이라 막을 것이 아니고,
   * 세는 쪽을 고치면 됩니다.
   */
  const id = `${uid}__${targetId}`.slice(0, 200) || randomId('report')
  const ref = db.collection(REPORTS_COLLECTION).doc(id)
  const prev = await ref.get()

  const was = prev.exists ? prev.data() || {} : {}
  await ref.set(
    {
      kind: normalizeKind(body.kind),
      targetId,
      // 다시 신고할 때 이름을 안 적어 보냈으면 앞의 것을 지킵니다. 빈
      // 값으로 덮으면 운영자 목록에 「무엇을 신고한 건지」 가 사라집니다
      targetName: normalizeText(body.targetName, 80) || was.targetName || '',
      reason,
      detail: normalizeText(body.detail, 500) || was.detail || '',
      byUserId: uid,
      // 다시 신고하면 「안 본 것」 으로 되돌립니다 — 한 번 넘긴 신고가
      // 다시 올라오면 운영자가 봐야 합니다
      state: 'new',
      times: normalizeCount(prev.exists ? prev.data()?.times : 0, { fallback: 0 }) + 1,
      createdAt: prev.exists ? prev.data()?.createdAt || new Date() : new Date(),
      updatedAt: new Date(),
    },
    { merge: true }
  )

  const saved = await ref.get()
  return { status: 200, json: { ok: true, report: serializeReport(id, saved.data()) } }
}

/**
 * 마이 → 「오류 · 문의하기」.
 *
 * 받는 곳은 밴디 메일입니다(`CONTACT_EMAIL`, 없으면 보내는 데 쓰는
 * `GMAIL_USER`). 운영자 전화번호를 화면에 적지 않으려고 만든 길입니다.
 * 메일이 막혀도 문의가 사라지지 않게 먼저 `contacts` 에 남깁니다.
 * 로그인 오류로 못 들어오는 사람도 보낼 수 있어야 해서 로그인은 묻지
 * 않습니다. 대신 답장 받을 메일을 받고, 한 곳에서 시간당 다섯 번까지.
 */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch])
}

async function handleContact(db, body, uid, req) {
  const message = normalizeText(body.message, 2000)
  const replyTo = normalizeText(body.replyTo, 120)
  const kind = CONTACT_KINDS.has(body.kind) ? body.kind : 'other'
  const page = normalizeText(body.page, 200)
  if (message.length < 5) return { status: 400, json: { ok: false, error: 'message_too_short' } }
  if (replyTo && !EMAIL_RE.test(replyTo)) return { status: 400, json: { ok: false, error: 'invalid_email' } }
  if (!uid && !replyTo) return { status: 400, json: { ok: false, error: 'reply_email_required' } }

  const clientIp = getClientIp(req)
  const limit = await checkRateLimit(CONTACT_SCOPE, clientIp, { maxFailures: 5, windowMs: 60 * 60 * 1000 })
  if (!limit.allowed) {
    return { status: 429, json: { ok: false, error: 'rate_limited', retryAfterMs: limit.retryAfterMs } }
  }
  await recordRateLimitFailure(CONTACT_SCOPE, clientIp, { windowMs: 60 * 60 * 1000 })

  const id = randomId('contact')
  await db.collection(CONTACTS_COLLECTION).doc(id).set({
    kind,
    message,
    replyTo,
    page,
    byUserId: uid || '',
    state: 'new',
    createdAt: new Date(),
  })

  const to = contactInbox()
  let mailed = false
  if (to && mailConfigured()) {
    const label = kind === 'bug' ? '오류' : kind === 'question' ? '문의' : '기타'
    const lines = [
      `종류: ${label}`,
      `답장 받을 메일: ${replyTo || '(로그인한 사용자 — 메일 없음)'}`,
      `사용자 id: ${uid || '(로그인 안 함)'}`,
      `보낸 화면: ${page || '-'}`,
      '',
      message,
    ]
    try {
      await sendMail({
        to,
        subject: `[밴디 ${label}] ${message.slice(0, 40)}`,
        text: lines.join('\n'),
        html: `<pre style="font:14px/1.6 sans-serif;white-space:pre-wrap">${escapeHtml(lines.join('\n'))}</pre>`,
        ...(replyTo ? { replyTo } : {}),
      })
      mailed = true
    } catch (error) {
      // 메일이 막혀도 문의는 남아 있습니다 — 보낸 사람에게는 받았다고 말합니다
      console.warn('[contact] 메일을 못 보냈습니다', error?.message || error)
    }
  }
  await db.collection(CONTACTS_COLLECTION).doc(id).set({ mailed }, { merge: true })
  return { status: 200, json: { ok: true } }
}

/** 운영자가 봅니다 — 안 본 것부터 */
async function handleAdminReports(db, body) {
  const snap = await db.collection(REPORTS_COLLECTION).get()
  const order = { new: 0, reviewing: 1, done: 2, dismissed: 3 }
  const reports = snap.docs
    .map((d) => serializeReport(d.id, d.data()))
    .sort((a, b) => (order[a.state] - order[b.state]) || (b.at || 0) - (a.at || 0))
    .slice(0, Math.min(Math.max(normalizeCount(body.limit) || 200, 1), 500))

  return {
    status: 200,
    json: { ok: true, reports, pending: reports.filter((r) => r.state === 'new').length },
  }
}

/** 운영자가 처리 상태를 옮깁니다 */
async function handleAdminSetState(db, body) {
  const id = normalizeText(body.reportId, 200)
  const state = normalizeText(body.state, 20)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_report_id' } }
  if (!STATES.includes(state)) return { status: 400, json: { ok: false, error: 'invalid_state' } }

  const ref = db.collection(REPORTS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'report_not_found' } }

  await ref.set(
    {
      state,
      handledAt: state === 'new' ? null : new Date(),
      updatedAt: new Date(),
    },
    { merge: true }
  )
  const saved = await ref.get()
  return { status: 200, json: { ok: true, report: serializeReport(id, saved.data()) } }
}

export async function handleSafetyRequest(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })

  const { action, ...body } = req.body || {}
  const isUser = USER_ACTIONS.has(action)
  const isAdmin = ADMIN_ACTIONS.has(action)
  if (!isUser && !isAdmin) {
    return res.status(400).json({ ok: false, error: 'unknown_action' })
  }

  const bearer = getBearerToken(req)
  const hasAdminToken = verifyAdminToken(bearer)
  if (isAdmin && !hasAdminToken) {
    return res.status(401).json({ ok: false, error: 'unauthorized' })
  }
  const uid = hasAdminToken ? null : verifySessionToken(bearer)

  let db
  try {
    db = getAdminDb()
  } catch (error) {
    const status = error?.code === 'not_configured' ? 503 : 500
    return res.status(status).json({ ok: false, error: 'server_not_configured' })
  }

  try {
    let result
    switch (action) {
      case 'report':
        result = await handleReport(db, body, uid, req)
        break
      case 'contact':
        result = await handleContact(db, body, uid, req)
        break
      case 'admin-reports':
        result = await handleAdminReports(db, body)
        break
      case 'admin-set-state':
        result = await handleAdminSetState(db, body)
        break
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' })
    }
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[safetyApi] error:', error)
    const mapped = mapFirestoreError(error)
    return res.status(mapped === 'internal_error' ? 500 : 503).json({ ok: false, error: mapped })
  }
}
