import { manageCodeOk } from './manageCodeGuard.js'
import { getAdminDb, mapFirestoreError } from './firebaseAdmin.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import {
  CLUBS_COLLECTION,
  CLUB_EVENTS_COLLECTION,
  CLUB_CONNECTIONS_COLLECTION,
  EVENT_RESERVATIONS_COLLECTION,
  normalizePayState,
  CLUB_CATEGORIES,
  normalizeCategory,
  normalizeText,
  normalizeTags,
  normalizeCount,
  serializeClub,
  serializeClubEvent,
  serializeConnection,
  slugify,
  META_COLLECTION,
  CLUB_INDEX_DOC,
  rememberUniversity,
  generateManageCode,
  hashManageCode,
  isDefaultName,
} from './bandyCore.js'
import { USERS_COLLECTION } from './userRecord.js'
import { SEED_CLUBS, SEED_EVENTS, SEED_CONNECTIONS } from './bandySeedData.js'
import { CLUB_FOLLOWS_COLLECTION, CLUB_MEMBERS_COLLECTION } from './clubJoinsApi.js'

const PUBLIC_ACTIONS = new Set(['list', 'get', 'categories', 'people'])
const CLUB_ACTIONS = new Set(['verify-code', 'update-profile'])
const ADMIN_ACTIONS = new Set(['upsert', 'delete', 'seed-demo', 'reset-manage-code'])

const DAY_MS = 24 * 60 * 60 * 1000

function matchesQuery(club, q) {
  if (!q) return true
  const needle = q.toLowerCase()
  return [club.name, club.university, club.tagline, club.intro, ...(club.tags || [])]
    .filter(Boolean)
    .some((field) => String(field).toLowerCase().includes(needle))
}

/** 한 번에 내주는 동아리 수 */
const LIST_LIMIT_DEFAULT = 60
const LIST_LIMIT_MAX = 200

/**
 * 동아리 목록.
 *
 * 전에는 **모음 전체를 매번 읽고** 메모리에서 걸렀습니다. 동아리가 늘면
 * 사람 수 × 동아리 수로 읽기가 늘어나는 모양입니다 — 만 명이 각자 한 번씩
 * 열고 동아리가 500 곳이면 한 번에 500만 건이었습니다. 느려지는 건 물론이고
 * 요금이 동아리 수에 비례해 올랐습니다.
 *
 * 그래서 거르기를 쿼리로 옮기고 상한을 달았습니다. **복합 지수가 필요한
 * 모양은 피했습니다** — where 하나에 orderBy 를 붙이면 지수를 따로 만들어
 * 배포해야 하고, 그걸 잊으면 운영에서 목록이 그냥 비어 버립니다. 거를 때는
 * limit 까지만 받아 와 그 안에서 정렬합니다. 한 학교의 동아리가 상한을
 * 넘는 일은 없습니다.
 */
async function handleList(db, body) {
  const category = body.category ? normalizeCategory(body.category) : ''
  const university = normalizeText(body.university, 60)
  const q = normalizeText(body.q, 60)
  const limit = Math.min(
    Math.max(normalizeCount(body.limit) || LIST_LIMIT_DEFAULT, 1),
    LIST_LIMIT_MAX,
  )

  let query = db.collection(CLUBS_COLLECTION)
  if (university) query = query.where('university', '==', university)
  if (category) query = query.where('category', '==', category)

  // 거르지 않을 때만 orderBy 를 씁니다 — 한 칸 정렬은 지수가 이미 있습니다.
  // 거를 때 붙이면 복합 지수가 필요해집니다.
  const snap = university || category
    ? await query.limit(limit).get()
    : await query.orderBy('connectionCount', 'desc').limit(limit).get()

  let clubs = snap.docs.map((d) => serializeClub(d.id, d.data()))

  // 글자 찾기는 Firestore 가 못 합니다. 받아 온 범위 안에서만 거릅니다 —
  // 상한을 넘는 동아리까지 뒤지지 않는다는 뜻입니다.
  if (q) clubs = clubs.filter((c) => matchesQuery(c, q))

  // 교류 연결이 많은 동아리를 먼저 — 탐색 첫 화면의 기본 정렬
  clubs.sort((a, b) => b.connectionCount - a.connectionCount || a.name.localeCompare(b.name, 'ko'))

  return {
    status: 200,
    json: {
      ok: true,
      clubs,
      universities: await readUniversities(db, snap, Boolean(university || category)),
      categories: CLUB_CATEGORIES,
      /** 상한에 닿았으면 더 있다는 뜻입니다 */
      truncated: snap.size >= limit,
    },
  }
}

