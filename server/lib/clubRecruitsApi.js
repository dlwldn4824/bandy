import { getAdminDb, mapFirestoreError } from './firebaseAdmin.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import { verifySessionToken } from './sessionToken.js'
import { CLUB_MEMBERS_COLLECTION, memberDocId } from './clubJoinsApi.js'
import { checkRateLimit, recordRateLimitFailure, getClientIp } from './rateLimit.js'
import {
  CLUBS_COLLECTION,
  normalizeText,
  normalizeCount,
  randomId,
  slugify,
  toMillis,
} from './bandyCore.js'

/**
 * 모집 글 — 「함께 공연할 팀 2팀 구해요」.
 *
 * 화면(S5)에는 「올리기」 가 있었습니다. 누르면 임시 저장을 **지우고**
 * 동아리 목록으로 나갔습니다. 아무 데도 안 올라갔습니다. 공연장과 팀
 * 수와 소개까지 적은 사람이 잃는 것이 전부였고, 「임시 저장」 이
 * 「올리기」 보다 안전한 버튼이었습니다.
 *
 * 받는 쪽(S25 교류 탭의 「팀 구해요」)도 비어 있었습니다. 적어 둔 값을
 * 그리다가 「없는 동아리가 2팀 구해요 하고 서 있다」 는 문제로 치워
 * 놨기 때문입니다. 이 길이 그 둘을 잇습니다.
 *
 * **왜 clubEvents 에 얹지 않았나.** 모양은 비슷합니다 — 제목 · 날짜 ·
 * 공연장. 하지만 공연이 아닙니다. 표를 안 팔고, 단계가 없고, 팀이
 * 모이면 끝납니다. 같은 모음에 두면 공연을 읽는 자리 전부가 「이건
 * 모집 글이니 빼라」 를 알아야 하고 — 둘러보기 · 홈 · 지도 · 달력 ·
 * 예매 · 입장 · 정산 · 통계 — 한 군데만 빠뜨리면 표를 팔 수 없는
 * 모집 글이 예매 단추를 달고 섭니다. 조용히 틀리는 쪽이라 갈라 뒀습니다.
 */

const RECRUITS_COLLECTION = 'clubRecruits'

/** 공연장을 어떻게 잡는가 — S5 의 선택지 두 개 그대로 */
const VENUE_KINDS = ['bandy', 'own']

/** 글의 상태. 닫힌 글은 목록에서 빠지지만 우리 동아리에는 남습니다 */
const RECRUIT_STATES = ['open', 'closed']

const PUBLIC_ACTIONS = new Set(['list', 'get'])
const CLUB_ACTIONS = new Set(['upsert', 'close', 'delete', 'mine'])

const WRITE_SCOPE = 'club-recruit-write'

/** 밴디 참가비는 팀당 5만 원 고정입니다 — 사업 구조라 몸통에서 받지 않습니다 */
export const FEE_PER_TEAM = 50000

function normalizeVenueKind(value) {
  const v = normalizeText(value, 10)
  return VENUE_KINDS.includes(v) ? v : 'bandy'
}

function normalizeState(value) {
  const v = normalizeText(value, 10)
  return RECRUIT_STATES.includes(v) ? v : 'open'
}

export function serializeRecruit(id, data = {}) {
  const need = normalizeCount(data.need, { min: 1, max: 12, fallback: 1 })
  const joined = normalizeCount(data.joined, { min: 0, max: 12, fallback: 0 })
  return {
    id,
    clubId: data.clubId || '',
    clubName: data.clubName || '',
    university: data.university || '',
    title: data.title || '',
    /** 「2026. 03 중 (협의 가능)」 처럼 글로 적습니다 — 아직 날이 안 잡혔습니다 */
    when: data.when || '',
    venueKind: normalizeVenueKind(data.venueKind),
    venueName: data.venueName || '',
    need,
    joined,
    /** 몇 팀이 더 필요한가 — 화면이 세지 않게 여기서 셉니다 */
    short: Math.max(need - joined, 0),
    feePerTeam: FEE_PER_TEAM,
    about: data.about || '',
    status: normalizeState(data.status),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  }
}

/**
 * 이 사람이 이 동아리 운영진인가.
 *
 * `clubEventsApi` 의 `requireClubAccess` 와 같은 뜻입니다. 모집 글은
 * 운영진만 올립니다 — 부원이 동아리 이름으로 아무 공연이나 모집하면
 * 그 동아리가 책임질 일이 생깁니다.
 */
