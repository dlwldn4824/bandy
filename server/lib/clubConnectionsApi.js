import { manageCodeOk } from './manageCodeGuard.js'
import { getAdminDb, mapFirestoreError } from './firebaseAdmin.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import { verifySessionToken } from './sessionToken.js'
import { CLUB_MEMBERS_COLLECTION, memberDocId } from './clubJoinsApi.js'
import { checkRateLimit, recordRateLimitFailure, getClientIp } from './rateLimit.js'
import { pushToUsers } from './push.js'
import {
  CLUBS_COLLECTION,
  CLUB_CONNECTIONS_COLLECTION,
  CLUB_EVENTS_COLLECTION,
  normalizeText,
  serializeClubEvent,
  serializeConnection,
} from './bandyCore.js'

/**
 * 교류 — 동아리 간 연결입니다.
 *
 * 신청과 응답은 그 동아리의 **운영진**만 할 수 있고, 수락된 연결만 공개
 * 프로필에 노출됩니다.
 *
 * 전에는 운영진 코드(`manageCode`) 하나만 봤습니다. 그런데 지금 앱으로
 * 등록한 동아리에는 그 코드가 **아예 없습니다** — 받은 적 없는 코드를
 * 내라고 하니 운영진이 자기 동아리 교류를 걸 수가 없었습니다. 공연 쪽
 * (`clubEventsApi.js`)에서 이미 겪은 자리라 같은 방식으로 맞춥니다 —
 * 로그인 쪽지의 uid 로 `clubMembers` 를 보고, 옛 코드 길은 그대로 둡니다.
 */

const CLUB_ACTIONS = new Set(['request', 'inbox', 'respond', 'withdraw'])
const ADMIN_ACTIONS = new Set(['list-all'])

const REQUEST_SCOPE = 'club-connection-request'

function connectionDocId(fromClubId, toClubId) {
  return `${fromClubId}__${toClubId}`
}

async function requireClubAccess(db, body, uid, clubIdField = 'clubId') {
  const clubId = normalizeText(body[clubIdField], 80)
  if (!clubId) return { error: { status: 400, json: { ok: false, error: 'invalid_club_id' } } }

  const snap = await db.collection(CLUBS_COLLECTION).doc(clubId).get()
  if (!snap.exists) return { error: { status: 404, json: { ok: false, error: 'club_not_found' } } }

  const club = snap.data() || {}
  if (body.__adminOverride === true) return { clubId, club }

  /*
    지금 앱의 신원. 몸통에 적어 보낸 id 는 쓰지 않습니다 — 적는 대로
    믿으면 아무나 남의 동아리 운영진이라고 말할 수 있습니다.

    부원이 아니라 **운영진**이어야 합니다. 교류는 동아리 이름으로
    맺는 것이라, 부원이 걸고 끊으면 동아리가 모르는 사이에 관계가
    생기고 사라집니다.
  */
  if (uid) {
    const member = await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).get()
    if (member.exists && member.data()?.role === 'manager') return { clubId, club, uid }
  }

  // 옛 운영진 코드 — 앱이 생기기 전에 등록한 동아리가 쓰던 길입니다
  const code = normalizeText(body.manageCode, 32)
  if (await manageCodeOk(clubId, code, club.manageCodeHash)) {
    return { clubId, club }
  }
  return { error: { status: 403, json: { ok: false, error: 'invalid_manage_code' } } }
}

async function recountAcceptedConnections(db, clubId) {
  const [fromSnap, toSnap] = await Promise.all([
    db
      .collection(CLUB_CONNECTIONS_COLLECTION)
      .where('fromClubId', '==', clubId)
      .where('status', '==', 'accepted')
      .get(),
    db
      .collection(CLUB_CONNECTIONS_COLLECTION)
      .where('toClubId', '==', clubId)
      .where('status', '==', 'accepted')
      .get(),
  ])
  await db
    .collection(CLUBS_COLLECTION)
    .doc(clubId)
    .set({ connectionCount: fromSnap.size + toSnap.size, updatedAt: new Date() }, { merge: true })
}