/**
 * 학교 목록.
 *
 * 전에는 동아리 문서 전체에서 뽑았습니다 — 목록을 거르든 말든 모음 전체를
 * 읽어야 했던 이유가 이것이었습니다. 등록할 때 한 줄 적어 두는 쪽으로
 * 바꿨습니다 (`meta/clubIndex`). 아직 없으면 지금 받아 온 것으로 답하고,
 * 다음 등록에서 채워집니다.
 */
async function readUniversities(db, snap, filtered) {
  const sort = (list) =>
    Array.from(new Set(list.filter(Boolean))).sort((a, b) =>
      String(a).localeCompare(String(b), 'ko'),
    )

  let missing = false
  try {
    const doc = await db.collection(META_COLLECTION).doc(CLUB_INDEX_DOC).get()
    const saved = doc.exists ? doc.data()?.universities : null
    if (Array.isArray(saved) && saved.length > 0) return sort(saved)
    missing = true
  } catch {
    /* 집계를 못 읽어도 목록은 내줍니다 */
  }

  const seen = sort(snap.docs.map((d) => d.data()?.university))

  // 거른 조회에서 뽑으면 그 학교 하나만 나옵니다. 집계가 비어 있는 동안
  // 「없는 학교」 로 거르면 학교 고르기가 통째로 빈 채로 뜨던 자리입니다.
  if (filtered) return missing ? [] : seen

  // 거르지 않은 조회가 지나갈 때 집계를 채웁니다. 이 코드가 생기기 전에
  // 등록된 동아리는 집계에 없어서, 한 번은 이렇게 메워야 합니다.
  if (missing && seen.length > 0) {
    try {
      await db
        .collection(META_COLLECTION)
        .doc(CLUB_INDEX_DOC)
        .set({ universities: seen, backfilledAt: new Date() }, { merge: true })
    } catch {
      /* 못 적어도 이번 답은 맞습니다 */
    }
  }
  return seen
}

