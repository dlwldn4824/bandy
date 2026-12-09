import { getAdminDb } from './firebaseAdmin.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import { verifySessionToken } from './sessionToken.js'
import { normalizeText, slugify, CLUBS_COLLECTION, normalizeCategory } from './bandyCore.js'
import crypto from 'crypto'

/**
 * 동아리 참여 · 생성 신청, 그리고 부원 명단.
 *
 * 여기까지는 전부 기기 안(localStorage)에 있었습니다. 그래서 **신청을 보낸
 * 사람과 받는 사람이 같은 기기일 때만** 가입이 끝까지 돌았습니다. 다른 두
 * 사람이 각자 폰으로 들어오면 신청이 서로에게 보이지 않습니다.
 *
 *   있는 동아리  → 참여 신청 → 그 동아리 **운영진**이 받아 주면 부원
 *   없는 동아리  → 생성 신청 → **밴디**(운영자 토큰)가 확인하면 첫 운영진
 *
 * 누가 눌렀는지는 몸통에 적힌 값이 아니라 `sessionToken` 의 uid 로 봅니다.
 * 적어 보낸 값을 믿으면 남의 신청을 자기 것으로 승인할 수 있습니다.
 *
 * 지키는 규칙 둘 — 클라이언트에만 두면 깨지니 서버에서도 막습니다.
 *   · 운영진은 0명이 될 수 없습니다 (마지막 운영진은 내릴 수 없습니다)
 *   · 거절에는 까닭이 있어야 합니다 (조용히 사라지면 고장 난 줄 압니다)
 */

export const CLUB_JOINS_COLLECTION = 'clubJoins'
export const CLUB_MEMBERS_COLLECTION = 'clubMembers'

const USER_ACTIONS = new Set([
  'create',
  'mine',
  'cancel',
  'membership',
  'inbox',
  'decide',
  'members',
  'set-role',
  'hand-over-and-leave',
  'leave',
  'claim-venue',
])
const ADMIN_ACTIONS = new Set(['admin-pending', 'admin-decide'])

/**
 * Firestore 문서 id 로 쓸 수 있게 다듬습니다.
 *
 * '/' 는 경로 구분이라 못 쓰고, `.` `..` 과 `__…__` 도 예약입니다. 그런데
 * **걷어 내기만 하면 다른 값이 같은 id 가 됩니다** — 한글만 있는 동아리
 * 이름은 전부 밑줄이 되어서 「멜로딕」 과 「하모닉」 이 같은 자리를 씁니다.
 * 그러면 한 동아리 부원이 다른 동아리 부원으로 읽힙니다. 그래서 원래 값의
 * 해시를 뒤에 붙여 둡니다 — 읽을 수 있으면서 겹치지 않게.
 */
function safeId(value) {
  const raw = String(value || '')
  const kept = raw.replace(/[^A-Za-z0-9가-힣_.@:-]/g, '_').slice(0, 60)
  const tag = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 10)
  return `${kept}-${tag}`
}

function memberDocId(clubId, userId) {
  return `${safeId(clubId)}__${safeId(userId)}`
}

function joinDocId(clubId, userId) {
  return `${safeId(clubId)}__${safeId(userId)}`
}

/**
 * 참여 코드 — 운영진이 부원에게 불러 주는 값.
 *
 * 전에는 기기마다 난수로 만들어서 같은 동아리인데도 사람마다 코드가 달랐습니다.
 * 동아리에 하나여야 뜻이 있으니 동아리 id 에서 고정으로 뽑습니다.
 * 보고 불러 주기 쉬운 글자만 씁니다 (0/O, 1/I 제외).
 */
function joinCodeFor(clubId, clubName) {
  const head = String(clubName || clubId).replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4) || 'BAND'
  const chars = '23456789ACDEFGHJKLMNPQRSTUVWXYZ'
  const digest = crypto.createHash('sha256').update(String(clubId)).digest()
  let tail = ''
  for (let i = 0; i < 4; i++) tail += chars[digest[i] % chars.length]
  return `${head}${tail}`
}

function toIso(value) {
  if (!value) return null
  if (typeof value === 'number') return new Date(value).toISOString()
  if (typeof value?.toDate === 'function') return value.toDate().toISOString()
  if (typeof value === 'string') return value
  return null
}

