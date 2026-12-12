import { getAdminDb, mapFirestoreError } from './firebaseAdmin.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import { verifySessionToken } from './sessionToken.js'
import { CLUB_MEMBERS_COLLECTION, memberDocId } from './clubJoinsApi.js'
import {
  CLUB_EVENTS_COLLECTION,
  normalizeText,
  normalizeCount,
  randomId,
  slugify,
  toMillis,
} from './bandyCore.js'

/**
 * 공연장이 비워 둔 날, 그리고 그 날에 들어온 동아리 지원.
 *
 * 밴디의 절반이 이 길인데 **서버가 아예 없었습니다.** 공연장 쪽 화면(L3)에는
 * 지원한 팀 목록이 그려져 있었지만 적어 둔 값이었고, 날을 올리는 길은
 * 설명 시트 하나뿐이었습니다. 동아리 쪽 화면(S30)도 적어 둔 날 다섯 개를
 * 데모에서만 보여 주고, 「지원하기」 는 기기 안에만 남았습니다
 * (`shows/applications.ts` 가 그렇게 적어 두고 있었습니다). 그래서 공연장이
 * 날을 올려도 동아리가 못 봤고, 동아리가 지원해도 공연장에 안 닿았습니다.
 *
 * 여기서 두 모음을 둡니다.
 *
 *   venueOpenDays          — 공연장이 올린 날 하나
 *   venueDayApplications   — 그 날에 동아리가 보낸 지원 하나
 *
 * 신원은 다른 길과 같습니다 — `Authorization: Bearer <세션 토큰>` 의 uid 로
 * `clubMembers` 를 보고 운영진인지 봅니다. 몸통에 적어 보낸 id 는 믿지
 * 않습니다. 공연장 확인은 `clubMembers` 의 `kind: 'venue'` 문서로만 합니다
 * (공연장은 `clubs` 문서가 없어서, `clubs` 를 보면 전부 막힙니다).
 *
 * ── 공연장 쪽 액션은 **기다리는 중입니다** (2026-12-12 결정) ──
 *
 * 이 파일을 만든 뒤에 공연장 로그인이 없어졌습니다 (a33cbb9 — 공연장은
 * 사람의 종류가 아니라 장소입니다). `claim-venue` 가 없으니 `kind: 'venue'`
 * 문서를 새로 만들 길이 없고, 그래서 아래 VENUE_ACTIONS 는 지금 **운영자
 * 토큰으로만** 열립니다. 부르는 화면도 없습니다.
 *
 * 잊은 것이 아니라 정한 것입니다: **공연장이 가입하기 시작하면 그때
 * 잇습니다.** 그때 할 일은 둘입니다 — 공연장이 누구인지 정하는 길
 * (`requireVenue` 한 곳만 바꾸면 됩니다)과, 날을 올리는 화면
 * (`venues/days.ts` 의 `useVenueDays` 가 그 화면을 기다리고 있습니다).
 * 동아리 쪽(`list` · `apply` · `withdraw` · `my-applications`)은 지금도
 * 그대로 돌고, S30 이 씁니다.
 */

export const VENUE_OPEN_DAYS_COLLECTION = 'venueOpenDays'
export const VENUE_DAY_APPLICATIONS_COLLECTION = 'venueDayApplications'

/** 누구나 볼 수 있는 것 — 어떤 날이 비어 있는지 */
const PUBLIC_ACTIONS = new Set(['list'])
/** 공연장 운영진만 */
const VENUE_ACTIONS = new Set(['mine', 'upsert', 'set-open', 'delete', 'applications', 'respond'])
/** 동아리 운영진만 */
const CLUB_ACTIONS = new Set(['apply', 'withdraw', 'my-applications'])

/** 지원이 거쳐 가는 상태 */
const APPLICATION_STATES = ['pending', 'accepted', 'rejected', 'withdrawn']

/** 한 번에 내주는 날 수 — 목록이 끝없이 길어지지 않게 */
const LIST_LIMIT = 60

function normalizeStatus(value) {
  return APPLICATION_STATES.includes(value) ? value : 'pending'
}

/**
 * 공연장 몫은 **티켓 매출의 비율**입니다 (대관료가 아닙니다).
 * 100 을 넘기면 동아리가 돈을 내고 공연하는 셈이라 거기서 끊습니다.
 */
function normalizeCut(value) {
  return normalizeCount(value, { min: 0, max: 100, fallback: 0 })
}