async function handleGet(db, body) {
  const id = normalizeText(body.clubId || body.id, 80)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_club_id' } }

  const snap = await db.collection(CLUBS_COLLECTION).doc(id).get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'club_not_found' } }

  const club = serializeClub(snap.id, snap.data())

  /*
    팔로워 수 · 부원 수.

    전에는 세려고 문서를 천 건까지 통째로 읽었습니다. 페이지를 한 번 열
    때마다 팔로워 수 + 부원 수만큼 읽기가 나갔고, 팔로우를 누르면 또
    그만큼이었습니다. 이제 count() 로 셉니다 — 천 건을 세도 읽기 한 번
    값입니다. 등호 하나로 거르는 count 는 자동으로 깔린 단일 필드 지수로
    돌아서 따로 지수를 배포할 일이 없습니다. 그래도 못 세면 예전처럼
    읽어서 셉니다(윗값 1000).
  */
  const FOLLOW_CAP = 1000
  const countOf = async (collection) => {
    const q = db.collection(collection).where('clubId', '==', id)
    try {
      if (typeof q.count === 'function') {
        const agg = await q.count().get()
        const n = Number(agg.data()?.count)
        if (Number.isFinite(n)) return { n, capped: false }
      }
    } catch {
      // 아래에서 읽어서 셉니다
    }
    const snap = await q.limit(FOLLOW_CAP).get()
    return { n: snap.size, capped: snap.size >= FOLLOW_CAP }
  }
  const [followCount, memberCount] = await Promise.all([
    countOf(CLUB_FOLLOWS_COLLECTION),
    countOf(CLUB_MEMBERS_COLLECTION),
  ])
  club.followers = followCount.n
  club.followersCapped = followCount.capped

  /*
    부원 수는 명단을 셉니다 (운영진 포함).

    동아리 문서의 `memberCount` 는 만들 때 적은 대략의 인원입니다. 사람이
    들어와도 아무도 고치지 않았습니다. 「부원」 은 명단에 실제로 든 사람만
    셉니다 — 적은 값은 아래에서 규모(`declaredSize`)로 따로 나갑니다.
  */
  /*
    만들 때 적은 「대략 몇 명」 은 규모로 따로 내보냅니다. 전에는 그 값이
    목록에서 「부원 26명」 으로 보였고, 페이지를 열면 명단 수(1명)로
    바뀌어 같은 동아리가 두 숫자를 말했습니다.
  */
  club.declaredSize = normalizeCount(snap.data()?.memberCount) || null
  // 만들 때 묻지 않던 항목 — 운영진에게 「채워 주세요」 를 띄웁니다
  club.missing = [
    !snap.data()?.category ? '갈래' : null,
    !club.declaredSize ? '규모' : null,
  ].filter(Boolean)
  club.memberCount = memberCount.n

  const eventsSnap = await db
    .collection(CLUB_EVENTS_COLLECTION)
    .where('clubId', '==', id)
    .get()
  /*
    초안은 빼고 내보냅니다. 이 응답은 로그인 없이 누구나 받는데, 전에는
    「우리만 봅니다」 인 초안까지 같이 나갔습니다. 화면은 이 목록으로
    동아리 공연을 그립니다(공연 목록을 따로 한 번 더 받지 않습니다).
  */
  const events = eventsSnap.docs
    .map((d) => serializeClubEvent(d.id, d.data()))
    .filter((e) => e.stage !== 'draft')
    .sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0))

  // 수락된 교류만 공개 — 대기/거절 건은 동아리 콘솔에서만 보입니다.
  const [fromSnap, toSnap] = await Promise.all([
    db
      .collection(CLUB_CONNECTIONS_COLLECTION)
      .where('fromClubId', '==', id)
      .where('status', '==', 'accepted')
      .get(),
    db
      .collection(CLUB_CONNECTIONS_COLLECTION)
      .where('toClubId', '==', id)
      .where('status', '==', 'accepted')
      .get(),
  ])

  const partnerIds = new Set()
  /*
    교류를 맺으며 등록한 「같이 한 공연」 — 밴디에 올리지 않은 지난 공연입니다.
    전에는 밴디에서 함께 연 공연만 세서, 교류 목록에는 「같이 한 공연 ·
    26-1 연합공연」 이 보이는데 동아리 페이지는 「함께 한 공연은 아직
    없습니다」 였습니다.
  */
  const recordedBy = new Map()
  for (const d of [...fromSnap.docs, ...toSnap.docs]) {
    const data = d.data() || {}
    const partnerId = data.fromClubId === id ? data.toClubId : data.fromClubId
    if (!partnerId) continue
    partnerIds.add(partnerId)
    const title = String(data.sharedShowTitle || '').trim()
    if (title) {
      const list = recordedBy.get(partnerId) || []
      list.push({ id: `recorded:${d.id}`, title, startsAt: null, when: String(data.sharedShowWhen || '') })
      recordedBy.set(partnerId, list)
    }
  }

  let connectedClubs = []
  /** 교류를 맺은 동아리가 우리를 「함께 여는 동아리」 로 올린 공연 — 우리 페이지에도 세웁니다 */
  const hostedForUs = []
  if (partnerIds.size > 0) {
    const partnerDocs = await db.getAll(
      ...Array.from(partnerIds).map((pid) => db.collection(CLUBS_COLLECTION).doc(pid))
    )
    /*
      「이 동아리 부원 · 교류 링크로 들어온 예매」 는 상대가 누구든 같습니다.
      전에는 교류 상대마다 이 두 질의를 다시 보냈습니다. 한 번만 읽어 나눠 씁니다.
    */
    const mine = partnerDocs.some((d) => d.exists) ? await myBookings(db, id) : null
    connectedClubs = await Promise.all(
      partnerDocs
        .filter((d) => d.exists)
        .map(async (d) => {
          // 상대가 올린 공연은 한 번만 읽어, 함께 한 공연을 세는 데와 우리 페이지에 세우는 데 같이 씁니다
          const theirDocs = await db
            .collection(CLUB_EVENTS_COLLECTION)
            .where('clubId', '==', d.id)
            .get()
            .then((s) => s.docs)
            .catch(() => undefined)
          for (const doc of theirDocs || []) {
            if (coHostedWith(doc.data(), id)) hostedForUs.push(serializeClubEvent(doc.id, doc.data()))
          }
          return {
            ...serializeClub(d.id, d.data()),
            ...(await sharedHistory(db, id, d.id, eventsSnap.docs, recordedBy.get(d.id) || [], mine, theirDocs)),
          }
        })
    )
  }

  // 수락한 교류 상대의 공연만입니다 — 확인하지 않은 동아리 페이지에는 남의 공연을 세우지 않습니다
  const have = new Set(events.map((e) => e.id))
  for (const e of hostedForUs) {
    if (e.stage === 'draft' || have.has(e.id)) continue
    have.add(e.id)
    events.push(e)
  }
  events.sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0))

  return { status: 200, json: { ok: true, club, events, connectedClubs } }
}

