import crypto from 'crypto'
import { getAdminDb, mapFirestoreError } from './firebaseAdmin.js'
import { getBearerToken } from './adminToken.js'
import { verifySessionToken } from './sessionToken.js'
import { checkRateLimit, recordRateLimitFailure } from './rateLimit.js'
import { readUser } from './userRecord.js'
import { cleanTrace, pickPartner, waveOf } from './shakeMatch.js'
import {
  CLUB_EVENTS_COLLECTION,
  EVENT_CREW_COLLECTION,
  EVENT_RESERVATIONS_COLLECTION,
  crewDocId,
  isDefaultName,
  normalizePayState,
  normalizeText,
  publicIdOf,
  randomId,
  toMillis,
} from './bandyCore.js'

/**
 * 맞대고 흔들기 — 공연장에서 만난 두 사람을 잇습니다.
 *
 *   start   흔든 기록(길어야 4초)을 보냅니다. 같은 공연에서 같은 때 흔든 사람을 찾습니다
 *   status  아직 짝이 없던 쪽이 1초에 한 번 물어봅니다 (한 판에 길어야 18초)
 *   answer  「네, 맞아요 / 아니에요」. **둘 다 네여야** 만남이 남습니다
 *   list    내가 공연에서 만난 사람
 *   remove  그 사람과의 만남 지우기
 *
 * 웹은 폰 두 대가 가까이 있는지 알 수 없습니다. 그래서 짝은 어디까지나
 * 추정이고, 틀릴 수 있다고 보고 만듭니다 — 수락하기 전에는 상대 이름을
 * 내주지 않고, 양쪽 화면에 같은 그림을 띄워 서로 눈으로 확인하게 합니다.
 *
 * 둘 중 적어도 한 사람은 그 공연의 공연진이거나 입장이 확인된 관객이어야
 * 합니다. 둘 다가 아닌 까닭은, 표 두 장을 한 사람이 예매하면 같이 온
 * 사람은 서버가 모르기 때문입니다.
 */

const SHAKE_SESSIONS_COLLECTION = 'shakeSessions'
export const SHOW_MEETINGS_COLLECTION = 'showMeetings'

/** 흔든 기록이 짝을 기다리는 시간 */
const TRY_TTL_MS = 15 * 1000
/** 짝이 정해진 뒤 둘 다 답할 때까지 */
const MATCH_TTL_MS = 60 * 1000
/** 이보다 오래된 기록은 견줄 상대가 없습니다 */
const TOO_OLD_MS = 8 * 1000
/** 양쪽 화면에 같이 뜨는 그림 — 화면(`people/shake.ts`)의 SIGNS 와 개수가 같아야 합니다 */
export const SIGN_COUNT = 8
const LIST_MAX = 300

/**
 * 폰으로 재 볼 때만 닮은 점수를 같이 내줍니다 — 기준값을 정하려면 봐야 합니다.
 * 실제 서비스에서는 켜지지 않습니다.
 */
const TEST_MODE = process.env.VERCEL_ENV === 'preview' || process.env.SHAKE_TEST === '1'

/** 한 판에 많아야 8번 보냅니다 (화면의 SENDS) — 10분에 열다섯 판쯤 */
const LIMIT = { maxFailures: 120, windowMs: 10 * 60 * 1000 }
const LIMIT_SCOPE = 'shake-start'

const ACTIONS = new Set(['ready', 'start', 'status', 'answer', 'list', 'remove'])

const fail = (status, error) => ({ status, json: { ok: false, error } })
const done = (json) => ({ status: 200, json: { ok: true, ...json } })

function meetingDocId(eventId, uids) {
  const key = [eventId, ...[...uids].sort()].join('|')
  return `meet_${crypto.createHash('sha256').update(key).digest('hex').slice(0, 32)}`
}

/** 이 공연의 공연진이거나 입장이 확인된 관객인가 */
async function isHere(db, eventId, uid) {
  const [crew, tickets] = await Promise.all([
    db.collection(EVENT_CREW_COLLECTION).doc(crewDocId(eventId, uid)).get(),
    db.collection(EVENT_RESERVATIONS_COLLECTION).where('eventId', '==', eventId).where('userId', '==', uid).get(),
  ])
  if (crew.exists) return true
  return tickets.docs.some((d) => normalizePayState(d.data()?.payState, d.data()?.status) === 'entered')
}