function serializeJoin(id, data = {}) {
  return {
    id,
    kind: data.kind === 'create' ? 'create' : 'join',
    clubId: data.clubId || '',
    clubName: data.clubName || '',
    school: data.school || '',
    userId: data.userId || '',
    userName: data.userName || '',
    userInitial: data.userInitial || '',
    state: data.state || 'pending',
    reason: data.reason || '',
    code: data.code || '',
    at: toIso(data.createdAt) || new Date(0).toISOString(),
    decidedAt: toIso(data.decidedAt),
  }
}

function serializeMember(data = {}) {
  const joined = toIso(data.joinedAt)
  const when = joined ? new Date(joined) : null
  return {
    id: data.userId || '',
    userId: data.userId || '',
    clubId: data.clubId || '',
    initial: data.initial || '',
    name: data.name || '',
    sub: data.school || '',
    role: data.role === 'manager' ? 'manager' : 'member',
    joined: when ? `${when.getFullYear()}.${String(when.getMonth() + 1).padStart(2, '0')}` : '',
  }
}

async function readMember(db, clubId, userId) {
  const snap = await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, userId)).get()
  return snap.exists ? snap.data() : null
}

async function listMembers(db, clubId) {
  const snap = await db.collection(CLUB_MEMBERS_COLLECTION).where('clubId', '==', clubId).get()
  return snap.docs.map((d) => d.data())
}

async function requireManager(db, clubId, uid) {
  const mine = await readMember(db, clubId, uid)
  if (!mine || mine.role !== 'manager') {
    return { status: 403, json: { ok: false, error: 'not_manager' } }
  }
  return null
}

/* ─────────────────────────── 신청 ─────────────────────────── */

async function handleCreate(db, body, uid) {
  const kind = body.kind === 'create' ? 'create' : 'join'
  const clubName = normalizeText(body.clubName, 60)
  if (!clubName) return { status: 400, json: { ok: false, error: 'club_name_required' } }

  const clubId = kind === 'join'
    ? normalizeText(body.clubId, 80) || slugify(clubName, 'club')
    : slugify(clubName, 'club')

  // 이미 부원이면 신청이 아니라 소속을 돌려줍니다 — 두 번 들어갈 일은 없습니다
  const already = await readMember(db, clubId, uid)
  if (already) {
    return {
      status: 200,
      json: {
        ok: true,
        alreadyMember: true,
        membership: {
          kind: 'club',
          clubId,
          clubName: already.clubName || clubName,
          role: already.role === 'manager' ? 'manager' : 'member',
          code: joinCodeFor(clubId, already.clubName || clubName),
        },
      },
    }
  }

  const id = joinDocId(clubId, uid)
  const doc = {
    kind,
    clubId,
    clubName,
    school: normalizeText(body.school, 60),
    userId: uid,
    userName: normalizeText(body.userName, 40),
    userInitial: normalizeText(body.userInitial, 4),
    state: 'pending',
    reason: '',
    // 생성 신청에만 — 동아리 공식 계정에서 이 코드를 보내 달라고 합니다
    code: kind === 'create' ? `BANDY-${String(crypto.randomInt(1_000_000)).padStart(6, '0')}` : '',
    createdAt: Date.now(),
    decidedAt: null,
    decidedBy: '',
  }
  // 같은 동아리로 다시 신청하면 덮어씁니다 — 거절당한 뒤 다시 보내는 길입니다
  await db.collection(CLUB_JOINS_COLLECTION).doc(id).set(doc)
  return { status: 200, json: { ok: true, request: serializeJoin(id, doc) } }
}

async function handleMine(db, _body, uid) {
  const snap = await db
    .collection(CLUB_JOINS_COLLECTION)
    .where('userId', '==', uid)
    .get()
  const rows = snap.docs
    .map((d) => serializeJoin(d.id, d.data()))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
  return { status: 200, json: { ok: true, request: rows[0] || null } }
}

async function handleCancel(db, body, uid) {
  const id = normalizeText(body.requestId, 200)
  if (!id) return { status: 400, json: { ok: false, error: 'request_id_required' } }
  const ref = db.collection(CLUB_JOINS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 200, json: { ok: true } }
  // 내 신청만 거둘 수 있습니다
  if (snap.data()?.userId !== uid) return { status: 403, json: { ok: false, error: 'not_yours' } }
  await ref.delete()
  return { status: 200, json: { ok: true } }
}