/**
 * 공연에 「함께 여는 동아리」 로 올린 상대에게 확인을 청합니다.
 *
 * 공연을 만든 쪽이 상대 이름을 적기만 하면 끝이었습니다. 상대 동아리는 그런
 * 공연이 올라간 줄도 몰랐고, 상대 페이지에는 교류 동아리도 공연도 안 생겼습니다.
 * 교류 신청과 같은 길로 보냅니다 — 상대 운영진의 받은함에 「공동 공연 등록 요청」
 * 으로 뜨고, 수락하면 두 동아리가 서로의 교류 동아리가 됩니다. 그 뒤로는 공연이
 * 상대 페이지에도 섭니다 (`clubsApi.js` 의 동아리 상세).
 *
 * 이미 맺었거나 기다리는 중이면 보내지 않습니다. **한 번 거절한 상대에게도 다시
 * 보내지 않습니다** — 공연을 고칠 때마다 같은 요청이 돌아오면 안 됩니다. 그때는
 * 교류 화면에서 직접 신청할 수 있습니다.
 *
 * 못 보내도 던지지 않습니다. 이것 때문에 공연 저장이 실패하면 안 됩니다.
 */
/**
 * 받는 동아리 운영진의 폰으로 알립니다. 교류 신청과 공동 공연 확인 요청은 받은함을
 * 열어 봐야 온 줄 알았습니다. 알림을 켠 기기가 없으면 아무 일도 없습니다.
 */
async function pushAsk(db, { toClubId, toClubName, fromClubName, showTitle }) {
  const seats = await db.collection(CLUB_MEMBERS_COLLECTION).where('clubId', '==', toClubId).get().catch(() => null)
  const managers = (seats?.docs || []).map((d) => d.data()).filter((m) => m?.role === 'manager').map((m) => m.userId)
  await pushToUsers(db, managers, {
    title: `${toClubName} ${showTitle ? '공동 공연 확인 요청' : '교류 신청'}`,
    body: showTitle
      ? `${fromClubName}에서 「${showTitle}」 공연에 함께 여는 동아리로 올렸습니다. 교류에서 수락하실 수 있습니다.`
      : `${fromClubName}에서 교류를 신청했습니다. 교류에서 수락하실 수 있습니다.`,
    link: '/ui/connections',
    tag: `exchange:${toClubId}`,
  })
}

export async function askCoHosts(db, { fromClubId, fromClubName, coHosts, title, startsAt, actor, quiet = false }) {
  const showTitle = normalizeText(title, 60)
  if (!fromClubId || !showTitle) return
  // 「2026.12」 — 교류 신청에서 손으로 적는 모양과 같게
  const at = startsAt ? new Date(Number(startsAt) + 9 * 3600000) : null
  const when = at ? `${at.getUTCFullYear()}.${String(at.getUTCMonth() + 1).padStart(2, '0')}` : ''
  for (const row of Array.isArray(coHosts) ? coHosts : []) {
    const toClubId = normalizeText(row?.clubId, 80)
    if (!toClubId || toClubId === fromClubId) continue
    try {
      const forwardRef = db.collection(CLUB_CONNECTIONS_COLLECTION).doc(connectionDocId(fromClubId, toClubId))
      const reverseRef = db.collection(CLUB_CONNECTIONS_COLLECTION).doc(connectionDocId(toClubId, fromClubId))
      const [forwardSnap, reverseSnap] = await Promise.all([forwardRef.get(), reverseRef.get()])
      if ([forwardSnap, reverseSnap].some((s) => s.exists)) continue

      const toSnap = await db.collection(CLUBS_COLLECTION).doc(toClubId).get()
      if (!toSnap.exists || toSnap.data()?.openToExchange === false) continue

      // 두 동아리를 다 운영하는 사람이 올렸으면 확인할 사람도 본인입니다 (`handleRequest` 와 같습니다)
      const seat = actor
        ? await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(toClubId, actor)).get()
        : null
      const both = Boolean(seat?.exists && seat.data()?.role === 'manager')
      const now = new Date()
      await forwardRef.set({
        fromClubId,
        fromClubName: fromClubName || '',
        toClubId,
        toClubName: toSnap.data()?.name || '',
        status: both ? 'accepted' : 'pending',
        message: `「${showTitle}」 공연에 함께 여는 동아리로 올렸습니다. 함께 한 공연이 맞으면 수락해 주세요.`,
        sharedShowTitle: showTitle,
        sharedShowWhen: when,
        requesterName: `${fromClubName || ''} 운영진`,
        requesterContact: '',
        createdAt: now,
        respondedAt: both ? now : null,
        updatedAt: now,
      })
      if (both) {
        await Promise.all([
          recountAcceptedConnections(db, fromClubId),
          recountAcceptedConnections(db, toClubId),
        ])
      } else if (!quiet) {
        await pushAsk(db, { toClubId, toClubName: toSnap.data()?.name || '', fromClubName: fromClubName || '', showTitle })
      }
    } catch (error) {
      console.warn('[connections] 함께 여는 동아리에게 확인을 못 청했습니다', error?.message || error)
    }
  }
}