/** 만남 한 줄을 **보는 사람 쪽에서** 적습니다. 상대의 로그인 id 는 내주지 않습니다 */
function serializeMeeting(id, data, uid, times = 1) {
  const people = Array.isArray(data.people) ? data.people : []
  const me = people.find((p) => p.uid === uid) || {}
  const other = people.find((p) => p.uid !== uid) || {}
  return {
    id,
    eventId: data.eventId || '',
    showTitle: data.showTitle || '',
    clubName: data.clubName || '',
    poster: data.poster || '',
    startsAt: Number(data.startsAt) || 0,
    metAt: toMillis(data.metAt),
    friendId: publicIdOf(other.uid),
    friendName: other.name || '',
    myName: me.name || '',
    myWave: me.wave || [],
    friendWave: other.wave || [],
    /** 이 사람과 같이 한 공연 수 */
    times,
  }
}

/** 짝이 지금 어디까지 왔는지 — 이름은 둘 다 수락한 뒤에만 들어갑니다 */
async function viewMatch(db, id, match, uid) {
  if (match.state === 'made') {
    const snap = await db.collection(SHOW_MEETINGS_COLLECTION).doc(match.meetingId).get()
    if (!snap.exists) return done({ state: 'expired' })
    return done({ state: 'made', meeting: serializeMeeting(snap.id, snap.data(), uid) })
  }
  if (match.state === 'declined') return done({ state: 'declined' })
  if (match.expiresAt <= Date.now()) return done({ state: 'expired' })
  return done({ state: 'matched', matchId: id, sign: match.sign, answered: match.yes.includes(uid) })
}

/** 짝이 아직 없는 기록만 지웁니다. 그 사이 짝이 생겼으면 두고 true */
function dropTry(db, id) {
  const ref = db.collection(SHAKE_SESSIONS_COLLECTION).doc(id)
  return db.runTransaction(async (tx) => {
    const row = await tx.get(ref)
    if (!row.exists) return false
    if (row.data().matchId && row.data().expiresAt > Date.now()) return true
    tx.delete(ref)
    return false
  })
}

async function handleStart(db, body, uid) {
  const eventId = normalizeText(body.eventId, 120)
  if (!eventId) return fail(400, 'invalid_event_id')

  const now = Date.now()
  const trace = cleanTrace(body.trace)
  const endAt = Number(body.endAt)
  if (!trace || !Number.isFinite(endAt) || endAt < now - TOO_OLD_MS || endAt > now + 2000) {
    return fail(400, 'invalid_trace')
  }

  const limit = await checkRateLimit(LIMIT_SCOPE, uid, LIMIT)
  if (!limit.allowed) return fail(429, 'too_many_requests')

  const [event, here] = await Promise.all([
    db.collection(CLUB_EVENTS_COLLECTION).doc(eventId).get(),
    isHere(db, eventId, uid),
    recordRateLimitFailure(LIMIT_SCOPE, uid, LIMIT),
  ])
  if (!event.exists) return fail(404, 'event_not_found')

  /*
    먼저 적고 그다음에 찾습니다. 둘이 동시에 들어와도 늦게 읽은 쪽은 반드시
    상대를 보게 됩니다. 순서를 바꾸면 서로 못 보고 지나칠 수 있습니다.
  */
  const sessions = db.collection(SHAKE_SESSIONS_COLLECTION)
  const tryId = randomId('shake')
  const mine = { kind: 'try', eventId, uid, here, trace, endAt, matchId: '', expiresAt: now + TRY_TTL_MS }
  await sessions.doc(tryId).set(mine)

  const snap = await sessions.where('eventId', '==', eventId).get()
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  // 지난 줄과 내가 앞서 흔든 줄은 치웁니다 — 흔든 기록을 쌓아 두지 않습니다
  const live = (r) => r.expiresAt > now
  await Promise.all(rows.filter((r) => !live(r)).map((r) => sessions.doc(r.id).delete()))
  for (const r of rows.filter((x) => live(x) && x.kind === 'try' && x.uid === uid && x.id !== tryId)) {
    if (!(await dropTry(db, r.id))) continue
    // 새로 보내는 사이에 앞서 보낸 것이 짝을 찾았습니다. 아직 묻는 중이면 그 짝으로 갑니다
    const found = await handleStatus(db, { tryId: r.id }, uid)
    if (found.json.state !== 'matched') continue
    await dropTry(db, tryId)
    return done({ ...found.json, tryId: r.id })
  }

  const others = rows.filter((r) => r.kind === 'try' && r.uid !== uid && !r.matchId && r.expiresAt > now)
  const { partner, unclear, best } = pickPartner(mine, others)
  const test = TEST_MODE ? { test: best } : {}

  if (unclear || (partner && !here && !partner.here)) {
    await dropTry(db, tryId)
    return done({ state: unclear ? 'unclear' : 'need_entry', ...test })
  }

  if (partner) {
    const matchId = randomId('match')
    // 두 줄을 늘 같은 순서로 잡아야 둘이 동시에 와도 서로 기다리다 멈추지 않습니다
    const ids = [tryId, partner.id].sort()
    await db.runTransaction(async (tx) => {
      const pair = []
      for (const id of ids) pair.push(await tx.get(sessions.doc(id)))
      if (pair.some((s) => !s.exists || s.data().matchId)) return
      tx.set(sessions.doc(matchId), {
        kind: 'match',
        eventId,
        uids: [uid, partner.uid],
        waves: [waveOf(trace), waveOf(partner.trace)],
        sign: crypto.randomInt(SIGN_COUNT),
        yes: [],
        state: 'asking',
        meetingId: '',
        expiresAt: Date.now() + MATCH_TTL_MS,
      })
      // 짝을 찾았으니 흔든 기록은 여기서 지웁니다
      for (const id of ids) {
        tx.update(sessions.doc(id), { matchId, trace: [], expiresAt: Date.now() + MATCH_TTL_MS })
      }
    })
  }
  // 바로 짝이 나와도 tryId 는 늘 돌려줍니다 — 상대의 답을 그걸로 묻습니다
  const found = await handleStatus(db, { tryId }, uid)
  return done({ ...found.json, tryId, ...test })
}

