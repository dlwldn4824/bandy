import { getAdminDb, mapFirestoreError } from './firebaseAdmin.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import { getClientIp, checkRateLimit, recordRateLimitFailure } from './rateLimit.js'

const COLLECTION = 'analytics_events'
const MAX_EVENTS = 5000

const PUBLIC_ACTIONS = new Set(['track'])
const ADMIN_ACTIONS = new Set(['list'])

/** 한 번에 받는 건수 — 클라이언트의 묶음 크기와 같습니다 */
const MAX_BATCH = 20
/** 적어 둘 칸과 길이. 여기 없는 칸은 버립니다 */
const FIELDS = {
  eventName: 80,
  userId: 128,
  sessionId: 128,
  userRole: 32,
  pagePath: 200,
  deviceType: 32,
  performanceId: 128,
  clientId: 128,
}

/**
 * 들어온 한 건을 적어 둘 모양으로 깎습니다.
 *
 * 전에는 `{...event}` 로 통째로 받았습니다. 로그인도 필요 없는 길이라
 * 아무 칸이나 아무 길이로 넣을 수 있었습니다 — 1MB 짜리 문서를
 * 끝없이 쌓아 남의 저장소와 요금을 쓰는 자리였습니다.
 */
function clean(event) {
  if (!event || typeof event !== 'object') return null
  const out = {}
  for (const [key, max] of Object.entries(FIELDS)) {
    const v = event[key]
    if (typeof v === 'string' && v) out[key] = v.slice(0, max)
  }
  if (!out.eventName) return null
  if (typeof event.isEventDay === 'boolean') out.isEventDay = event.isEventDay
  if (Number.isFinite(event.createdAtClient)) out.createdAtClient = event.createdAtClient

  // properties 는 모양이 정해져 있지 않습니다. 칸 수와 길이만 제한합니다.
  if (event.properties && typeof event.properties === 'object' && !Array.isArray(event.properties)) {
    const props = {}
    for (const [k, v] of Object.entries(event.properties).slice(0, 20)) {
      const key = String(k).slice(0, 40)
      if (typeof v === 'string') props[key] = v.slice(0, 200)
      else if (typeof v === 'number' || typeof v === 'boolean') props[key] = v
      else if (Array.isArray(v)) props[key] = v.slice(0, 20).map((x) => String(x).slice(0, 80))
    }
    out.properties = props
  }
  return out
}

async function handleTrack(db, body) {
  const raw = Array.isArray(body.events) ? body.events : body.event ? [body.event] : []
  if (raw.length === 0) {
    return { status: 400, json: { ok: false, error: 'invalid_payload' } }
  }

  // 묶음 하나로 몇 만 건을 쓰게 두면, 요청 한 번이 요금 한 뭉치가 됩니다
  const events = raw.slice(0, MAX_BATCH).map(clean).filter(Boolean)
  if (events.length === 0) {
    return { status: 400, json: { ok: false, error: 'invalid_payload' } }
  }

  const batch = db.batch()
  const now = new Date()
  events.forEach((event) => {
    batch.set(db.collection(COLLECTION).doc(), { ...event, timestamp: now })
  })
  await batch.commit()

  return { status: 200, json: { ok: true, count: events.length } }
}

async function handleList(db) {
  const snap = await db
    .collection(COLLECTION)
    .orderBy('timestamp', 'desc')
    .limit(MAX_EVENTS)
    .get()
    .catch(async () => {
      const fallback = await db.collection(COLLECTION).limit(MAX_EVENTS).get()
      return fallback
    })

  const events = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
  return { status: 200, json: { ok: true, events, truncated: snap.size >= MAX_EVENTS } }
}

export async function handleAnalyticsRequest(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })

  const { action, ...body } = req.body || {}
  if (!PUBLIC_ACTIONS.has(action) && !ADMIN_ACTIONS.has(action)) {
    return res.status(400).json({ ok: false, error: 'unknown_action' })
  }

  if (ADMIN_ACTIONS.has(action)) {
    const token = getBearerToken(req)
    if (!verifyAdminToken(token)) {
      return res.status(401).json({ ok: false, error: 'unauthorized' })
    }
  }

  // 누구나 쓸 수 있는 길입니다. 한 곳에서 끝없이 밀어 넣으면 남의
  // 저장소와 요금이 나갑니다. 사람이 쓰는 속도보다 넉넉히 둡니다.
  if (action === 'track') {
    const ip = getClientIp(req)
    const limit = { maxFailures: 300, windowMs: 15 * 60 * 1000 }
    const gate = await checkRateLimit('analytics-track', ip, limit)
    if (!gate.allowed) {
      return res.status(429).json({ ok: false, error: 'rate_limited' })
    }
    void recordRateLimitFailure('analytics-track', ip, limit)
  }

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
      case 'track':
        result = await handleTrack(db, body)
        break
      case 'list':
        result = await handleList(db)
        break
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' })
    }
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[analyticsApi] error:', error)
    const mapped = mapFirestoreError(error)
    return res.status(mapped === 'internal_error' ? 500 : 503).json({ ok: false, error: mapped })
  }
}