/**
 * 두 동아리가 같이 한 일 — 교류 동아리 줄에 짧게 보여 줍니다.
 *
 * - `together`  함께 연 공연. 어느 쪽이 열었든, 다른 쪽이 「함께 여는 동아리」 에
 *               올라가 있으면 셉니다. 초안은 빼고 최근 것부터
 * - `visits`    그 동아리 부원이 이 동아리 공연을 예매한 횟수. 취소 · 환불은
 *               빼고, 교류 링크로 들어온 예매(`sourceClubId`)도 같이 셉니다
 * - `visitsBack` 거꾸로, 이 동아리 부원이 그 동아리 공연을 예매한 횟수
 *
 * 못 읽으면 빈 값입니다. 이것 때문에 동아리 페이지가 안 열리면 안 됩니다.
 */
/** 이 동아리 부원이 한 예매와, 이 동아리 교류 링크로 들어온 예매 — 상대마다 같은 값 */
async function myBookings(db, clubId) {
  try {
    const booked = (field, op, value) =>
      db.collection(EVENT_RESERVATIONS_COLLECTION).where(field, op, value).get()
    return await Promise.all([
      booked('bookerClubIds', 'array-contains', clubId),
      booked('sourceClubId', '==', clubId),
    ])
  } catch {
    return null
  }
}

const coHostedWith = (data, other) =>
  Array.isArray(data?.coHosts) && data.coHosts.some((c) => c?.clubId === other)

async function sharedHistory(db, clubId, partnerId, myEventDocs, recorded = [], mine = null, theirDocs) {
  try {
    const theirs =
      theirDocs || (await db.collection(CLUB_EVENTS_COLLECTION).where('clubId', '==', partnerId).get()).docs
    const together = [
      ...myEventDocs.filter((d) => coHostedWith(d.data(), partnerId)),
      ...theirs.filter((d) => coHostedWith(d.data(), clubId)),
    ]
      .map((d) => serializeClubEvent(d.id, d.data()))
      .filter((e) => e.stage !== 'draft')
      .sort((a, b) => (b.startsAt || 0) - (a.startsAt || 0))
      .map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt }))
    // 교류에 등록한 지난 공연을 뒤에 붙입니다. 밴디에서 함께 연 공연과 이름이 같으면 한 번만
    const named = new Set(together.map((e) => e.title))
    for (const r of recorded) if (!named.has(r.title)) { named.add(r.title); together.push(r) }

    const booked = (field, op, value) =>
      db.collection(EVENT_RESERVATIONS_COLLECTION).where(field, op, value).get()
    const [[theirMembers, theirLink], [myMembers, myLink]] = await Promise.all([
      Promise.all([
        booked('bookerClubIds', 'array-contains', partnerId),
        booked('sourceClubId', '==', partnerId),
      ]),
      mine || myBookings(db, clubId).then((r) => {
        if (!r) throw new Error('bookings_unreadable')
        return r
      }),
    ])
    // 한 예매가 두 길(부원 · 교류 링크)에 다 걸려도 한 번만 셉니다
    const countAt = (snaps, hostId) => {
      const seen = new Set()
      for (const d of snaps.flatMap((x) => x.docs)) {
        const data = d.data() || {}
        const pay = normalizePayState(data.payState, data.status)
        if (data.clubId === hostId && pay !== 'cancelled' && pay !== 'refunded') seen.add(d.id)
      }
      return seen.size
    }
    return {
      together: together.slice(0, 5),
      togetherCount: together.length,
      visits: countAt([theirMembers, theirLink], clubId),
      visitsBack: countAt([myMembers, myLink], partnerId),
    }
  } catch (error) {
    console.warn('[clubs] 교류 기록을 못 읽었습니다', error?.message || error)
    return { together: recorded.slice(0, 5), togetherCount: recorded.length, visits: 0, visitsBack: 0 }
  }
}