async function requireManager(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { error: { status: 400, json: { ok: false, error: 'invalid_club_id' } } }

  if (body.__adminOverride === true) return { clubId }

  const club = await db.collection(CLUBS_COLLECTION).doc(clubId).get()
  if (!club.exists) return { error: { status: 404, json: { ok: false, error: 'club_not_found' } } }

  if (uid) {
    const member = await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).get()
    if (member.exists && member.data()?.role === 'manager') {
      return { clubId, uid, club: club.data() || {} }
    }
  }
  return { error: { status: 403, json: { ok: false, error: 'not_a_manager' } } }
}

/**
 * 열려 있는 모집 글. 교류 탭이 읽습니다.
 *
 * 닫힌 글은 안 보냅니다 — 다 모인 공연에 제안을 보내면 상대도
 * 보낸 쪽도 헛일입니다.
 */
async function handleList(db, body) {
  const limit = Math.min(Math.max(normalizeCount(body.limit) || 60, 1), 200)
  const snap = await db
    .collection(RECRUITS_COLLECTION)
    .where('status', '==', 'open')
    .limit(limit)
    .get()

  const posts = snap.docs
    .map((d) => serializeRecruit(d.id, d.data()))
    // 다 모인 글은 닫지 않아도 목록에서 뺍니다 — 「0팀 더 필요」 가 서 있으면 안 됩니다
    .filter((p) => p.short > 0)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))

  return { status: 200, json: { ok: true, posts } }
}

async function handleGet(db, body) {
  const id = normalizeText(body.recruitId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_recruit_id' } }
  const snap = await db.collection(RECRUITS_COLLECTION).doc(id).get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'recruit_not_found' } }
  return { status: 200, json: { ok: true, post: serializeRecruit(snap.id, snap.data()) } }
}

/** 우리 동아리가 올린 글 — 닫힌 것까지 전부 */
async function handleMine(db, body, uid) {
  const access = await requireManager(db, body, uid)
  if (access.error) return access.error

  const snap = await db
    .collection(RECRUITS_COLLECTION)
    .where('clubId', '==', access.clubId)
    .get()
  const posts = snap.docs
    .map((d) => serializeRecruit(d.id, d.data()))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  return { status: 200, json: { ok: true, posts } }
}

/**
 * 올리거나 고칩니다.
 *
 * id 를 적어 보내면 고치기입니다. 그때 그 글이 **우리 것인지** 봅니다 —
 * 동아리 등록은 누구나, 그 자리에서 운영진이라, 「운영진이다」 만으로는
 * 아무것도 보증하지 않습니다 (공연 고치기에서 뚫려 있던 그 자리).
 */
async function handleUpsert(db, body, uid, req) {
  const access = await requireManager(db, body, uid)
  if (access.error) return access.error

  /**
   * 고치려는 것이 **우리 글인지** 먼저 봅니다.
   *
   * 적어 보낸 것이 제대로 찼는지를 먼저 보면, 남의 글을 건드리려 한
   * 사람에게 「무엇이 모자랍니다」 를 알려 주게 됩니다. 손댈 수 없는
   * 것에 대해서는 아무것도 알려 주지 않는 편이 맞습니다.
   */
  const given = normalizeText(body.recruitId || body.id, 120)
  if (given) {
    const prev = await db.collection(RECRUITS_COLLECTION).doc(given).get()
    if (prev.exists && prev.data()?.clubId !== access.clubId) {
      return { status: 403, json: { ok: false, error: 'forbidden' } }
    }
  }

  const title = normalizeText(body.title, 80)
  const need = normalizeCount(body.need, { min: 1, max: 12, fallback: 0 })
  if (!title || !need) return { status: 400, json: { ok: false, error: 'invalid_payload' } }

  const clientIp = getClientIp(req)
  const limit = await checkRateLimit(WRITE_SCOPE, clientIp, {
    maxFailures: 30,
    windowMs: 15 * 60 * 1000,
  })
  if (!limit.allowed) {
    return {
      status: 429,
      json: { ok: false, error: 'rate_limited', retryAfterMs: limit.retryAfterMs },
    }
  }
  await recordRateLimitFailure(WRITE_SCOPE, clientIp, { windowMs: 15 * 60 * 1000 })

  const venueKind = normalizeVenueKind(body.venueKind)
  const payload = {
    clubId: access.clubId,
    clubName: normalizeText(body.clubName, 60) || access.club?.name || '',
    university: access.club?.university || '',
    title,
    when: normalizeText(body.when, 60),
    venueKind,
    // 「밴디 빈 날에서 연결」 은 아직 자리가 없는 상태입니다. 공연장
    // 이름을 적어 두면 잡힌 자리처럼 보입니다.
    venueName: venueKind === 'own' ? normalizeText(body.venueName, 60) : '',
    need,
    joined: normalizeCount(body.joined, { min: 0, max: 12, fallback: 1 }),
    about: normalizeText(body.about, 1000),
    updatedAt: new Date(),
  }

  const id = given || randomId(slugify(title, 'recruit'))
  const ref = db.collection(RECRUITS_COLLECTION).doc(id)
  const existing = await ref.get()
  if (!existing.exists) {
    payload.createdAt = new Date()
    payload.status = 'open'
  }

  await ref.set(payload, { merge: true })
  const saved = await ref.get()
  return { status: 200, json: { ok: true, post: serializeRecruit(saved.id, saved.data()) } }
}

