import { getAdminDb, mapFirestoreError } from './firebaseAdmin.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import { verifySessionToken } from './sessionToken.js'
import { CLUB_MEMBERS_COLLECTION, memberDocId } from './clubJoinsApi.js'
import {
  CLUB_EVENTS_COLLECTION,
  normalizeText,
  randomId,
  toMillis,
} from './bandyCore.js'

/**
 * 공연 당일 공지.
 *
 * 공연 당일 화면(S19)에는 「공지 쓰기」 가 있고, 올리면 「참여 동아리 모두에게
 * 알림이 갑니다」 라고 적혀 있었습니다. 그런데 **어디에도 안 갔습니다.**
 * 올린 공지는 그 화면의 상태로만 남아서, 새로 고치면 사라졌습니다. 공연
 * 당일에 「집합 시간 30분 당겼습니다」 를 올리고 화면을 닫으면 그걸로 끝인
 * 자리였습니다.
 *
 * 그래서 올린 것을 서버에 남깁니다. 알림을 보내는 길은 아직 없으므로
 * 화면 글자도 거기에 맞췄습니다 — 「알림이 갑니다」 대신 「이 화면에
 * 뜹니다」.
 *
 * 쓰는 것은 그 공연을 올린 동아리의 운영진만. 읽는 것은 공연을 볼 수 있는
 * 사람이면 누구나입니다 — 참여 동아리 부원이 들어와 봐야 하는 글인데,
 * 누가 참여 동아리인지는 아직 서버가 모릅니다(라인업 모델이 없습니다).
 */

export const SHOW_NOTICES_COLLECTION = 'showNotices'

const PUBLIC_ACTIONS = new Set(['list'])
const CLUB_ACTIONS = new Set(['add', 'remove'])

/** 한 공연에 쌓을 수 있는 공지 수 — 넘치면 오래된 것부터 지웁니다 */
const MAX_PER_SHOW = 100

function serializeNotice(id, data = {}) {
  return {
    id,
    eventId: data.eventId || '',
    clubId: data.clubId || '',
    by: data.by || '',
    title: data.title || '',
    body: data.body || '',
    pinned: data.pinned === true,
    createdAt: toMillis(data.createdAt),
  }
}

/**
 * 이 사람이 그 공연을 올린 동아리의 운영진인가.
 *
 * 공연 문서에서 동아리를 읽습니다 — 몸통에 적어 보낸 동아리를 믿으면
 * 자기 동아리를 하나 만들어 남의 공연에 공지를 올릴 수 있습니다.
 */
async function requireHost(db, body, uid) {
  const eventId = normalizeText(body.eventId, 120)
  if (!eventId) return { error: { status: 400, json: { ok: false, error: 'invalid_event_id' } } }

  const snap = await db.collection(CLUB_EVENTS_COLLECTION).doc(eventId).get()
  if (!snap.exists) return { error: { status: 404, json: { ok: false, error: 'event_not_found' } } }
  const clubId = snap.data()?.clubId || ''
  const clubName = snap.data()?.clubName || ''

  if (body.__adminOverride === true) return { eventId, clubId, clubName }
  if (!uid) return { error: { status: 401, json: { ok: false, error: 'unauthorized' } } }

  const member = await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).get()
  if (!member.exists || member.data()?.role !== 'manager') {
    return { error: { status: 403, json: { ok: false, error: 'not_a_manager' } } }
  }
  return { eventId, clubId, clubName: clubName || member.data()?.clubName || '' }
}

async function handleList(db, body) {
  const eventId = normalizeText(body.eventId, 120)
  if (!eventId) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const snap = await db
    .collection(SHOW_NOTICES_COLLECTION)
    .where('eventId', '==', eventId)
    .limit(MAX_PER_SHOW)
    .get()

  const notices = snap.docs
    .map((doc) => serializeNotice(doc.id, doc.data()))
    // 고정한 것이 먼저, 그 다음은 새것부터
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      return (b.createdAt || 0) - (a.createdAt || 0)
    })

  return { status: 200, json: { ok: true, notices } }
}

async function handleAdd(db, body, uid) {
  const access = await requireHost(db, body, uid)
  if (access.error) return access.error

  const title = normalizeText(body.title, 40)
  if (!title) return { status: 400, json: { ok: false, error: 'invalid_title' } }

  const id = randomId('notice')
  const ref = db.collection(SHOW_NOTICES_COLLECTION).doc(id)
  await ref.set({
    eventId: access.eventId,
    clubId: access.clubId,
    by: access.clubName,
    title,
    body: normalizeText(body.body, 1000),
    pinned: body.pinned === true,
    createdAt: new Date(),
  })

  const saved = await ref.get()
  return { status: 200, json: { ok: true, notice: serializeNotice(saved.id, saved.data()) } }
}

/** 잘못 올린 공지를 지웁니다 — 공연 당일에 틀린 시간이 남아 있으면 안 됩니다 */
async function handleRemove(db, body, uid) {
  const access = await requireHost(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.noticeId, 160)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_notice_id' } }

  const ref = db.collection(SHOW_NOTICES_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 200, json: { ok: true, deleted: true } }
  if (snap.data()?.eventId !== access.eventId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  await ref.delete()
  return { status: 200, json: { ok: true, deleted: true } }
}

export async function handleShowNoticesRequest(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })

  const { action, ...body } = req.body || {}
  delete body.__adminOverride

  const isPublic = PUBLIC_ACTIONS.has(action)
  const isClub = CLUB_ACTIONS.has(action)
  if (!isPublic && !isClub) {
    return res.status(400).json({ ok: false, error: 'unknown_action' })
  }

  const bearer = getBearerToken(req)
  const hasAdminToken = verifyAdminToken(bearer)
  if (isClub && hasAdminToken) body.__adminOverride = true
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
      case 'list':
        result = await handleList(db, body)
        break
      case 'add':
        result = await handleAdd(db, body, uid)
        break
      case 'remove':
        result = await handleRemove(db, body, uid)
        break
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' })
    }
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[showNoticesApi] error:', error)
    const mapped = mapFirestoreError(error)
    return res.status(mapped === 'internal_error' ? 500 : 503).json({ ok: false, error: mapped })
  }
}