async function handleRequest(db, body, req, uid) {
  const access = await requireClubAccess(db, body, uid, 'fromClubId')
  if (access.error) return access.error

  const fromClubId = access.clubId
  const toClubId = normalizeText(body.toClubId, 80)
  const message = normalizeText(body.message, 600)
  // 전에 같이 한 공연 — 있으면 적습니다. 받는 쪽이 이것을 보고 수락합니다
  const sharedShowTitle = normalizeText(body.sharedShow?.title, 60)
  const sharedShowWhen = sharedShowTitle ? normalizeText(body.sharedShow?.when, 20) : ''

  if (!toClubId) return { status: 400, json: { ok: false, error: 'invalid_target_club' } }
  if (toClubId === fromClubId) return { status: 400, json: { ok: false, error: 'same_club' } }
  if (message.length < 10) return { status: 400, json: { ok: false, error: 'message_too_short' } }

  const clientIp = getClientIp(req)
  const limit = await checkRateLimit(REQUEST_SCOPE, clientIp, {
    maxFailures: 15,
    windowMs: 60 * 60 * 1000,
  })
  if (!limit.allowed) {
    return { status: 429, json: { ok: false, error: 'rate_limited', retryAfterMs: limit.retryAfterMs } }
  }

  const toSnap = await db.collection(CLUBS_COLLECTION).doc(toClubId).get()
  if (!toSnap.exists) return { status: 404, json: { ok: false, error: 'club_not_found' } }

  const toClub = toSnap.data() || {}
  if (toClub.openToExchange === false) {
    return { status: 409, json: { ok: false, error: 'not_open_to_exchange' } }
  }

  // 같은 방향의 기존 신청이 대기/수락 상태면 중복 신청을 막습니다.
  const forwardRef = db.collection(CLUB_CONNECTIONS_COLLECTION).doc(connectionDocId(fromClubId, toClubId))
  const reverseRef = db.collection(CLUB_CONNECTIONS_COLLECTION).doc(connectionDocId(toClubId, fromClubId))
  const [forwardSnap, reverseSnap] = await Promise.all([forwardRef.get(), reverseRef.get()])

  for (const snap of [forwardSnap, reverseSnap]) {
    if (!snap.exists) continue
    const status = snap.data()?.status
    if (status === 'accepted') return { status: 409, json: { ok: false, error: 'already_connected' } }
    if (status === 'pending') return { status: 409, json: { ok: false, error: 'already_requested' } }
  }

  await recordRateLimitFailure(REQUEST_SCOPE, clientIp, { windowMs: 60 * 60 * 1000 })

  /*
    두 동아리를 다 운영하는 사람이 보냈으면 수락할 사람도 본인입니다 — 그 자리에서
    맺습니다. 기다리는 신청으로 두면 보낸 쪽에는 「보낸 신청」 으로 이름이 떠서
    된 줄 알고, 받는 쪽 목록에는 안 나왔습니다. 그 밖의 신청은 지금처럼
    상대 운영진이 수락해야 합니다.
  */
  const toSeat = uid
    ? await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(toClubId, uid)).get()
    : null
  const both = Boolean(toSeat?.exists && toSeat.data()?.role === 'manager')

  const payload = {
    fromClubId,
    fromClubName: access.club.name || '',
    toClubId,
    toClubName: toClub.name || '',
    status: both ? 'accepted' : 'pending',
    message,
    // 비었을 때도 적습니다. 거절된 뒤 다시 보낸 신청에 옛 공연이 남으면 안 됩니다
    sharedShowTitle,
    sharedShowWhen,
    requesterName: normalizeText(body.requesterName, 40) || `${access.club.name || ''} 운영진`,
    requesterContact: normalizeText(body.requesterContact, 80) || access.club.instagram || '',
    createdAt: new Date(),
    respondedAt: both ? new Date() : null,
    updatedAt: new Date(),
  }

  await forwardRef.set(payload, { merge: true })
  if (!both) {
    await pushAsk(db, { toClubId, toClubName: payload.toClubName, fromClubName: payload.fromClubName, showTitle: '' })
  }
  if (both) {
    await Promise.all([
      recountAcceptedConnections(db, fromClubId),
      recountAcceptedConnections(db, toClubId),
    ])
  }

  return {
    status: 200,
    json: { ok: true, connection: serializeConnection(forwardRef.id, payload) },
  }
}