function serializeOpenDay(id, data = {}, { appliedCount = 0, acceptedCount = 0 } = {}) {
  return {
    id,
    venueId: data.venueId || '',
    venueName: data.venueName || '',
    region: data.region || '',
    at: toMillis(data.at),
    /** 들어가는 사람 수 — 0 이면 아직 안 적은 것입니다 */
    cap: normalizeCount(data.cap, { max: 100000 }),
    /** 공연장이 가져가는 티켓 매출 비율(%) */
    cut: normalizeCut(data.cut),
    gear: data.gear || '',
    note: data.note || '',
    /** 공개를 내리면 동아리 쪽 목록에서 빠집니다 */
    open: data.open !== false,
    appliedCount,
    acceptedCount,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  }
}

function serializeApplication(id, data = {}) {
  return {
    id,
    dayId: data.dayId || '',
    venueId: data.venueId || '',
    venueName: data.venueName || '',
    at: toMillis(data.at),
    clubId: data.clubId || '',
    clubName: data.clubName || '',
    university: data.university || '',
    showId: data.showId || '',
    showTitle: data.showTitle || '',
    message: data.message || '',
    status: normalizeStatus(data.status),
    createdAt: toMillis(data.createdAt),
    decidedAt: toMillis(data.decidedAt),
  }
}

/**
 * 이 사람이 그 공연장의 운영진인가.
 *
 * `clubs` 문서가 아니라 `clubMembers` 를 봅니다 — 위 머리말에 적은 이유로요.
 */
async function requireVenue(db, body, uid) {
  const venueId = normalizeText(body.venueId || body.clubId, 120)
  if (!venueId) return { error: { status: 400, json: { ok: false, error: 'invalid_venue_id' } } }
  if (body.__adminOverride === true) {
    return { venueId, venueName: normalizeText(body.venueName, 60) }
  }
  if (!uid) return { error: { status: 401, json: { ok: false, error: 'unauthorized' } } }

  const snap = await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(venueId, uid)).get()
  const row = snap.exists ? snap.data() || {} : null
  if (!row || row.role !== 'manager') {
    return { error: { status: 403, json: { ok: false, error: 'not_a_manager' } } }
  }
  if (row.kind !== 'venue') {
    return { error: { status: 403, json: { ok: false, error: 'not_a_venue' } } }
  }
  return { venueId, venueName: row.clubName || '', uid }
}

/** 이 사람이 그 동아리의 운영진인가 — 지원은 운영진이 보냅니다 */
async function requireClub(db, body, uid) {
  const clubId = normalizeText(body.clubId, 120)
  if (!clubId) return { error: { status: 400, json: { ok: false, error: 'invalid_club_id' } } }
  if (body.__adminOverride === true) {
    return { clubId, clubName: normalizeText(body.clubName, 60), university: '' }
  }
  if (!uid) return { error: { status: 401, json: { ok: false, error: 'unauthorized' } } }

  const snap = await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).get()
  const row = snap.exists ? snap.data() || {} : null
  if (!row || row.role !== 'manager') {
    return { error: { status: 403, json: { ok: false, error: 'not_a_manager' } } }
  }
  return { clubId, clubName: row.clubName || '', university: row.school || '', uid }
}

/**
 * 날마다 지원이 몇 건인지 — 공연장 쪽 목록에 숫자로 섭니다.
 *
 * `where('dayId', 'in', [...])` 으로 묶어 읽고 싶지만, 슈퍼베이스 어댑터는
 * `==` 와 `array-contains` 만 다루고 나머지는 **던집니다**
 * (`supabaseDb.js`). 두 밑바닥에서 같이 돌아야 하니 한 번에 읽고 여기서
 * 셉니다. 지원은 날마다 몇 건이라 이 쪽이 왕복도 적습니다.
 */
async function countsByDay(db, dayIds) {
  const counts = new Map()
  if (dayIds.length === 0) return counts
  const wanted = new Set(dayIds)
  const snap = await db.collection(VENUE_DAY_APPLICATIONS_COLLECTION).limit(1000).get()
  snap.docs.forEach((doc) => {
    const row = doc.data() || {}
    if (!wanted.has(row.dayId)) return
    const status = normalizeStatus(row.status)
    if (status === 'withdrawn' || status === 'rejected') return
    const cur = counts.get(row.dayId) || { appliedCount: 0, acceptedCount: 0 }
    cur.appliedCount += 1
    if (status === 'accepted') cur.acceptedCount += 1
    counts.set(row.dayId, cur)
  })
  return counts
}

/**
 * 동아리가 보는 목록 — 공개 중이고 아직 지나지 않은 날.
 *
 * 지난 날을 세워 두면 잡을 수 없는 자리에 지원하게 됩니다. 자르는 기준은
 * 서버 시계입니다 — 기기 시계를 바꿔서 지난 날이 보이게 할 수 없습니다.
 */