async function handleMembership(db, _body, uid) {
  const snap = await db
    .collection(CLUB_MEMBERS_COLLECTION)
    .where('userId', '==', uid)
    .get()
  if (snap.empty) return { status: 200, json: { ok: true, membership: null } }
  // 한 사람이 여러 동아리에 들 수 있지만 지금 화면은 하나만 씁니다 — 운영진 쪽을 먼저
  const rows = snap.docs.map((d) => d.data())
  const row = rows.find((r) => r.role === 'manager') || rows[0]
  return {
    status: 200,
    json: {
      ok: true,
      membership: {
        kind: row.kind === 'venue' ? 'venue' : 'club',
        clubId: row.clubId,
        clubName: row.clubName || row.clubId,
        role: row.role === 'manager' ? 'manager' : 'member',
        code: joinCodeFor(row.clubId, row.clubName || row.clubId),
      },
    },
  }
}

/* ─────────────────────── 받는 쪽 (운영진) ─────────────────────── */

async function handleInbox(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied

  const snap = await db
    .collection(CLUB_JOINS_COLLECTION)
    .where('clubId', '==', clubId)
    .where('kind', '==', 'join')
    .get()
  const requests = snap.docs
    .map((d) => serializeJoin(d.id, d.data()))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
  return { status: 200, json: { ok: true, requests } }
}

async function handleDecide(db, body, uid) {
  const id = normalizeText(body.requestId, 200)
  const state = body.state === 'approved' ? 'approved' : body.state === 'rejected' ? 'rejected' : ''
  if (!id || !state) return { status: 400, json: { ok: false, error: 'invalid_input' } }

  const reason = normalizeText(body.reason, 200)
  // 조용히 사라지면 보낸 사람은 고장 난 줄 알고 다시 보냅니다
  if (state === 'rejected' && !reason) {
    return { status: 400, json: { ok: false, error: 'reason_required' } }
  }

  const ref = db.collection(CLUB_JOINS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'request_not_found' } }
  const req = snap.data()

  // 생성 신청은 동아리가 아니라 밴디가 확인합니다 (이름 선점 때문입니다)
  if (req.kind === 'create') {
    return { status: 403, json: { ok: false, error: 'create_needs_bandy' } }
  }
  if (req.state !== 'pending') {
    return { status: 409, json: { ok: false, error: 'already_decided' } }
  }

  const denied = await requireManager(db, req.clubId, uid)
  if (denied) return denied

  const decidedAt = Date.now()
  await ref.update({ state, reason, decidedAt, decidedBy: uid })

  if (state === 'approved') {
    // 역할은 언제나 부원입니다 — 운영진은 기존 운영진이 따로 올립니다
    await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(req.clubId, req.userId)).set({
      clubId: req.clubId,
      clubName: req.clubName || '',
      userId: req.userId,
      name: req.userName || '',
      initial: req.userInitial || '',
      school: req.school || '',
      kind: 'club',
      role: 'member',
      joinedAt: Date.now(),
    })
  }

  return { status: 200, json: { ok: true, request: serializeJoin(id, { ...req, state, reason, decidedAt }) } }
}

/* ─────────────────────────── 부원 ─────────────────────────── */

async function handleMembers(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  // 남의 동아리 명단을 보여 주면 거기서 운영진을 올릴 수도 있게 됩니다
  const mine = await readMember(db, clubId, uid)
  if (!mine) return { status: 403, json: { ok: false, error: 'not_member' } }

  const rows = await listMembers(db, clubId)
  const members = rows
    .map((r) => ({ ...serializeMember(r), me: r.userId === uid }))
    .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name, 'ko') : a.role === 'manager' ? -1 : 1))
  return { status: 200, json: { ok: true, members } }
}