/**
 * 닫습니다 — 팀이 다 모였거나, 공연이 엎어졌을 때.
 *
 * 지우기와 갈라 둔 이유: 제안을 보낸 동아리가 있을 수 있습니다. 글이
 * 통째로 사라지면 보낸 쪽은 자기가 무엇에 제안했는지 못 봅니다.
 * 되돌릴 수 있게 `status` 만 옮깁니다.
 */
async function handleClose(db, body, uid) {
  const access = await requireManager(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.recruitId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_recruit_id' } }

  const ref = db.collection(RECRUITS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'recruit_not_found' } }
  if (snap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  // 되돌릴 수 있어야 합니다 — 잘못 닫은 글을 못 열면 다시 적어야 합니다
  const status = body.open === true ? 'open' : 'closed'
  await ref.set({ status, updatedAt: new Date() }, { merge: true })
  const saved = await ref.get()
  return { status: 200, json: { ok: true, post: serializeRecruit(saved.id, saved.data()) } }
}

async function handleDelete(db, body, uid) {
  const access = await requireManager(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.recruitId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_recruit_id' } }

  const ref = db.collection(RECRUITS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 200, json: { ok: true, deleted: true } }
  if (snap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  await ref.delete()
  return { status: 200, json: { ok: true, deleted: true } }
}

export async function handleClubRecruitsRequest(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })

  const { action, ...body } = req.body || {}
  /*
    몸통에서 온 깃발을 먼저 치웁니다.

    `__adminOverride` 는 관리자 토큰이 확인됐을 때 저희가 세우는 표시입니다.
    같은 표시를 쓰는 다른 길(공연 · 교류 · 공지 · 공연장)은 치우고 시작하는데
    여기만 빠져 있었습니다. 몸통은 보내는 사람이 적는 것이라, 쪽지 하나 없이
    그 칸에 true 를 적어 보내면 운영진 확인이 통째로 지나갔습니다 — 아무
    동아리 이름으로 모집 글을 올리고, 남의 글을 닫고 지울 수 있었습니다.
  */
  delete body.__adminOverride
  const isPublic = PUBLIC_ACTIONS.has(action)
  const isClub = CLUB_ACTIONS.has(action)
  if (!isPublic && !isClub) {
    return res.status(400).json({ ok: false, error: 'unknown_action' })
  }

  const bearer = getBearerToken(req)
  const hasAdminToken = verifyAdminToken(bearer)
  if (isClub && hasAdminToken) body.__adminOverride = true

  // 몸통에 적어 보낸 userId 는 쓰지 않습니다 — 적는 대로 믿으면 아무나
  // 남의 동아리 이름으로 모집 글을 올립니다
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
      case 'get':
        result = await handleGet(db, body)
        break
      case 'mine':
        result = await handleMine(db, body, uid)
        break
      case 'upsert':
        result = await handleUpsert(db, body, uid, req)
        break
      case 'close':
        result = await handleClose(db, body, uid)
        break
      case 'delete':
        result = await handleDelete(db, body, uid)
        break
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' })
    }
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[clubRecruitsApi] error:', error)
    const mapped = mapFirestoreError(error)
    return res.status(mapped === 'internal_error' ? 500 : 503).json({ ok: false, error: mapped })
  }
}