async function handleStatus(db, body, uid) {
  const sessions = db.collection(SHAKE_SESSIONS_COLLECTION)
  const tryId = normalizeText(body.tryId, 80)
  if (!tryId) return fail(400, 'invalid_payload')

  const snap = await sessions.doc(tryId).get()
  const row = snap.exists ? snap.data() : null
  if (!row || row.kind !== 'try' || row.uid !== uid) return done({ state: 'expired' })

  if (row.matchId) {
    const match = await sessions.doc(row.matchId).get()
    return match.exists ? viewMatch(db, match.id, match.data(), uid) : done({ state: 'expired' })
  }
  // 화면이 그만 기다릴 때도 여기로 옵니다 — 흔든 기록을 바로 지웁니다
  if (body.stop === true || row.expiresAt <= Date.now()) {
    // 지우려는 사이에 짝이 생겼으면 그 짝을 보여 줍니다
    return (await dropTry(db, tryId)) ? handleStatus(db, { tryId }, uid) : done({ state: 'expired' })
  }
  return done({ state: 'waiting', tryId })
}

async function handleAnswer(db, body, uid) {
  const matchId = normalizeText(body.matchId, 80)
  if (!matchId || typeof body.yes !== 'boolean') return fail(400, 'invalid_payload')

  const ref = db.collection(SHAKE_SESSIONS_COLLECTION).doc(matchId)
  const first = await ref.get()
  const row = first.exists ? first.data() : null
  if (!row || row.kind !== 'match' || !row.uids.includes(uid)) return done({ state: 'expired' })

  // 남길 값은 트랜잭션 밖에서 미리 읽어 둡니다
  const [event, ...users] = await Promise.all([
    db.collection(CLUB_EVENTS_COLLECTION).doc(row.eventId).get(),
    ...row.uids.map((id) => readUser(db, id)),
  ])
  const show = event.exists ? event.data() : {}
  const meetingId = meetingDocId(row.eventId, row.uids)
  const meetingRef = db.collection(SHOW_MEETINGS_COLLECTION).doc(meetingId)

  const match = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const meeting = await tx.get(meetingRef)
    const cur = snap.exists ? snap.data() : null
    if (!cur) return null
    if (cur.state !== 'asking' || cur.expiresAt <= Date.now()) return cur

    if (!body.yes) {
      tx.update(ref, { state: 'declined' })
      return { ...cur, state: 'declined' }
    }
    const yes = cur.yes.includes(uid) ? cur.yes : [...cur.yes, uid]
    if (yes.length < 2) {
      tx.update(ref, { yes })
      return { ...cur, yes }
    }
    // 같은 공연에서 두 번 흔들어도 만남은 하나입니다 — 처음 것을 지킵니다
    if (!meeting.exists) {
      tx.set(meetingRef, {
        eventId: row.eventId,
        showTitle: show.title || '',
        clubName: show.clubName || '',
        poster: /^https:\/\//.test(show.poster || '') ? show.poster : '',
        startsAt: toMillis(show.startsAt) || 0,
        userIds: row.uids,
        people: row.uids.map((id, i) => {
          const name = normalizeText(users[i]?.nickname, 40)
          return { uid: id, name: isDefaultName(name) ? '' : name, wave: row.waves[i] }
        }),
        metAt: new Date(),
      })
    }
    const made = { yes, state: 'made', meetingId }
    tx.update(ref, made)
    return { ...cur, ...made }
  })
  return match ? viewMatch(db, matchId, match, uid) : done({ state: 'expired' })
}