async function handleSetRole(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  const userId = normalizeText(body.userId, 120)
  const role = body.role === 'manager' ? 'manager' : body.role === 'member' ? 'member' : ''
  if (!clubId || !userId || !role) return { status: 400, json: { ok: false, error: 'invalid_input' } }

  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied

  const target = await readMember(db, clubId, userId)
  if (!target) return { status: 404, json: { ok: false, error: 'member_not_found' } }

  if (role === 'member' && target.role === 'manager') {
    const rows = await listMembers(db, clubId)
    const managers = rows.filter((r) => r.role === 'manager')
    // 마지막 운영진이 내려가면 공연도 못 올리고 정산도 못 받는 동아리가 남습니다
    if (managers.length <= 1) return { status: 409, json: { ok: false, error: 'last_manager' } }
  }

  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, userId)).update({ role })
  return { status: 200, json: { ok: true } }
}

async function handleHandOverAndLeave(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  const toUserId = normalizeText(body.toUserId, 120)
  if (!clubId || !toUserId) return { status: 400, json: { ok: false, error: 'invalid_input' } }
  if (toUserId === uid) return { status: 400, json: { ok: false, error: 'cannot_hand_to_self' } }

  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied

  const target = await readMember(db, clubId, toUserId)
  if (!target) return { status: 404, json: { ok: false, error: 'member_not_found' } }

  // 올리고 나서 나갑니다 — 순서가 바뀌면 중간에 운영진이 0명인 때가 생깁니다
  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, toUserId)).update({ role: 'manager' })
  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).delete()
  return { status: 200, json: { ok: true } }
}

/**
 * 그냥 나가기.
 *
 * 마지막 운영진인데 남은 사람이 있으면 막습니다 — 그 동아리는 공연도 못
 * 올리고 정산도 못 받는 채로 남습니다. 넘길 사람을 고르는 길
 * (`hand-over-and-leave`)이 화면에 따로 있습니다. 혼자면 그냥 나갑니다.
 */
async function handleLeave(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  const mine = await readMember(db, clubId, uid)
  if (!mine) return { status: 200, json: { ok: true } }

  if (mine.role === 'manager') {
    const rows = await listMembers(db, clubId)
    const managers = rows.filter((r) => r.role === 'manager')
    if (managers.length <= 1 && rows.length > 1) {
      return { status: 409, json: { ok: false, error: 'hand_over_first' } }
    }
  }

  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).delete()
  return { status: 200, json: { ok: true } }
}

/**
 * 공연장으로 등록하기.
 *
 * 동아리와 달리 「찾아서 들어가는」 자리가 없습니다 — 적은 그 공연장이 곧
 * 자기 것이라서 온보딩에서 바로 소속이 생깁니다. 공개 전 확인은 따로입니다:
 * 여기서는 콘솔만 열리고, 비는 날이 남들에게 보이는 것은 그 뒤입니다.
 */
async function handleClaimVenue(db, body, uid) {
  const venueName = normalizeText(body.clubName, 60)
  if (!venueName) return { status: 400, json: { ok: false, error: 'club_name_required' } }

  // 같은 사람이 다시 등록하면 같은 자리를 씁니다 — 기기마다 늘어나지 않게
  const clubId = `venue-${slugify(venueName, 'venue')}-${safeId(uid)}`.slice(0, 120)
  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).set({
    clubId,
    clubName: venueName,
    userId: uid,
    name: normalizeText(body.userName, 40),
    initial: normalizeText(body.userInitial, 4),
    school: '',
    kind: 'venue',
    role: 'manager',
    joinedAt: Date.now(),
  })

  return {
    status: 200,
    json: {
      ok: true,
      membership: { kind: 'venue', clubId, clubName: venueName, role: 'manager', code: joinCodeFor(clubId, venueName) },
    },
  }
}

/* ───────────────────── 생성 신청 (밴디 확인) ───────────────────── */

async function handleAdminPending(db) {
  const snap = await db
    .collection(CLUB_JOINS_COLLECTION)
    .where('kind', '==', 'create')
    .where('state', '==', 'pending')
    .get()
  const requests = snap.docs
    .map((d) => serializeJoin(d.id, d.data()))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
  return { status: 200, json: { ok: true, requests } }
}