async function requireClubAccess(db, body) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { error: { status: 400, json: { ok: false, error: 'invalid_club_id' } } }

  const ref = db.collection(CLUBS_COLLECTION).doc(clubId)
  const snap = await ref.get()
  if (!snap.exists) return { error: { status: 404, json: { ok: false, error: 'club_not_found' } } }

  const data = snap.data() || {}
  const code = normalizeText(body.manageCode, 32)
  if (!(await manageCodeOk(clubId, code, data.manageCodeHash))) {
    return { error: { status: 403, json: { ok: false, error: 'invalid_manage_code' } } }
  }

  return { clubId, ref, data }
}

async function handleVerifyCode(db, body) {
  const access = await requireClubAccess(db, body)
  if (access.error) return access.error
  return {
    status: 200,
    json: { ok: true, club: serializeClub(access.clubId, access.data) },
  }
}

async function handleUpdateProfile(db, body) {
  const access = await requireClubAccess(db, body)
  if (access.error) return access.error

  const patch = { updatedAt: new Date() }
  if (body.tagline !== undefined) patch.tagline = normalizeText(body.tagline, 60)
  if (body.intro !== undefined) patch.intro = normalizeText(body.intro, 1200)
  if (body.tags !== undefined) patch.tags = normalizeTags(body.tags)
  if (body.instagram !== undefined) patch.instagram = normalizeText(body.instagram, 40)
  if (body.contactEmail !== undefined) patch.contactEmail = normalizeText(body.contactEmail, 80)
  if (body.memberCount !== undefined) {
    patch.memberCount = normalizeCount(body.memberCount, { max: 2000, fallback: 0 })
  }
  if (body.openToExchange !== undefined) patch.openToExchange = body.openToExchange === true

  await access.ref.set(patch, { merge: true })
  const updated = await access.ref.get()
  return { status: 200, json: { ok: true, club: serializeClub(updated.id, updated.data()) } }
}

async function handleAdminUpsert(db, body) {
  const name = normalizeText(body.name, 60)
  if (!name) return { status: 400, json: { ok: false, error: 'invalid_name' } }

  const id = normalizeText(body.clubId || body.id, 80) || slugify(name, 'club')
  const ref = db.collection(CLUBS_COLLECTION).doc(id)
  const existing = await ref.get()

  const payload = {
    name,
    university: normalizeText(body.university, 60),
    category: normalizeCategory(body.category),
    tagline: normalizeText(body.tagline, 60),
    intro: normalizeText(body.intro, 1200),
    tags: normalizeTags(body.tags),
    memberCount: normalizeCount(body.memberCount, { max: 2000, fallback: 0 }),
    foundedYear: normalizeCount(body.foundedYear, { min: 1900, max: 2100, fallback: 0 }) || null,
    emblem: normalizeText(body.emblem, 8),
    accent: normalizeText(body.accent, 16),
    instagram: normalizeText(body.instagram, 40),
    contactEmail: normalizeText(body.contactEmail, 80),
    openToExchange: body.openToExchange !== false,
    updatedAt: new Date(),
  }

  let manageCode = null
  if (!existing.exists) {
    payload.createdAt = new Date()
    payload.connectionCount = 0
    payload.eventCount = 0
    manageCode = generateManageCode()
    payload.manageCodeHash = hashManageCode(id, manageCode)
  }

  await ref.set(payload, { merge: true })
  // 학교 목록은 집계 문서에서 읽습니다. 적어 두지 않으면 거기에 안 뜹니다.
  await rememberUniversity(db, payload.university)
  const saved = await ref.get()

  return {
    status: 200,
    json: { ok: true, club: serializeClub(saved.id, saved.data()), manageCode },
  }
}

async function handleAdminDelete(db, body) {
  const id = normalizeText(body.clubId || body.id, 80)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_club_id' } }
  await db.collection(CLUBS_COLLECTION).doc(id).delete()
  return { status: 200, json: { ok: true, deleted: true } }
}