/**
 * 확인 요청이 생기기 전에 올라간 공연 — 우리를 「함께 여는 동아리」 로 적어 둔 공연을
 * 한 번 찾아 요청으로 만듭니다.
 *
 * 요청은 공연을 저장할 때 만들어지는데, 그 전에 올린 공연은 다시 저장하지 않으면
 * 요청이 없었습니다. 받은함에는 아무것도 없는데 상대 공연에는 우리 이름이 있었습니다.
 *
 * 누가 올렸는지는 모르니 바로 맺지 않고 기다리는 요청으로 둡니다 (`actor` 를 비웁니다).
 *
 * shortcut: 공연을 전부 읽습니다(동아리마다 한 번뿐), 공연이 수천 건이 되면 함께 여는
 * 동아리 id 를 배열 칸으로 두고 질의로 찾기
 */
async function backfillCoHostAsks(db, clubId, club) {
  if (club.coHostAsksScannedAt) return
  try {
    const all = await db.collection(CLUB_EVENTS_COLLECTION).get()
    for (const doc of all.docs) {
      const e = serializeClubEvent(doc.id, doc.data())
      if (e.stage === 'draft' || !e.clubId || e.clubId === clubId) continue
      if (!e.coHosts.some((c) => c.clubId === clubId)) continue
      await askCoHosts(db, {
        fromClubId: e.clubId,
        fromClubName: e.clubName,
        coHosts: [{ clubId }],
        title: e.title,
        startsAt: e.startsAt,
        actor: '',
        // 받은함을 여는 중입니다 — 지금 보고 있는 사람에게 알림까지 보내지 않습니다
        quiet: true,
      })
    }
    await db.collection(CLUBS_COLLECTION).doc(clubId).set({ coHostAsksScannedAt: new Date() }, { merge: true })
  } catch (error) {
    console.warn('[connections] 옛 공연의 함께 여는 동아리를 못 찾았습니다', error?.message || error)
  }
}

async function handleInbox(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const clubId = access.clubId
  await backfillCoHostAsks(db, clubId, access.club)
  const [receivedSnap, sentSnap] = await Promise.all([
    db.collection(CLUB_CONNECTIONS_COLLECTION).where('toClubId', '==', clubId).get(),
    db.collection(CLUB_CONNECTIONS_COLLECTION).where('fromClubId', '==', clubId).get(),
  ])

  /*
    기다리는 신청의 상대 동아리도 내가 운영하면, 수락할 사람이 본인입니다 — 목록을
    여는 이 자리에서 맺습니다. 신청할 때 바로 맺기 전에 보낸 신청은 「대기」 로 남아
    있었고, 다시 신청해도 「이미 신청함」 이라 풀 길이 없었습니다.
  */
  const healed = new Set()
  if (uid) {
    const waiting = [...receivedSnap.docs, ...sentSnap.docs].filter((d) => d.data()?.status === 'pending')
    await Promise.all(
      waiting.map(async (d) => {
        const data = d.data()
        const other = data.toClubId === clubId ? data.fromClubId : data.toClubId
        const seat = await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(other, uid)).get()
        if (!seat.exists || seat.data()?.role !== 'manager') return
        await db.collection(CLUB_CONNECTIONS_COLLECTION).doc(d.id).set({ status: 'accepted', respondedAt: new Date(), updatedAt: new Date() }, { merge: true })
        await Promise.all([
          recountAcceptedConnections(db, data.fromClubId),
          recountAcceptedConnections(db, data.toClubId),
        ])
        healed.add(d.id)
      }),
    )
  }
  const read = (d) =>
    serializeConnection(d.id, healed.has(d.id) ? { ...d.data(), status: 'accepted', respondedAt: new Date() } : d.data())

  const byNewest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  const received = receivedSnap.docs.map(read).sort(byNewest)
  const sent = sentSnap.docs.map(read).sort(byNewest)

  const answered = received.filter((c) => c.status !== 'pending')
  const summary = {
    receivedTotal: received.length,
    receivedPending: received.filter((c) => c.status === 'pending').length,
    receivedAccepted: received.filter((c) => c.status === 'accepted').length,
    sentTotal: sent.length,
    sentAccepted: sent.filter((c) => c.status === 'accepted').length,
    /** 받은 교류 중 수락한 비율 */
    acceptRate:
      answered.length > 0
        ? Math.round((received.filter((c) => c.status === 'accepted').length / answered.length) * 100)
        : 0,
  }

  return { status: 200, json: { ok: true, received, sent, summary } }
}