async function myMeetings(db, uid) {
  const snap = await db
    .collection(SHOW_MEETINGS_COLLECTION)
    .where('userIds', 'array-contains', uid)
    .limit(LIST_MAX)
    .get()
  return snap.docs.map((d) => ({ id: d.id, data: d.data() }))
}

const otherOf = (data, uid) => (data.userIds || []).find((id) => id !== uid) || ''

async function handleList(db, uid) {
  const rows = await myMeetings(db, uid)
  const times = new Map()
  for (const r of rows) times.set(otherOf(r.data, uid), (times.get(otherOf(r.data, uid)) || 0) + 1)
  const meetings = rows
    .map((r) => serializeMeeting(r.id, r.data, uid, times.get(otherOf(r.data, uid))))
    .sort((a, b) => (b.metAt || 0) - (a.metAt || 0))
  return done({ meetings })
}

async function handleRemove(db, body, uid) {
  const friendId = normalizeText(body.friendId, 80)
  if (!friendId) return fail(400, 'invalid_payload')
  const rows = (await myMeetings(db, uid)).filter((r) => publicIdOf(otherOf(r.data, uid)) === friendId)
  await Promise.all(rows.map((r) => db.collection(SHOW_MEETINGS_COLLECTION).doc(r.id).delete()))
  return done({ removed: rows.length })
}

/** 계정을 지울 때 — 상대 목록에도 이름이 남지 않게 만남째로 지웁니다 */
export async function removeMeetingsOf(db, uid) {
  const rows = await myMeetings(db, uid)
  await Promise.all(rows.map((r) => db.collection(SHOW_MEETINGS_COLLECTION).doc(r.id).delete()))
}

export async function handleShakeRequest(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })

  const { action, ...body } = req.body || {}
  if (!ACTIONS.has(action)) return res.status(400).json({ ok: false, error: 'unknown_action' })

  // 몸통에 적어 보낸 사람은 믿지 않습니다 — 로그인 쪽지의 uid 만 봅니다
  const uid = verifySessionToken(getBearerToken(req))
  if (!uid) return res.status(401).json({ ok: false, error: 'unauthorized' })

  // 폰 시계를 서버에 맞추는 자리. 흔들기 전에 서버를 깨워 두는 몫도 합니다
  if (action === 'ready') return res.status(200).json({ ok: true, now: Date.now() })

  let db
  try {
    db = getAdminDb()
  } catch (error) {
    const status = error?.code === 'not_configured' ? 503 : 500
    return res.status(status).json({ ok: false, error: 'server_not_configured' })
  }

  try {
    let result
    if (action === 'start') result = await handleStart(db, body, uid)
    else if (action === 'status') result = await handleStatus(db, body, uid)
    else if (action === 'answer') result = await handleAnswer(db, body, uid)
    else if (action === 'list') result = await handleList(db, uid)
    else result = await handleRemove(db, body, uid)
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[shakeApi] error:', error)
    const mapped = mapFirestoreError(error)
    return res.status(mapped === 'internal_error' ? 500 : 503).json({ ok: false, error: mapped })
  }
}