async function handleAdminResetManageCode(db, body) {
  const id = normalizeText(body.clubId || body.id, 80)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_club_id' } }

  const ref = db.collection(CLUBS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'club_not_found' } }

  const manageCode = generateManageCode()
  await ref.set({ manageCodeHash: hashManageCode(id, manageCode), updatedAt: new Date() }, { merge: true })
  return { status: 200, json: { ok: true, clubId: id, manageCode } }
}

/**
 * 파일럿 시드 — 동아리·행사·교류를 한 번에 생성합니다.
 * 운영진 코드는 저장하지 않고(해시만 보관) 이 응답으로 한 번만 돌려줍니다.
 */
async function handleSeedDemo(db, body) {
  const overwrite = body.overwrite === true
  const now = Date.now()
  const batch = db.batch()
  const manageCodes = {}

  const clubById = new Map(SEED_CLUBS.map((c) => [c.id, c]))

  // 교류 수락 건수를 미리 집계해 동아리 카드에 노출
  const connectionCounts = new Map()
  for (const conn of SEED_CONNECTIONS) {
    if (conn.status !== 'accepted') continue
    connectionCounts.set(conn.fromClubId, (connectionCounts.get(conn.fromClubId) || 0) + 1)
    connectionCounts.set(conn.toClubId, (connectionCounts.get(conn.toClubId) || 0) + 1)
  }
  const eventCounts = new Map()
  for (const ev of SEED_EVENTS) {
    eventCounts.set(ev.clubId, (eventCounts.get(ev.clubId) || 0) + 1)
  }

  let clubsWritten = 0
  for (const club of SEED_CLUBS) {
    const ref = db.collection(CLUBS_COLLECTION).doc(club.id)
    const existing = await ref.get()
    if (existing.exists && !overwrite) continue

    const manageCode = generateManageCode()
    manageCodes[club.id] = manageCode

    const { id, ...rest } = club
    batch.set(
      ref,
      {
        ...rest,
        connectionCount: connectionCounts.get(club.id) || 0,
        eventCount: eventCounts.get(club.id) || 0,
        manageCodeHash: hashManageCode(club.id, manageCode),
        createdAt: existing.exists ? existing.data()?.createdAt || new Date() : new Date(),
        updatedAt: new Date(),
      },
      { merge: true }
    )
    clubsWritten += 1
  }

  let eventsWritten = 0
  for (const ev of SEED_EVENTS) {
    const ref = db.collection(CLUB_EVENTS_COLLECTION).doc(ev.id)
    const existing = await ref.get()
    if (existing.exists && !overwrite) continue

    const club = clubById.get(ev.clubId)
    const { id, daysFromNow, ...rest } = ev

    // 시작 시각은 해당 날짜의 입장 시각에 맞춥니다.
    // (시드한 시점의 시:분이 그대로 남으면 "일시"와 "입장"이 어긋납니다.)
    const startsAt = new Date(now + daysFromNow * DAY_MS)
    const [doorHour, doorMinute] = String(ev.doorsAt || '19:00')
      .split(':')
      .map((part) => Number(part))
    startsAt.setHours(
      Number.isFinite(doorHour) ? doorHour : 19,
      Number.isFinite(doorMinute) ? doorMinute : 0,
      0,
      0
    )

    batch.set(
      ref,
      {
        ...rest,
        clubName: club?.name || '',
        university: club?.university || '',
        startsAt,
        status: 'upcoming',
        createdAt: existing.exists ? existing.data()?.createdAt || new Date() : new Date(),
        updatedAt: new Date(),
      },
      { merge: true }
    )
    eventsWritten += 1
  }

  let connectionsWritten = 0
  for (const conn of SEED_CONNECTIONS) {
    // 시드 교류는 결정적 ID로 — 재시드 시 중복 생성 방지
    const connId = `${conn.fromClubId}__${conn.toClubId}`
    const ref = db.collection(CLUB_CONNECTIONS_COLLECTION).doc(connId)
    const existing = await ref.get()
    if (existing.exists && !overwrite) continue

    const fromClub = clubById.get(conn.fromClubId)
    const toClub = clubById.get(conn.toClubId)
    const createdAt = new Date(now - (conn.daysAgo || 0) * DAY_MS)
    batch.set(
      ref,
      {
        fromClubId: conn.fromClubId,
        fromClubName: fromClub?.name || '',
        toClubId: conn.toClubId,
        toClubName: toClub?.name || '',
        status: conn.status,
        message: conn.message,
        requesterName: conn.requesterName,
        requesterContact: conn.requesterContact,
        createdAt,
        respondedAt: conn.status === 'pending' ? null : new Date(createdAt.getTime() + DAY_MS),
        updatedAt: new Date(),
      },
      { merge: true }
    )
    connectionsWritten += 1
  }

  await batch.commit()

  return {
    status: 200,
    json: {
      ok: true,
      clubsWritten,
      eventsWritten,
      connectionsWritten,
      /** 평문 운영진 코드는 여기서만 확인할 수 있습니다. */
      manageCodes,
    },
  }
}