async function handleAdminDecide(db, body) {
  const id = normalizeText(body.requestId, 200)
  const state = body.state === 'approved' ? 'approved' : body.state === 'rejected' ? 'rejected' : ''
  if (!id || !state) return { status: 400, json: { ok: false, error: 'invalid_input' } }

  const reason = normalizeText(body.reason, 200)
  if (state === 'rejected' && !reason) {
    return { status: 400, json: { ok: false, error: 'reason_required' } }
  }

  const ref = db.collection(CLUB_JOINS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'request_not_found' } }
  const req = snap.data()
  if (req.kind !== 'create') return { status: 400, json: { ok: false, error: 'not_a_create_request' } }
  if (req.state !== 'pending') return { status: 409, json: { ok: false, error: 'already_decided' } }

  await ref.update({ state, reason, decidedAt: Date.now(), decidedBy: 'bandy' })

  if (state === 'approved') {
    // 동아리를 만든 사람이 첫 운영진입니다
    await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(req.clubId, req.userId)).set({
      clubId: req.clubId,
      clubName: req.clubName || '',
      userId: req.userId,
      name: req.userName || '',
      initial: req.userInitial || '',
      school: req.school || '',
      kind: 'club',
      role: 'manager',
      joinedAt: Date.now(),
    })
    /**
     * 탐색 목록에도 올립니다.
     *
     * 처음에는 「반쯤 채운 동아리를 공개 목록에 바로 올리지 않는다」 고
     * 빼 뒀는데, 그러면 **승인해 줘도 아무도 그 동아리에 들어올 수
     * 없습니다.** 참여 신청은 목록에서 고른 동아리로만 보낼 수 있으니까요.
     * 승인했다는 건 그 동아리가 있다는 뜻이니 목록에 있어야 맞습니다.
     *
     * 지어낸 값은 넣지 않습니다 — 부원 수도 창단 연도도 비워 두고, 운영진이
     * 프로필에서 채웁니다(`/api/clubs` 의 update-profile). 이미 있는
     * 동아리면 덮지 않습니다.
     */
    const clubRef = db.collection(CLUBS_COLLECTION).doc(req.clubId)
    const club = await clubRef.get()
    if (!club.exists) {
      await clubRef.set({
        name: req.clubName || req.clubId,
        university: req.school || '',
        category: normalizeCategory(''),
        tagline: '',
        intro: '',
        tags: [],
        memberCount: null,
        foundedYear: null,
        emblem: '',
        accent: '',
        instagram: '',
        contactEmail: '',
        openToExchange: true,
        connectionCount: 0,
        eventCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    }
  }

  return { status: 200, json: { ok: true } }
}

/* ─────────────────────────── 입구 ─────────────────────────── */

export async function handleClubJoinsRequest(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method_not_allowed' })

  const { action, ...body } = req.body || {}
  const isUser = USER_ACTIONS.has(action)
  const isAdmin = ADMIN_ACTIONS.has(action)
  if (!isUser && !isAdmin) return res.status(400).json({ ok: false, error: 'unknown_action' })

  const bearer = getBearerToken(req)

  let uid = null
  if (isUser) {
    uid = verifySessionToken(bearer)
    // 몸통에 적어 보낸 userId 는 쓰지 않습니다 — 남의 신청을 승인할 수 있습니다
    if (!uid) return res.status(401).json({ ok: false, error: 'unauthorized' })
  } else if (!verifyAdminToken(bearer)) {
    return res.status(401).json({ ok: false, error: 'unauthorized' })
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
      case 'create':
        result = await handleCreate(db, body, uid)
        break
      case 'mine':
        result = await handleMine(db, body, uid)
        break
      case 'cancel':
        result = await handleCancel(db, body, uid)
        break
      case 'membership':
        result = await handleMembership(db, body, uid)
        break
      case 'inbox':
        result = await handleInbox(db, body, uid)
        break
      case 'decide':
        result = await handleDecide(db, body, uid)
        break
      case 'members':
        result = await handleMembers(db, body, uid)
        break
      case 'set-role':
        result = await handleSetRole(db, body, uid)
        break
      case 'hand-over-and-leave':
        result = await handleHandOverAndLeave(db, body, uid)
        break
      case 'leave':
        result = await handleLeave(db, body, uid)
        break
      case 'claim-venue':
        result = await handleClaimVenue(db, body, uid)
        break
      case 'admin-pending':
        result = await handleAdminPending(db)
        break
      case 'admin-decide':
        result = await handleAdminDecide(db, body)
        break
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' })
    }
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[clubJoinsApi] error:', error)
    return res.status(500).json({ ok: false, error: 'server_error' })
  }
}