async function handleRespond(db, body, uid) {
  // 응답 권한은 신청을 받은 동아리(toClubId)에 있습니다.
  const connectionId = normalizeText(body.connectionId, 200)
  if (!connectionId) return { status: 400, json: { ok: false, error: 'invalid_connection_id' } }

  const ref = db.collection(CLUB_CONNECTIONS_COLLECTION).doc(connectionId)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'connection_not_found' } }

  const data = snap.data() || {}
  const access = await requireClubAccess(db, { ...body, clubId: data.toClubId }, uid)
  if (access.error) return access.error

  const decision = body.decision === 'accept' ? 'accepted' : body.decision === 'decline' ? 'declined' : null
  if (!decision) return { status: 400, json: { ok: false, error: 'invalid_decision' } }

  await ref.set({ status: decision, respondedAt: new Date(), updatedAt: new Date() }, { merge: true })

  // 양쪽 동아리의 연결 수를 다시 집계
  await Promise.all([
    recountAcceptedConnections(db, data.fromClubId),
    recountAcceptedConnections(db, data.toClubId),
  ])

  const updated = await ref.get()
  return { status: 200, json: { ok: true, connection: serializeConnection(updated.id, updated.data()) } }
}

async function handleWithdraw(db, body, uid) {
  // 철회 권한은 신청한 동아리(fromClubId)에 있습니다.
  const connectionId = normalizeText(body.connectionId, 200)
  if (!connectionId) return { status: 400, json: { ok: false, error: 'invalid_connection_id' } }

  const ref = db.collection(CLUB_CONNECTIONS_COLLECTION).doc(connectionId)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'connection_not_found' } }

  const data = snap.data() || {}
  const access = await requireClubAccess(db, { ...body, clubId: data.fromClubId }, uid)
  if (access.error) return access.error

  if (data.status === 'pending') {
    await ref.delete()
  } else {
    await ref.set({ status: 'declined', respondedAt: new Date(), updatedAt: new Date() }, { merge: true })
    await Promise.all([
      recountAcceptedConnections(db, data.fromClubId),
      recountAcceptedConnections(db, data.toClubId),
    ])
  }

  return { status: 200, json: { ok: true, withdrawn: true } }
}

async function handleListAll(db) {
  const snap = await db.collection(CLUB_CONNECTIONS_COLLECTION).get()
  const connections = snap.docs
    .map((d) => serializeConnection(d.id, d.data()))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  return { status: 200, json: { ok: true, connections } }
}

export async function handleClubConnectionsRequest(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })

  const { action, ...body } = req.body || {}
  /**
   * 몸통에서 온 깃발을 먼저 치웁니다.
   *
   * `__adminOverride` 는 관리자 토큰이 확인됐을 때 저희가 세우는 표시인데,
   * 세우기만 하고 치우지는 않았습니다. 몸통은 보내는 사람이 적는
   * 것이니, 쪽지 하나 없이 그 칸에 true 를 적어 보내면 동아리 확인이
   * 통째로 지나갔습니다. 예매자 이름과 전화번호가 걸린 길입니다.
   */
  delete body.__adminOverride

  const isClub = CLUB_ACTIONS.has(action)
  const isAdmin = ADMIN_ACTIONS.has(action)

  if (!isClub && !isAdmin) {
    return res.status(400).json({ ok: false, error: 'unknown_action' })
  }

  const bearer = getBearerToken(req)
  const hasAdminToken = verifyAdminToken(bearer)
  if (isAdmin && !hasAdminToken) {
    return res.status(401).json({ ok: false, error: 'unauthorized' })
  }
  if (isClub && hasAdminToken) body.__adminOverride = true

  // 운영자 쪽지는 사용자 쪽지가 아닙니다 — 둘을 섞어 읽지 않습니다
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
      case 'request':
        result = await handleRequest(db, body, req, uid)
        break
      case 'inbox':
        result = await handleInbox(db, body, uid)
        break
      case 'respond':
        result = await handleRespond(db, body, uid)
        break
      case 'withdraw':
        result = await handleWithdraw(db, body, uid)
        break
      case 'list-all':
        result = await handleListAll(db)
        break
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' })
    }
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[clubConnectionsApi] error:', error)
    const mapped = mapFirestoreError(error)
    return res.status(mapped === 'internal_error' ? 500 : 503).json({ ok: false, error: mapped })
  }
}