/*
  동아리 페이지의 「부원」 · 「팔로워」 를 누르면 보이는 명단 — 로그인 없이 누구나 봅니다.
  닉네임 · 사진 · 운영진 여부만 내보냅니다. 실명 · 연락처 · 학교는 내보내지 않습니다.
*/
const PEOPLE_MAX = 200

async function handlePeople(db, body) {
  const id = normalizeText(body.clubId, 80)
  if (!id) return { status: 400, json: { ok: false, error: 'club_id_required' } }
  const followers = body.kind === 'followers'
  const snap = await db
    .collection(followers ? CLUB_FOLLOWS_COLLECTION : CLUB_MEMBERS_COLLECTION)
    .where('clubId', '==', id)
    .limit(PEOPLE_MAX)
    .get()
  const rows = snap.docs.map((d) => d.data() || {}).filter((r) => r.userId && r.kind !== 'venue')
  const users = rows.length ? await db.getAll(...rows.map((r) => db.collection(USERS_COLLECTION).doc(r.userId))) : []
  const people = rows
    .map((r, i) => {
      const u = users[i]?.exists ? users[i].data() || {} : {}
      const nick = String(u.nickname || '').trim()
      return {
        // 프로필 닉네임이 없으면 들어올 때 적어 둔 닉네임(r.name) — 실명은 쓰지 않습니다
        name: [nick, String(r.name || '').trim()].find((x) => x && !isDefaultName(x)) || '이름 미입력',
        image: String(u.profileImage || ''),
        manager: !followers && r.role === 'manager',
      }
    })
    .sort((a, b) => (a.manager === b.manager ? a.name.localeCompare(b.name, 'ko') : a.manager ? -1 : 1))
  return { status: 200, json: { ok: true, people } }
}

export async function handleClubsRequest(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })

  const { action, ...body } = req.body || {}
  const isPublic = PUBLIC_ACTIONS.has(action)
  const isClub = CLUB_ACTIONS.has(action)
  const isAdmin = ADMIN_ACTIONS.has(action)

  if (!isPublic && !isClub && !isAdmin) {
    return res.status(400).json({ ok: false, error: 'unknown_action' })
  }

  if (isAdmin && !verifyAdminToken(getBearerToken(req))) {
    return res.status(401).json({ ok: false, error: 'unauthorized' })
  }

  if (action === 'categories') {
    return res.status(200).json({ ok: true, categories: CLUB_CATEGORIES })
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
      case 'list':
        result = await handleList(db, body)
        break
      case 'get':
        result = await handleGet(db, body)
        break
      case 'people':
        result = await handlePeople(db, body)
        break
      case 'verify-code':
        result = await handleVerifyCode(db, body)
        break
      case 'update-profile':
        result = await handleUpdateProfile(db, body)
        break
      case 'upsert':
        result = await handleAdminUpsert(db, body)
        break
      case 'delete':
        result = await handleAdminDelete(db, body)
        break
      case 'reset-manage-code':
        result = await handleAdminResetManageCode(db, body)
        break
      case 'seed-demo':
        result = await handleSeedDemo(db, body)
        break
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' })
    }
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[clubsApi] error:', error)
    const mapped = mapFirestoreError(error)
    return res.status(mapped === 'internal_error' ? 500 : 503).json({ ok: false, error: mapped })
  }
}