async function handleList(db, body) {
  const region = normalizeText(body.region, 40)
  // `where('at', '>=', ...)` 은 슈퍼베이스 어댑터가 던집니다 — 읽고 여기서
  // 자릅니다 (countsByDay 머리말과 같은 까닭).
  const snap = await db.collection(VENUE_OPEN_DAYS_COLLECTION).limit(400).get()
  const now = Date.now()

  let rows = snap.docs
    .filter((doc) => doc.data()?.open !== false)
    .filter((doc) => (toMillis(doc.data()?.at) || 0) >= now)
    .sort((a, b) => (toMillis(a.data()?.at) || 0) - (toMillis(b.data()?.at) || 0))
    .slice(0, LIST_LIMIT)
  if (region) rows = rows.filter((doc) => (doc.data()?.region || '') === region)

  const counts = await countsByDay(
    db,
    rows.map((doc) => doc.id),
  )
  return {
    status: 200,
    json: {
      ok: true,
      days: rows.map((doc) => serializeOpenDay(doc.id, doc.data(), counts.get(doc.id) || {})),
    },
  }
}

/** 공연장이 보는 자기 날 — 내린 날과 지난 날도 같이 (고치거나 지우려면 보여야 합니다) */
async function handleMine(db, body, uid) {
  const access = await requireVenue(db, body, uid)
  if (access.error) return access.error

  const snap = await db
    .collection(VENUE_OPEN_DAYS_COLLECTION)
    .where('venueId', '==', access.venueId)
    .limit(LIST_LIMIT * 2)
    .get()

  const docs = snap.docs.sort(
    (a, b) => (toMillis(a.data()?.at) || 0) - (toMillis(b.data()?.at) || 0),
  )
  const counts = await countsByDay(
    db,
    docs.map((doc) => doc.id),
  )
  return {
    status: 200,
    json: {
      ok: true,
      days: docs.map((doc) => serializeOpenDay(doc.id, doc.data(), counts.get(doc.id) || {})),
    },
  }
}

async function handleUpsert(db, body, uid) {
  const access = await requireVenue(db, body, uid)
  if (access.error) return access.error

  const atMs = toMillis(body.at)
  if (!atMs) return { status: 400, json: { ok: false, error: 'invalid_at' } }

  const given = normalizeText(body.dayId, 120)
  if (given) {
    const snap = await db.collection(VENUE_OPEN_DAYS_COLLECTION).doc(given).get()
    // 남의 날 id 를 적어 보내면 그 공연장의 조건을 덮어쓸 수 있었습니다
    if (snap.exists && snap.data()?.venueId !== access.venueId) {
      return { status: 403, json: { ok: false, error: 'forbidden' } }
    }
  }

  const id = given || randomId(slugify(access.venueName || 'venue', 'day'))
  const ref = db.collection(VENUE_OPEN_DAYS_COLLECTION).doc(id)
  const existing = await ref.get()

  const payload = {
    venueId: access.venueId,
    venueName: access.venueName || normalizeText(body.venueName, 60),
    region: normalizeText(body.region, 40),
    at: new Date(atMs),
    cap: normalizeCount(body.cap, { max: 100000 }),
    cut: normalizeCut(body.cut),
    gear: normalizeText(body.gear, 200),
    note: normalizeText(body.note, 300),
    open: body.open !== false,
    updatedAt: new Date(),
  }
  if (!existing.exists) payload.createdAt = new Date()

  await ref.set(payload, { merge: true })
  const saved = await ref.get()
  return { status: 200, json: { ok: true, day: serializeOpenDay(saved.id, saved.data()) } }
}

/** 공개를 내리거나 다시 올리기 — 조건은 그대로 둡니다 */
async function handleSetOpen(db, body, uid) {
  const access = await requireVenue(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.dayId, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_day_id' } }

  const ref = db.collection(VENUE_OPEN_DAYS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'day_not_found' } }
  if (snap.data()?.venueId !== access.venueId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  await ref.set({ open: body.open !== false, updatedAt: new Date() }, { merge: true })
  const saved = await ref.get()
  return { status: 200, json: { ok: true, day: serializeOpenDay(saved.id, saved.data()) } }
}

/**
 * 날을 지웁니다. 받아 둔 지원도 같이 치웁니다 — 남겨 두면 동아리 쪽에
 * 「기다리는 중」 이 영원히 남고, 기다릴 날이 없는 줄은 알 수 없습니다.
 */
async function handleDelete(db, body, uid) {
  const access = await requireVenue(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.dayId, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_day_id' } }

  const ref = db.collection(VENUE_OPEN_DAYS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 200, json: { ok: true, deleted: true } }
  if (snap.data()?.venueId !== access.venueId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  const apps = await db
    .collection(VENUE_DAY_APPLICATIONS_COLLECTION)
    .where('dayId', '==', id)
    .get()
  await Promise.all(apps.docs.map((doc) => doc.ref.delete()))
  await ref.delete()
  return { status: 200, json: { ok: true, deleted: true } }
}

/** 공연장이 보는 지원함 */
async function handleApplications(db, body, uid) {
  const access = await requireVenue(db, body, uid)
  if (access.error) return access.error

  const dayId = normalizeText(body.dayId, 120)
  let query = db
    .collection(VENUE_DAY_APPLICATIONS_COLLECTION)
    .where('venueId', '==', access.venueId)
  if (dayId) query = query.where('dayId', '==', dayId)

  const snap = await query.limit(200).get()
  const rows = snap.docs
    .map((doc) => serializeApplication(doc.id, doc.data()))
    .filter((row) => row.status !== 'withdrawn')
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  return { status: 200, json: { ok: true, applications: rows } }
}

/**
 * 수락 · 거절.
 *
 * 수락해도 그 날은 열어 둡니다 — 한 날에 여러 팀이 서는 게 보통입니다
 * (L3 가 「같은 날 남은 자리는 그대로 열려 있습니다」 라고 말하고 있습니다).
 *
 * 수락한 지원에 공연이 적혀 있으면 그 공연의 공연장 이름을 채웁니다.
 * 안 채우면 동아리가 수락을 받고도 공연 상세에 공연장이 비어 있어서, 어디서
 * 하는지 모르는 공연이 예매를 받습니다.
 */
async function handleRespond(db, body, uid) {
  const access = await requireVenue(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.applicationId, 160)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_application_id' } }

  const ref = db.collection(VENUE_DAY_APPLICATIONS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'application_not_found' } }
  const row = snap.data() || {}
  if (row.venueId !== access.venueId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }
  if (normalizeStatus(row.status) === 'withdrawn') {
    return { status: 409, json: { ok: false, error: 'already_withdrawn' } }
  }

  const accept = body.accept === true
  await ref.set({ status: accept ? 'accepted' : 'rejected', decidedAt: new Date() }, { merge: true })

  if (accept && row.showId) {
    const eventRef = db.collection(CLUB_EVENTS_COLLECTION).doc(String(row.showId))
    const eventSnap = await eventRef.get()
    if (eventSnap.exists && eventSnap.data()?.clubId === row.clubId) {
      await eventRef.set(
        { venueName: access.venueName || row.venueName || '', updatedAt: new Date() },
        { merge: true },
      )
    }
  }

  const saved = await ref.get()
  return {
    status: 200,
    json: { ok: true, application: serializeApplication(saved.id, saved.data()) },
  }
}

/**
 * 동아리가 지원합니다.
 *
 * 한 동아리가 한 날에 하나만 — 문서 이름을 `날__동아리` 로 지어 둡니다.
 * 두 번 눌러도 지원이 둘로 늘지 않고, 거뒀다가 다시 보내면 같은 자리에
 * 다시 섭니다.
 */
async function handleApply(db, body, uid) {
  const access = await requireClub(db, body, uid)
  if (access.error) return access.error

  const dayId = normalizeText(body.dayId, 120)
  if (!dayId) return { status: 400, json: { ok: false, error: 'invalid_day_id' } }

  const daySnap = await db.collection(VENUE_OPEN_DAYS_COLLECTION).doc(dayId).get()
  if (!daySnap.exists) return { status: 404, json: { ok: false, error: 'day_not_found' } }
  const day = daySnap.data() || {}
  if (day.open === false) return { status: 409, json: { ok: false, error: 'day_closed' } }
  const atMs = toMillis(day.at)
  // 지난 날에는 지원할 수 없습니다 — 목록에서 걸러도 주소로 들어올 수 있습니다
  if (!atMs || atMs < Date.now()) return { status: 409, json: { ok: false, error: 'day_passed' } }

  const showId = normalizeText(body.showId, 120)
  let showTitle = normalizeText(body.showTitle, 80)
  if (showId) {
    const showSnap = await db.collection(CLUB_EVENTS_COLLECTION).doc(showId).get()
    // 남의 공연을 적어 보내면 그 공연 이름으로 우리가 지원한 것처럼 됩니다
    if (showSnap.exists) {
      if (showSnap.data()?.clubId !== access.clubId) {
        return { status: 403, json: { ok: false, error: 'not_our_show' } }
      }
      showTitle = showSnap.data()?.title || showTitle
    }
  }
  if (!showTitle) return { status: 400, json: { ok: false, error: 'invalid_show' } }

  const id = `${dayId}__${access.clubId}`.slice(0, 160)
  const ref = db.collection(VENUE_DAY_APPLICATIONS_COLLECTION).doc(id)
  const existing = await ref.get()
  if (existing.exists && normalizeStatus(existing.data()?.status) === 'accepted') {
    return { status: 409, json: { ok: false, error: 'already_accepted' } }
  }

  const payload = {
    dayId,
    venueId: day.venueId || '',
    venueName: day.venueName || '',
    at: day.at || null,
    clubId: access.clubId,
    clubName: access.clubName,
    university: access.university || '',
    showId,
    showTitle,
    message: normalizeText(body.message, 300),
    status: 'pending',
    createdAt: existing.exists ? existing.data()?.createdAt || new Date() : new Date(),
    decidedAt: null,
  }
  await ref.set(payload, { merge: true })

  const saved = await ref.get()
  return {
    status: 200,
    json: { ok: true, application: serializeApplication(saved.id, saved.data()) },
  }
}

/**
 * 보낸 지원을 거둡니다.
 *
 * 지우지 않고 `withdrawn` 으로 둡니다. 지워 버리면 공연장 쪽에서 방금까지
 * 있던 지원이 아무 말 없이 사라지는데, 그건 거절과 구별이 안 됩니다.
 */
async function handleWithdraw(db, body, uid) {
  const access = await requireClub(db, body, uid)
  if (access.error) return access.error

  const dayId = normalizeText(body.dayId, 120)
  if (!dayId) return { status: 400, json: { ok: false, error: 'invalid_day_id' } }

  const ref = db
    .collection(VENUE_DAY_APPLICATIONS_COLLECTION)
    .doc(`${dayId}__${access.clubId}`.slice(0, 160))
  const snap = await ref.get()
  if (!snap.exists) return { status: 200, json: { ok: true, withdrawn: true } }

  await ref.set({ status: 'withdrawn', decidedAt: new Date() }, { merge: true })
  return { status: 200, json: { ok: true, withdrawn: true } }
}

/** 우리가 보낸 지원 — 어디에 보냈고 어떻게 됐는지 */
async function handleMyApplications(db, body, uid) {
  const access = await requireClub(db, body, uid)
  if (access.error) return access.error

  const snap = await db
    .collection(VENUE_DAY_APPLICATIONS_COLLECTION)
    .where('clubId', '==', access.clubId)
    .limit(200)
    .get()

  const rows = snap.docs
    .map((doc) => serializeApplication(doc.id, doc.data()))
    .filter((row) => row.status !== 'withdrawn')
    .sort((a, b) => (a.at || 0) - (b.at || 0))
  return { status: 200, json: { ok: true, applications: rows } }
}

export async function handleVenueDaysRequest(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })

  const { action, ...body } = req.body || {}
  /*
    몸통에서 온 깃발을 먼저 치웁니다 — 저희가 세우는 표시인데, 몸통은
    보내는 사람이 적는 것이라 그냥 믿으면 확인이 통째로 지나갑니다
    (clubEventsApi.js 에 같은 것이 있습니다).
  */
  delete body.__adminOverride

  const isPublic = PUBLIC_ACTIONS.has(action)
  const isVenue = VENUE_ACTIONS.has(action)
  const isClub = CLUB_ACTIONS.has(action)
  if (!isPublic && !isVenue && !isClub) {
    return res.status(400).json({ ok: false, error: 'unknown_action' })
  }

  const bearer = getBearerToken(req)
  const hasAdminToken = verifyAdminToken(bearer)
  if ((isVenue || isClub) && hasAdminToken) body.__adminOverride = true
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
      case 'mine':
        result = await handleMine(db, body, uid)
        break
      case 'upsert':
        result = await handleUpsert(db, body, uid)
        break
      case 'set-open':
        result = await handleSetOpen(db, body, uid)
        break
      case 'delete':
        result = await handleDelete(db, body, uid)
        break
      case 'applications':
        result = await handleApplications(db, body, uid)
        break
      case 'respond':
        result = await handleRespond(db, body, uid)
        break
      case 'apply':
        result = await handleApply(db, body, uid)
        break
      case 'withdraw':
        result = await handleWithdraw(db, body, uid)
        break
      case 'my-applications':
        result = await handleMyApplications(db, body, uid)
        break
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' })
    }
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[venueDaysApi] error:', error)
    const mapped = mapFirestoreError(error)
    return res.status(mapped === 'internal_error' ? 500 : 503).json({ ok: false, error: mapped })
  }
}
