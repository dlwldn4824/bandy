import { createHash, randomInt } from 'node:crypto'
import { getAdminDb, mapFirestoreError } from './firebaseAdmin.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import { verifySessionToken } from './sessionToken.js'
import { bytesFromDataUrl, sniff, putPoster, removePoster, storageUrlFor, MAX_BYTES } from './posterUpload.js'
import { CLUB_MEMBERS_COLLECTION, CLUB_FOLLOWS_COLLECTION, memberDocId } from './clubJoinsApi.js'
import { normalizeName, normalizePhone } from './guestNormalize.js'
import { checkRateLimit, recordRateLimitFailure, getClientIp } from './rateLimit.js'
import { manageCodeOk } from './manageCodeGuard.js'
import { geocodeRough, geocodeVenue, readCoords } from './geocode.js'
import { cleanRunPlan } from './runPlan.js'
import { cleanShop, cleanEncore, encoreOf, shopOf, tallyEncore, stockDelta, takeStock, negate } from './showExtras.js'
import { readUser, readLikes, changeLikes, LIKES_MAX, USERS_COLLECTION } from './userRecord.js'
import { notifyReceipt, notifyPaid, notifyCancelled, notifyChanged } from './bookingSms.js'
import { openInvoice, closeInvoice } from './autoDeposit.js'
import { depositHookAction } from './depositNotes.js'
import { pushToUsers, pushPaid } from './push.js'
import { askCoHosts } from './clubConnectionsApi.js'
import {
  applyRelease,
  liveReserved,
  readRelease,
  removeSeatShards,
  reserveSeats,
  seatBaseOf,
  shardSum,
  syncSeatCount,
} from './seats.js'
import {
  CLUBS_COLLECTION,
  CLUB_EVENTS_COLLECTION,
  CLUB_CONNECTIONS_COLLECTION,
  EVENT_RESERVATIONS_COLLECTION,
  EVENT_CREW_COLLECTION,
  normalizeCategory,
  normalizeBank,
  normalizeStage,
  normalizePayState,
  statusForPayState,
  EVENT_STAGES,
  normalizeText,
  normalizeTags,
  normalizeCount,
  serializeClubEvent,
  serializeReservation,
  serializeCrew,
  serializeCrewShow,
  crewDocId,
  slugify,
  randomId,
  toMillis,
  amountOf,
  addonsOf,
  addonDueOf,
  publicIdOf,
  isDefaultName,
  looksLikeRealName,
  looksLikeRealPhone,
} from './bandyCore.js'

/**
 * 방명록이 사는 자리.
 *
 * `messages` 는 2025년 공연 앱의 방명록입니다 — 공연 하나뿐이던 때라
 * 어느 공연인지 적지 않고, 비우는 길이 운영자 코드에 걸려 있습니다.
 * 밴디는 공연이 여럿이니 공연별로 모읍니다.
 */
const EVENT_GUESTBOOK_COLLECTION = 'eventGuestbook'

const GUESTBOOK_MAX = 300
const GUESTBOOK_SCOPE = 'event-guestbook-add'

const PUBLIC_ACTIONS = new Set([
  'list',
  'get',
  'reserve',
  // 예매한 뒤에 굿즈 · 음료만 더 담습니다. 로그인은 안에서 봅니다(reserve 와 같음)
  'add-goods',
  'my-reservations',
  'cancel',
  // 관객이 할 수 있는 말은 「보냈어요」 까지입니다. 확인은 운영진이 합니다.
  'report-paid',
  // 방명록은 누구나 읽습니다. 적는 것은 로그인한 사람만(USER_ACTIONS).
  'guestbook-list',
  // 앵콜 곡 투표. 예매와 같이 이름과 번호로 찾고, 입장한 티켓만 받습니다
  'encore-state',
  'encore-vote',
])

/**
 * 로그인한 사람이면 되는 동작 — 운영진이어야 하는 것과 갈라 둡니다.
 *
 * 전에는 둘뿐이었습니다. 공개 아니면 운영진. 그래서 「관객이지만 이
 * 사람이 누구인지는 알아야 하는」 일을 둘 데가 없었습니다. 방명록이
 * 그렇습니다 — 누구나 읽지만, 아무 이름으로나 적게 두면 남의 이름으로
 * 적을 수 있습니다.
 */
const USER_ACTIONS = new Set([
  'guestbook-add',
  /**
   * 공연진이 자기가 서는 공연을 보는 길. 운영진 쪽(CLUB_ACTIONS)에 두면
   * 공연진이 못 보고, 공개 쪽(PUBLIC_ACTIONS)에 두면 쪽지 없이도 열려서
   * 아무나 남의 공연진 명단을 읽습니다.
   */
  'event-crew',
  'my-crew-shows',
  /**
   * 찜한 공연. 쪽지에 적힌 사람의 것만 읽고 고칩니다. 누구 것인지를
   * 몸통으로 받지 않으니 남의 찜에 닿을 길이 없습니다.
   */
  'my-likes',
  'my-likes-update',
])

const CLUB_ACTIONS = new Set([
  'club-reservations',
  'club-set-crew',
  'mark-attended',
  'club-entry-feed',
  'club-upsert-event',
  'club-delete-event',
  'club-poster-upload',
  'club-set-stage',
  'club-set-run-plan',
  'club-set-extras',
  'club-encore-tally',
  'club-confirm-paid',
  'club-deposit-hook',
  'club-mark-refunded',
  'club-add-guests',
  'club-remove-guest',
])
const ADMIN_ACTIONS = new Set(['upsert', 'delete', 'all-reservations', 'stats'])

const RESERVE_SCOPE = 'club-event-reserve'
const LOOKUP_SCOPE = 'club-event-lookup'
/**
 * 앵콜 투표는 따로 셉니다. 공연장에서는 관객 수십 명이 같은 와이파이(같은
 * 주소)로 한꺼번에 누릅니다. 예매 조회와 같은 한도를 쓰면 몇 명만 눌러도
 * 나머지가 막힙니다.
 */
const ENCORE_SCOPE = 'club-event-encore'

function reservationId(eventId, phone) {
  // 한 행사 · 한 연락처 = 한 예약 (재예약은 같은 문서를 갱신)
  return `${eventId}__${normalizePhone(phone)}`
}

/**
 * 입장 코드 — QR 에 들어갈 값.
 *
 * 문서 이름(`reservationId`)을 그대로 쓸 수는 없습니다. 거기엔 연락처가
 * 들어 있어서, QR 을 찍으면 누구든 그 사람 전화번호를 읽습니다. 공연장
 * 입구에서 남의 폰 화면을 찍는 일은 막을 수가 없습니다.
 *
 * 그래서 뜻 없는 코드를 따로 냅니다. 입구에서 이 코드로 예매를 찾고,
 * 코드만으로는 누구인지도 어느 공연인지도 알 수 없습니다.
 *
 * 헷갈리는 글자(0·O·1·I)는 뺐습니다 — 안 읽히면 손으로 쳐야 합니다.
 */
function makeEntryCode() {
  const chars = '23456789ACDEFGHJKLMNPQRSTUVWXYZ'
  let out = ''
  for (let i = 0; i < 12; i += 1) {
    // 맞히면 남의 자리로 들어갈 수 있는 값이라 Math.random 을 쓰지 않습니다
    out += chars[randomInt(chars.length)]
  }
  return out
}

/**
 * 입장 코드가 없는 예매에 코드를 채워 줍니다.
 *
 * 코드를 내기 전에 들어온 예매가 이미 있습니다. 그대로 두면 그 사람들
 * 티켓에는 QR 이 영영 안 생깁니다. 티켓을 열거나 운영진이 명단을 열 때
 * 빈 것을 채웁니다.
 *
 * 관객과 운영진이 같은 때 열면 둘이 서로 다른 코드를 낼 수 있어서,
 * 문서를 다시 읽고 비어 있을 때만 적습니다 (트랜잭션). 못 적으면 코드
 * 없이 돌려줍니다. 그 티켓은 입구에서 이름으로 찾습니다.
 */
async function withEntryCodes(db, docs) {
  return Promise.all(
    docs.map(async (d) => {
      const data = d.data()
      if (data.entryCode) return { id: d.id, data }
      try {
        const ref = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(d.id)
        const entryCode = await db.runTransaction(async (tx) => {
          const now = await tx.get(ref)
          const had = now.exists ? now.data()?.entryCode : ''
          if (had) return had
          const made = makeEntryCode()
          tx.set(ref, { entryCode: made }, { merge: true })
          return made
        })
        return { id: d.id, data: { ...data, entryCode } }
      } catch {
        return { id: d.id, data }
      }
    })
  )
}

/**
 * 이 사람이 이 동아리 운영진인가. 초안을 보여 줄지 정할 때만 씁니다.
 *
 * `requireClubAccess` 와 달리 못 들어와도 에러가 아닙니다 — 관객은
 * 그냥 초안이 빠진 목록을 봅니다.
 */
async function isManagerOf(db, clubId, uid) {
  if (!clubId || !uid) return false
  try {
    const snap = await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).get()
    return snap.exists && snap.data()?.role === 'manager'
  } catch {
    return false
  }
}

/**
 * 주소는 있는데 좌표가 없는 공연을 다시 찾아봅니다.
 *
 * 좌표는 저장할 때 한 번만 찾았습니다. 그때 주소 검색이 늦거나 막히면
 * 좌표가 빈 채로 남았고, 운영진이 같은 공연을 다시 저장하기 전에는
 * 지도에 영영 안 꽂혔습니다.
 */
// shortcut: 목록 한 번에 한 건만, 읽는 사람이 기다립니다(최대 5초). 빈 좌표가 여러 건씩 쌓이면 따로 도는 작업으로 옮깁니다
const GEO_RETRY_MS = 6 * 60 * 60 * 1000
async function retryCoords(db, docs) {
  const now = Date.now()
  const doc = docs.find((d) => {
    const e = d.data()
    return e.venueAddress && !readCoords(e.venueLat, e.venueLng) && now - (Number(e.geoTriedAt) || 0) > GEO_RETRY_MS
  })
  if (!doc) return null
  const e = doc.data()
  const found = await geocodeVenue(e.venueName, e.venueAddress)
  // 정확한 자리를 못 구했고 대략 위치도 아직 없으면 그것만이라도 구합니다
  const near = found || readCoords(e.aroundLat, e.aroundLng) ? null : await geocodeRough(e.venueAddress)
  const patch = found
    ? { venueLat: found.lat, venueLng: found.lng, venuePlaceId: found.placeId || null, venuePlaceName: found.placeName || null, aroundLat: null, aroundLng: null }
    : near
      ? { aroundLat: near.lat, aroundLng: near.lng }
      : null
  await db
    .collection(CLUB_EVENTS_COLLECTION)
    .doc(doc.id)
    .set({ geoTriedAt: now, ...patch }, { merge: true })
  return patch ? { id: doc.id, patch } : null
}

async function handleList(db, body, uid) {
  const category = body.category ? normalizeCategory(body.category) : ''
  const clubId = normalizeText(body.clubId, 80)
  const university = normalizeText(body.university, 60)
  const q = normalizeText(body.q, 60).toLowerCase()
  const includePast = body.includePast === true

  /**
   * 모음 전체를 매번 읽고 메모리에서 걸렀습니다. 사람 수 × 공연 수로
   * 읽기가 늘어나는 모양입니다. 동아리 목록에서 고친 것과 같은 자리입니다.
   *
   * 거를 때는 복합 지수가 필요 없는 모양으로 둡니다. where 에 orderBy
   * 를 붙이면 지수를 따로 만들어 배포해야 하고, 그걸 잊으면 운영에서
   * 목록이 에러도 없이 그냥 비어 버립니다.
   */
  const limit = Math.min(Math.max(normalizeCount(body.limit) || 100, 1), 300)
  let query = db.collection(CLUB_EVENTS_COLLECTION)
  if (clubId) query = query.where('clubId', '==', clubId)
  if (category) query = query.where('category', '==', category)
  if (university) query = query.where('university', '==', university)
  /*
    거르는 조건이 없으면(홈 · 지도 · 검색) 정렬 없이 앞 N 건을 읽고 있었습니다.
    문서 id 순 앞 N 건이라, 지난 공연을 읽었다 버리고 공연이 늘면 다가오는
    공연이 아예 목록에서 빠질 수 있었습니다. 필드 하나로만 거르고 정렬하는
    모양은 자동 단일 필드 지수로 돌아서 지수를 따로 배포할 일이 없습니다.
    (날짜가 없는 공연은 이 목록에서 빠집니다 — 만들 때 날짜를 받습니다.)
  */
  const plain = !clubId && !category && !university
  if (plain && !includePast) {
    // startsAt 은 날짜형(Timestamp)으로 저장됩니다 — 숫자로 비교하면 하나도 안 걸립니다
    query = query.where('startsAt', '>=', new Date(Date.now() - 12 * 60 * 60 * 1000)).orderBy('startsAt', 'asc')
  } else if (plain) {
    query = query.orderBy('startsAt', 'desc')
  }

  const snap = await query.limit(limit).get()
  let events = snap.docs.map((d) => serializeClubEvent(d.id, d.data()))
  const pin = await retryCoords(db, snap.docs).catch(() => null)
  if (pin) Object.assign(events.find((e) => e.id === pin.id) || {}, pin.patch)

  /**
   * 초안은 「우리만 봅니다」 입니다. 그 말이 뜻을 가지려면 목록에서
   * 빠져야 합니다. 우리 동아리를 보고 있는 운영진에게만 남겨 둡니다.
   */
  if (!(clubId && (await isManagerOf(db, clubId, uid)))) {
    events = events.filter((e) => e.stage !== 'draft')
  }
  if (q) {
    events = events.filter((e) =>
      [e.title, e.clubName, e.university, e.venueName, e.description, ...(e.tags || [])]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    )
  }

  const now = Date.now()
  if (!includePast) {
    events = events.filter((e) => !e.startsAt || e.startsAt >= now - 12 * 60 * 60 * 1000)
  }

  // 가까운 행사 먼저 — 탐색·홈 모두 같은 정렬을 씁니다.
  events.sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0))

  return { status: 200, json: { ok: true, events } }
}

async function handleGet(db, body, uid) {
  const id = normalizeText(body.eventId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const snap = await db.collection(CLUB_EVENTS_COLLECTION).doc(id).get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }

  const event = serializeClubEvent(snap.id, snap.data())

  /*
    예매 화면이 보는 남은 자리는 그 자리에서 다시 셉니다. 공연 문서의 합계는
    몰릴 때 1.5초에 한 번만 적어서 조금 늦을 수 있습니다 (seats.js).
  */
  if (event.stage === 'selling') {
    try {
      const reserved = await liveReserved(db, snap.id, snap.data())
      event.reservedCount = reserved
      event.seatsLeft = event.capacity > 0 ? Math.max(0, event.capacity - reserved) : null
    } catch {
      /* 못 세면 적어 둔 합계를 씁니다 */
    }
  }

  // 초안은 주소를 알아도 안 열립니다. 목록에서만 빼면 링크 하나로
  // 그대로 열려서, 「우리만 봅니다」 가 거짓말이 됩니다.
  if (event.stage === 'draft' && !(await isManagerOf(db, event.clubId, uid))) {
    return { status: 404, json: { ok: false, error: 'event_not_found' } }
  }

  let club = null
  if (event.clubId) {
    const clubSnap = await db.collection(CLUBS_COLLECTION).doc(event.clubId).get()
    if (clubSnap.exists) {
      const data = clubSnap.data() || {}
      club = {
        id: clubSnap.id,
        name: data.name || '',
        university: data.university || '',
        category: normalizeCategory(data.category),
        emblem: data.emblem || '',
        accent: data.accent || '',
        tagline: data.tagline || '',
        /**
         * 입금 계좌 — **예매자가 봐야 하는 값입니다.**
         *
         * 전에는 운영진 기기에만 있어서, 예매자 화면의 입금 안내는 늘
         * 「아직 등록 전」 이었습니다. 돈을 보낼 곳이 없는 티켓을 팔던
         * 셈입니다. 그래서 공연을 읽을 때 **그 공연을 연 동아리** 것을
         * 하나만 같이 보냅니다 — 동아리 목록에 얹으면 한 번 부르는 것으로
         * 모든 동아리 계좌가 쏟아집니다.
         *
         * 적는 쪽은 운영진만입니다 (`clubJoins` 의 `bank-save`).
         */
        bank: normalizeBank(data.bank),
      }
    }
  }

  return { status: 200, json: { ok: true, event, club } }
}

/**
 * 예약 — 정원을 넘지 않게 여덟 칸에 나눠 자리를 잡습니다 (seats.js).
 * sourceClubId 가 있고 두 동아리가 수락된 교류 관계면 viaConnection 으로 표시해
 * "교류를 통해 유입된 관객" 지표로 집계합니다.
 */
/**
 * 새 예매가 들어오면 그 동아리 운영진 폰으로 알립니다.
 *
 * 운영진은 예매가 늘었는지 앱을 열어 세어 봐야 알았습니다. 처음 예매했거나
 * 취소한 뒤 다시 한 경우에만 보냅니다 — 매수만 고친 것까지 울리면 같은
 * 사람이 단추 하나로 운영진 폰을 계속 울릴 수 있습니다. 같은 공연의 알림은
 * 한 묶음(tag)으로 겹쳐서, 많이 들어와도 알림 창이 넘치지 않습니다.
 * 못 보내도 예매는 된 것입니다.
 */
async function pushNewBooking(db, reservation) {
  const clubId = reservation?.clubId
  if (!clubId) return
  try {
    const members = await db.collection(CLUB_MEMBERS_COLLECTION).where('clubId', '==', clubId).get()
    const managers = members.docs.map((d) => d.data()).filter((m) => m.role === 'manager').map((m) => m.userId)
    await pushToUsers(db, managers, {
      title: `${reservation.eventTitle || '공연'} 새 예매`,
      body: `${reservation.name}님이 ${reservation.headcount || 1}매 예매했습니다.`,
      link: `/ui/show/${encodeURIComponent(reservation.eventId)}/guests`,
      tag: `booking:${reservation.eventId}`,
    })
  } catch (error) {
    console.warn('[push] 새 예매 알림을 못 보냈습니다', error?.message || error)
  }
}

async function handleReserve(db, body, req) {
  const eventId = normalizeText(body.eventId, 120)
  const phone = normalizePhone(body.phone)
  const headcount = normalizeCount(body.headcount, { min: 1, max: 10, fallback: 1 })
  const sourceClubId = normalizeText(body.sourceClubId, 80)
  // 로그인한 채 예매했는지. 안 했어도 예매는 됩니다
  const bookerId = verifySessionToken(getBearerToken(req)) || ''
  // 예매는 로그인하고 실명을 적어 둔 사람만 합니다. 예매자 이름은 적어 보낸 값이 아니라 계정의 실명입니다
  if (!bookerId) return { status: 401, json: { ok: false, error: 'login_required' } }
  const account = await db.collection(USERS_COLLECTION).doc(bookerId).get()
  const name = normalizeName(account.exists ? account.data()?.realName : '')
  if (isDefaultName(name) || !looksLikeRealName(name)) {
    return { status: 403, json: { ok: false, error: 'real_name_required' } }
  }
  /*
    예매한 사람이 어느 동아리 부원인지도 같이 적어 둡니다. 교류 동아리 줄의
    「그 동아리 부원이 이 동아리 공연을 몇 번 봤는지」 가 이것을 셉니다. 나중에
    예매 전체를 훑어 세는 것보다 예매할 때 한 번 적는 쪽이 쌉니다.
  */
  let bookerClubIds = []
  if (bookerId) {
    try {
      const mine = await db.collection(CLUB_MEMBERS_COLLECTION).where('userId', '==', bookerId).limit(20).get()
      bookerClubIds = [...new Set(mine.docs.map((d) => d.data()?.clubId).filter(Boolean))]
    } catch {
      bookerClubIds = []
    }
  }

  if (!eventId || !name || phone.length < 9) {
    return { status: 400, json: { ok: false, error: 'invalid_payload' } }
  }
  if (!looksLikeRealPhone(phone)) return { status: 400, json: { ok: false, error: 'invalid_phone' } }

  /*
    누구를 세는지.

    전에는 IP 로만 셌습니다. 학교 와이파이는 수백 명이 IP 하나를 같이 써서,
    예매가 열리면 스무 명째부터 「잠시 뒤에」 를 봤습니다. 로그인한 사람은
    계정으로 셉니다. 로그인 없이 하는 예매만 IP 로 세고, 한도를 넉넉히 둡니다.

    세다가 오류가 나면(몰려서 늦는 등) 예매를 막지 않습니다. 세는 장치 때문에
    표를 못 사면 안 됩니다.
  */
  const limitKey = bookerId ? `user:${bookerId}` : getClientIp(req)
  const limitWindow = { windowMs: 10 * 60 * 1000 }
  try {
    const limit = await checkRateLimit(RESERVE_SCOPE, limitKey, { maxFailures: bookerId ? 20 : 60, ...limitWindow })
    if (!limit.allowed) {
      return { status: 429, json: { ok: false, error: 'rate_limited', retryAfterMs: limit.retryAfterMs } }
    }
    await recordRateLimitFailure(RESERVE_SCOPE, limitKey, limitWindow)
  } catch (error) {
    console.warn('[reserve] 횟수를 못 셌습니다', error?.code || error?.message || error)
  }

  const eventRef = db.collection(CLUB_EVENTS_COLLECTION).doc(eventId)
  const resRef = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(reservationId(eventId, phone))

  /*
    공연은 트랜잭션 밖에서 읽습니다.

    전에는 예매마다 트랜잭션 안에서 공연 문서를 읽고 예매 수를 고쳤습니다.
    그러면 예매가 공연 문서 앞에 한 줄로 서서, 예매가 열리는 순간 수백 명이
    누르면 대부분 시간이 다 돼 오류를 봤습니다. 자리는 이제 여덟 칸에 나눠
    셉니다(seats.js). 그 사이 운영진이 마감을 누르거나 정원을 바꾸면 그
    순간 들어오던 예매 몇 건에는 늦게 반영될 수 있습니다.
  */
  const eventSnap = await eventRef.get()
  if (!eventSnap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }
  const eventData = eventSnap.data() || {}
  if (eventData.status === 'closed') return { status: 409, json: { ok: false, error: 'event_closed', seatsLeft: null } }

  /**
   * 「예매 중」 일 때만 받습니다.
   *
   * 단계가 폰 안에만 있을 때는 여기서 볼 것이 없었습니다. 그래서
   * 운영진이 마감을 눌러도 서버는 계속 받았고, 아직 초안인 공연에도
   * 주소만 알면 예매가 들어왔습니다. 여닫는 버튼이 그림이었습니다.
   */
  const stage = normalizeStage(eventData.stage)
  if (stage !== 'selling') return { status: 409, json: { ok: false, error: `not_selling_${stage}`, seatsLeft: null } }

  const capacity = normalizeCount(eventData.capacity, { fallback: 0 })
  const base = seatBaseOf(eventData)
  /*
    굿즈 · 음료 — 공연의 판매 목록(shop)에 있는 것만, 값은 **서버의 값**으로.
    화면이 보낸 값을 믿으면 0원짜리 굿즈를 만들어 낼 수 있습니다.
    수량을 적은 품목은 아래 `moveStock` 이 예매할 때 줄이고, 모자라면 받지 않습니다.
  */
  const shop = shopOf(eventData.shop)
  const wanted = Array.isArray(body.addons) ? body.addons.slice(0, 30) : []
  const addons = []
  for (const w of wanted) {
    const item = shop.find((s) => s.id === String(w?.id ?? ''))
    const qty = normalizeCount(w?.qty, { min: 0, max: 10, fallback: 0 })
    if (!item || qty === 0) continue
    if (addons.some((a) => a.id === item.id)) continue
    addons.push({ id: item.id, name: item.name, price: item.price, qty })
  }
  const addonTotal = addons.reduce((sum, a) => sum + a.price * a.qty, 0)
  /*
    보낼 돈이 없으면 **예매 즉시 확정**입니다(무료 티켓 · 굿즈 없음).
    받을 돈이 없는데 「입금 대기」로 두면 관객은 0원 입금 화면을 보고,
    운영진은 한 명씩 「확인」을 눌러야 입장 QR 이 나갔습니다.
    무료 티켓이어도 굿즈 · 음료를 담았으면 그 값은 입금을 받습니다.
  */
  const free = amountOf(eventData.price, { headcount, addonTotal }) === 0

  // 교류 경유 여부 (읽기 전용)
  let viaConnection = false
  if (sourceClubId) {
    const hostClubId = eventData.clubId || ''
    if (hostClubId && hostClubId !== sourceClubId) {
      const [a, b] = await Promise.all([
        db
          .collection(CLUB_CONNECTIONS_COLLECTION)
          .where('fromClubId', '==', sourceClubId)
          .where('toClubId', '==', hostClubId)
          .where('status', '==', 'accepted')
          .limit(1)
          .get(),
        db
          .collection(CLUB_CONNECTIONS_COLLECTION)
          .where('fromClubId', '==', hostClubId)
          .where('toClubId', '==', sourceClubId)
          .where('status', '==', 'accepted')
          .limit(1)
          .get(),
      ])
      viaConnection = !a.empty || !b.empty
    }
  }

  const startsOverFor = (existing) => {
    const was = normalizePayState(existing?.payState, existing?.status)
    return !existing || was === 'cancelled' || was === 'refunded'
  }

  /** 자리를 잡는 트랜잭션 안에서 부릅니다 — `existing` 은 그 순간의 예매입니다 */
  const payloadFor = (existing, seatShards) => {
    /**
     * 취소했던 자리에 다시 예매하면 **입금은 처음부터**입니다.
     *
     * merge 로 적는데 payState 를 안 적어서, 환불까지 받은 예매를 다시
     * 예매하면 새 티켓이 「환불 완료」 로 떴습니다. 확인된 적 있던 자리는
     * 돈을 다시 내지 않았는데 「입금 확인됨」 이었습니다. 매수만 고치는
     * 재예약(아직 살아 있는 예매)은 그대로 둡니다 — 확인된 입금이
     * 풀리면 운영진이 통장을 다시 봐야 합니다.
     */
    const wasPayState = normalizePayState(existing?.payState, existing?.status)
    const startsOver = !existing || wasPayState === 'cancelled' || wasPayState === 'refunded'

    const payload = {
      eventId,
      eventTitle: eventData.title || '',
      clubId: eventData.clubId || '',
      clubName: eventData.clubName || '',
      name,
      phone,
      headcount,
      addons,
      addonTotal,
      // 어느 칸에 앉았는지 — 취소하면 그 칸에서 뺍니다 (seats.js)
      seatShards,
      viaConnection: viaConnection || existing?.viaConnection === true,
      sourceClubId: sourceClubId || existing?.sourceClubId || '',
      status: 'reserved',
      startsAt: eventData.startsAt || null,
      createdAt: existing?.createdAt || new Date(),
      updatedAt: new Date(),
      // 한 번 낸 코드는 그대로 둡니다 — 매수만 고쳤는데 QR 이 바뀌면
      // 이미 찍어 둔 화면이 입구에서 안 먹습니다
      entryCode: existing?.entryCode || makeEntryCode(),
      // 로그인한 채 예매했으면 누구인지 적어 둡니다. 공연이 바뀔 때 그 사람 기기로
      // 알리는 데에만 쓰고, 밖으로는 내보내지 않습니다
      ...(bookerId ? { userId: bookerId, bookerClubIds } : {}),
      ...(startsOver
        ? {
            payState: free ? 'confirmed' : 'waiting',
            paidAt: free ? new Date() : null,
            paidBy: free ? 'free' : null,
            refundedAt: null,
            attendedAt: null,
            cancelledAt: null,
            dueAddons: [],
            // 알림 문자를 보냈다는 표시도 처음부터입니다 — 새 예매의 입금
            // 확인과 하루 전 문자는 다시 가야 합니다 (bookingSms.js)
            // 무료는 접수 문자가 곧 확정 문자입니다(bookingSms.notifyReceipt) —
            // 운영진이 확인을 다시 눌러도 한 번 더 가지 않게 적어 둡니다
            paidSmsAt: free ? new Date() : null,
            remindedAt: null,
            remindedFor: null,
          }
        : {
            // 매수만 고친 재예매 — 저장은 merge 라 상태가 그대로 남지만, 이 값이
            // 응답으로도 나갑니다. 빼 두면 확정된 예매가 「입금 대기」 로 읽혀
            // 화면이 입금 화면으로 보냈습니다. 같은 값을 다시 적습니다.
            payState: wasPayState,
            paidAt: existing?.paidAt ?? null,
            paidBy: existing?.paidBy ?? null,
          }),
    }

    return payload
  }

  /*
    이미 살아 있는 예매를 고치는 길 — **처음 예매한 이름이어야 합니다.**

    예매 문서 이름이 `공연 + 연락처` 라서, 남의 번호로 다시 예매하면 그
    예매에 닿았습니다. 이름을 안 봐서 남의 예매가 내 이름으로 바뀌고, 입금
    확인된 티켓의 입장 코드까지 응답으로 받아 갔습니다.

    입금이 확인(또는 「보냈어요」)된 예매는 **금액이 바뀌는 고침**을 받지
    않습니다. 상태를 그대로 둔 채 매수 · 굿즈만 늘면 낸 적 없는 표가 생깁니다.
    무료처럼 금액이 그대로인 고침은 됩니다.
  */
  const before = await resRef.get()
  if (before.exists) {
    const cur = before.data() || {}
    if (!startsOverFor(cur)) {
      if (normalizeName(cur.name) !== name) {
        return { status: 409, json: { ok: false, error: 'reservation_exists', seatsLeft: null } }
      }
      const state = normalizePayState(cur.payState, cur.status)
      const owes = amountOf(eventData.price, { headcount, addonTotal })
      // 추가 구매분이 걸려 있으면 금액이 같아도 받지 않습니다 — 굿즈를 통째로 갈아 끼우면 안 낸 것이 낸 것으로 바뀝니다
      const dues = addonsOf(cur.dueAddons).length > 0
      if (['confirmed', 'reported', 'entered'].includes(state) && (dues || owes !== amountOf(eventData.price, cur))) {
        return { status: 409, json: { ok: false, error: 'paid_locked', seatsLeft: null } }
      }
    }
  }

  /*
    재고 — 수량을 적은 품목이 있는 공연에서만 공연 문서를 트랜잭션으로 엽니다.
    매수를 고치는 재예매면 이미 쥔 것과의 차이만 움직입니다. 자리를 못 잡으면
    가져간 재고를 돌려놓습니다.
  */
  let stockTaken = null
  if (shop.some((item) => item.stock !== null)) {
    const took = await db.runTransaction(async (tx) => {
      const evSnap = await tx.get(eventRef)
      const rSnap = await tx.get(resRef)
      const cur = rSnap.exists ? rSnap.data() || {} : null
      const had = cur && !startsOverFor(cur) ? addonsOf(cur.addons) : []
      const delta = stockDelta(had, addons)
      const moved = takeStock(shopOf(evSnap.data()?.shop), delta)
      if (moved.short) return { short: moved.short }
      if (moved.changed) tx.set(eventRef, { shop: moved.shop }, { merge: true })
      return { delta: moved.changed ? delta : null }
    })
    if (took.short) return { status: 409, json: { ok: false, error: 'addon_sold_out', seatsLeft: null } }
    stockTaken = took.delta
  }

  const seated = await reserveSeats(db, { eventId, resRef, capacity, base, headcount, payloadFor })
  if (seated.error) {
    if (stockTaken) await moveStock(db, eventRef, negate(stockTaken))
    return { status: 409, json: { ok: false, error: seated.error, seatsLeft: seated.seatsLeft ?? null } }
  }
  const previousHeadcount =
    seated.existing && seated.existing.status === 'reserved'
      ? normalizeCount(seated.existing.headcount, { min: 1, max: 20, fallback: 1 })
      : 0
  // 목록 화면이 보는 합계를 맞춥니다. 옛 예매의 매수를 고쳤으면 칸 밖의 자리도 줄입니다
  await syncSeatCount(db, eventId, { baseDelta: -seated.legacyFreed })
  const nowReserved = base - seated.legacyFreed + (await shardSum(db, eventId))
  const outcome = {
    reservation: seated.payload,
    seatsLeft: capacity > 0 ? Math.max(0, capacity - nowReserved) : null,
    updated: previousHeadcount > 0,
    startsOver: startsOverFor(seated.existing),
    price: eventData.price,
  }

  /**
   * 예매 접수 문자 — **새 예매일 때만.**
   *
   * 처음 예매했거나 취소한 뒤 다시 예매한 경우입니다. 매수만 고친 것에는
   * 보내지 않습니다. 고칠 때마다 문자가 가면 단추 하나로 남의 폰을 계속
   * 울릴 수 있습니다.
   *
   * 응답 전에 기다립니다. Vercel 함수는 응답을 보낸 뒤에는 일을 이어 가지
   * 못합니다. 문자가 안 나가도 예매는 된 것이라 결과는 보지 않습니다.
   */
  if (outcome.startsOver && !outcome.updated) {
    await notifyReceipt(db, req, { reservation: outcome.reservation, price: outcome.price })
    await pushNewBooking(db, outcome.reservation)
  }

  /**
   * 입금 자동 확인 — 이 예매의 이름과 금액으로 들어올 돈을 기다리게 해 둡니다
   * (autoDeposit.js). 매수를 고쳤으면 금액도 고칩니다. 설정이 없으면 아무
   * 일도 하지 않고, 실패해도 예매는 된 것입니다.
   */
  const auto = await openInvoice(db, resRef)

  return {
    status: 200,
    json: {
      ok: true,
      reservation: serializeReservation(
        resRef.id,
        // 자동 확인을 기다리는 중인지는 예매 화면이 알아야 합니다 — 「이 이름
        // 그대로 보내 주세요」 를 그때만 보여 줍니다
        { ...outcome.reservation, ...(auto.state ? { autoPayState: auto.state } : {}) },
        { includePhone: true },
      ),
      seatsLeft: outcome.seatsLeft,
      updated: outcome.updated,
    },
  }
}

const addonSum = (list) => list.reduce((sum, a) => sum + a.price * a.qty, 0)

/** `a` 에서 `b` 를 뺀 것 — 품목별 개수 차이. 0개가 된 품목은 빠집니다 */
function addonsLess(a, b) {
  return a
    .map((x) => ({ ...x, qty: x.qty - (b.find((y) => y.id === x.id)?.qty || 0) }))
    .filter((x) => x.qty > 0)
}

/**
 * 예매한 뒤에 굿즈 · 음료만 더 담습니다 (`add-goods`).
 *
 * 입금이 확인된 예매는 금액이 바뀌는 재예매를 받지 않습니다(reserve 의
 * `paid_locked`). 그래서 무료 공연을 예매해 바로 확정된 사람은 굿즈를 살 길이
 * 없었습니다.
 *
 * 티켓의 입금 상태는 건드리지 않습니다. 확인된 예매에 더 담은 것은
 * `dueAddons` 에 적고, 그 값만 따로 받습니다(운영진의 「추가 입금 확인」).
 * 아직 입금 전인 예매면 보낼 금액이 늘 뿐입니다.
 *
 * `addons` 는 **담고 싶은 전체 목록**입니다. 이미 값을 낸 것은 줄일 수 없고,
 * 아직 안 낸 것은 줄이거나 뺄 수 있습니다. 이미 담은 품목은 그때의 값 그대로입니다.
 */
async function handleAddGoods(db, body, req) {
  const eventId = normalizeText(body.eventId, 120)
  const phone = normalizePhone(body.phone)
  const bookerId = verifySessionToken(getBearerToken(req)) || ''
  if (!bookerId) return { status: 401, json: { ok: false, error: 'login_required' } }
  if (!eventId || phone.length < 9) return { status: 400, json: { ok: false, error: 'invalid_payload' } }
  const account = await db.collection(USERS_COLLECTION).doc(bookerId).get()
  const name = normalizeName(account.exists ? account.data()?.realName : '')

  try {
    const limit = await checkRateLimit(RESERVE_SCOPE, `user:${bookerId}`, { maxFailures: 20, windowMs: 10 * 60 * 1000 })
    if (!limit.allowed) return { status: 429, json: { ok: false, error: 'rate_limited' } }
    await recordRateLimitFailure(RESERVE_SCOPE, `user:${bookerId}`, { windowMs: 10 * 60 * 1000 })
  } catch (error) {
    console.warn('[add-goods] 횟수를 못 셌습니다', error?.code || error?.message || error)
  }

  const wanted = Array.isArray(body.addons) ? body.addons.slice(0, 60) : []
  const wantQty = (id) =>
    normalizeCount(wanted.find((w) => String(w?.id ?? '') === id)?.qty, { min: 0, max: 10, fallback: 0 })
  const eventRef = db.collection(CLUB_EVENTS_COLLECTION).doc(eventId)
  const resRef = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(reservationId(eventId, phone))
  const fail = (status, error) => ({ fail: { status, json: { ok: false, error } } })

  const out = await db.runTransaction(async (tx) => {
    const evSnap = await tx.get(eventRef)
    const rSnap = await tx.get(resRef)
    if (!evSnap.exists) return fail(404, 'event_not_found')
    const cur = rSnap.exists ? rSnap.data() || {} : null
    // 이름까지 맞아야 합니다 — 남의 번호로 남의 예매에 굿즈를 얹게 두지 않습니다
    if (!cur || !name || normalizeName(cur.name) !== name) return fail(404, 'reservation_not_found')
    const state = normalizePayState(cur.payState, cur.status)
    if (state === 'cancelled' || state === 'refunded') return fail(409, 'already_' + state)
    const ev = evSnap.data() || {}
    if (ev.status === 'closed') return fail(409, 'event_closed')
    const stage = normalizeStage(ev.stage)
    if (stage !== 'selling') return fail(409, `not_selling_${stage}`)

    const shop = shopOf(ev.shop)
    const had = addonsOf(cur.addons)
    // 입금 전(waiting)이면 낸 것이 없습니다. 그 밖에는 추가분을 뺀 것이 낸 것입니다
    const settled = state !== 'waiting'
    const paid = settled ? addonsLess(had, addonsOf(cur.dueAddons)) : []

    const want = []
    for (const id of new Set([...had.map((a) => a.id), ...shop.map((s) => s.id)])) {
      const old = had.find((a) => a.id === id)
      const item = shop.find((s) => s.id === id)
      let qty = wantQty(id)
      // 판매 목록에서 빠진 품목은 더 담을 수 없습니다. 값을 낸 것은 줄일 수 없습니다
      if (!item) qty = Math.min(qty, old?.qty || 0)
      qty = Math.max(qty, paid.find((a) => a.id === id)?.qty || 0)
      if (qty > 0) want.push({ id, name: old?.name ?? item.name, price: old?.price ?? item.price, qty })
    }

    const moved = takeStock(shop, stockDelta(had, want))
    if (moved.short) return fail(409, 'addon_sold_out')
    const due = settled ? addonsLess(want, paid) : []
    if (moved.changed) tx.set(eventRef, { shop: moved.shop }, { merge: true })
    tx.set(resRef, { addons: want, addonTotal: addonSum(want), dueAddons: due, updatedAt: new Date() }, { merge: true })
    return { cur, settled, added: addonSum(due) - addonDueOf(cur) }
  })
  if (out.fail) return out.fail

  // 입금 전이면 기다리는 금액이 바뀌었습니다 — 자동 확인 주문도 맞춥니다
  if (!out.settled) await openInvoice(db, resRef)

  // 받을 돈이 늘었을 때만 운영진 폰으로 알립니다 — 추가분에는 「입금했습니다」 버튼이 따로 없습니다
  if (out.added > 0 && out.cur.clubId) {
    try {
      const members = await db.collection(CLUB_MEMBERS_COLLECTION).where('clubId', '==', out.cur.clubId).get()
      const managers = members.docs.map((d) => d.data()).filter((m) => m.role === 'manager').map((m) => m.userId)
      await pushToUsers(db, managers, {
        title: `${out.cur.eventTitle || '공연'} 굿즈 추가 구매`,
        body: `${out.cur.name}님이 굿즈 · 음료를 추가로 구매했습니다. 통장을 확인한 뒤 추가 입금 확인을 눌러 주세요.`,
        link: '/ui/deposits',
        tag: `deposit:${eventId}`,
      })
    } catch (error) {
      console.warn('[push] 추가 구매 알림을 못 보냈습니다', error?.message || error)
    }
  }

  const saved = await resRef.get()
  return {
    status: 200,
    json: { ok: true, reservation: serializeReservation(saved.id, saved.data(), { includePhone: true }) },
  }
}

/**
 * 예약 문서는 생성 시점의 행사 제목·일시를 복사해 둡니다.
 * 행사가 나중에 수정되면 어긋나므로, 조회할 때 현재 행사 정보로 덮어씁니다.
 */
async function withCurrentEventInfo(db, reservations) {
  const eventIds = Array.from(new Set(reservations.map((r) => r.eventId).filter(Boolean)))
  if (eventIds.length === 0) return reservations

  const docs = await db.getAll(
    ...eventIds.map((id) => db.collection(CLUB_EVENTS_COLLECTION).doc(id))
  )
  const byId = new Map(docs.filter((d) => d.exists).map((d) => [d.id, d.data() || {}]))

  return reservations.map((reservation) => {
    const event = byId.get(reservation.eventId)
    if (!event) return reservation
    return {
      ...reservation,
      eventTitle: event.title || reservation.eventTitle,
      startsAt: toMillis(event.startsAt) ?? reservation.startsAt,
    }
  })
}

async function handleMyReservations(db, body, req) {
  const name = normalizeName(body.name)
  const phone = normalizePhone(body.phone)
  if (!name || phone.length < 9) {
    return { status: 400, json: { ok: false, error: 'invalid_identity' } }
  }

  const clientIp = getClientIp(req)
  const limit = await checkRateLimit(LOOKUP_SCOPE, clientIp, {
    maxFailures: 60,
    windowMs: 10 * 60 * 1000,
  })
  if (!limit.allowed) {
    return { status: 429, json: { ok: false, error: 'rate_limited' } }
  }
  await recordRateLimitFailure(LOOKUP_SCOPE, clientIp, { windowMs: 10 * 60 * 1000 })

  const snap = await db
    .collection(EVENT_RESERVATIONS_COLLECTION)
    .where('phone', '==', phone)
    .get()

  // 이름까지 맞는 것만 — 남의 예매에 코드를 채울 까닭이 없습니다
  const mineDocs = snap.docs.filter((d) => normalizeName(d.data()?.name) === name)
  const coded = await withEntryCodes(db, mineDocs)
  const reservations = await withCurrentEventInfo(
    db,
    coded.map((d) => serializeReservation(d.id, d.data, { includePhone: true }))
  )
  reservations.sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0))

  return { status: 200, json: { ok: true, reservations } }
}

/** 재고를 움직이기만 합니다 — 돌려놓을 때(자리를 못 잡음) 씁니다. 모자라도 0 아래로 내리지 않습니다 */
async function moveStock(db, eventRef, delta) {
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(eventRef)
      const moved = takeStock(shopOf(snap.data()?.shop), delta)
      if (moved.changed) tx.set(eventRef, { shop: moved.shop }, { merge: true })
    })
  } catch (error) {
    console.warn('[reserve] 재고를 되돌리지 못했습니다', error?.code || error?.message || error)
  }
}

async function handleCancel(db, body, req) {
  const eventId = normalizeText(body.eventId, 120)
  const name = normalizeName(body.name)
  const phone = normalizePhone(body.phone)
  if (!eventId || !name || phone.length < 9) {
    return { status: 400, json: { ok: false, error: 'invalid_payload' } }
  }

  /*
    환불받을 계좌. 돈은 동아리 계좌로 들어갔고 환불도 운영진이 직접 이체합니다 —
    그런데 운영진이 아는 것은 이름과 연락처뿐이라, 환불하려면 따로 연락해 계좌를
    물어야 했습니다. 취소하는 자리에서 받아 그 공연 운영진에게만 보여 줍니다.
    적었는데 틀린 값이면 취소하기 전에 돌려보냅니다 — 취소된 뒤에는 고칠 자리가 없습니다.
  */
  const refundAccount = body.refundAccount ? normalizeBank(body.refundAccount) : null
  if (body.refundAccount && !refundAccount) {
    return { status: 400, json: { ok: false, error: 'invalid_refund_account' } }
  }

  const resRef = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(reservationId(eventId, phone))

  const outcome = await db.runTransaction(async (tx) => {
    const resSnap = await tx.get(resRef)
    if (!resSnap.exists) return { error: 'reservation_not_found' }

    const data = resSnap.data() || {}
    if (normalizeName(data.name) !== name) return { error: 'reservation_not_found' }
    if (data.status === 'cancelled') return { alreadyCancelled: true }
    // 돈을 냈거나 냈다고 알린 예매에만 계좌를 남깁니다. 입금 전 취소에는 돌려줄 돈이 없습니다
    const was = normalizePayState(data.payState, data.status)
    const owesRefund = Boolean(data.paidAt) || was === 'reported' || was === 'confirmed'

    // 앉았던 칸에서 자리를 뺍니다. 옛 예매면 공연 문서의 수에서 뺍니다 (seats.js)
    const release = await readRelease(tx, db, eventId, data)
    // 담았던 굿즈 · 음료는 재고로 돌려놓습니다 — 읽기는 쓰기보다 먼저 합니다
    const had = addonsOf(data.addons)
    const eventRef = db.collection(CLUB_EVENTS_COLLECTION).doc(eventId)
    const restock = had.length
      ? takeStock(shopOf((await tx.get(eventRef)).data()?.shop), negate(stockDelta([], had)))
      : null
    applyRelease(tx, release)
    if (restock?.changed) tx.set(eventRef, { shop: restock.shop }, { merge: true })
    // 값을 안 낸 추가분은 예매에서 뺍니다 — 남겨 두면 환불할 금액에 섞입니다
    const paidOnly = addonsLess(had, addonsOf(data.dueAddons))

    // 두 칸을 같이 적습니다. 한쪽만 적으면 목록에는 취소인데 티켓
    // 화면에는 「입금 확인됨」 이 떠 있습니다.
    tx.set(
      resRef,
      {
        status: 'cancelled',
        payState: 'cancelled',
        cancelledAt: new Date(),
        updatedAt: new Date(),
        // 돌려준 칸은 비웁니다 — 두 번 돌려주지 않게
        seatShards: [],
        refundAccount: owesRefund ? refundAccount : null,
        ...(paidOnly.length !== had.length || addonDueOf(data) > 0
          ? { addons: paidOnly, addonTotal: addonSum(paidOnly), dueAddons: [] }
          : {}),
      },
      { merge: true }
    )
    return { cancelled: true, reservation: data }
  })

  if (outcome.error) return { status: 404, json: { ok: false, error: outcome.error } }

  // 방금 취소된 것에만 보냅니다. 이미 취소된 예매를 또 눌렀을 때는 안 갑니다.
  if (outcome.cancelled) {
    // 목록 화면이 보는 합계도 바로 맞춥니다
    await syncSeatCount(db, eventId, { force: true })
    await notifyCancelled(req, { reservation: outcome.reservation })
    // 기다리던 입금 주문도 닫습니다. 안 닫으면 같은 이름 · 같은 금액으로
    // 뒤에 들어온 남의 돈이 취소된 예매에 맞습니다
    await closeInvoice(resRef, outcome.reservation, 'cancelled')
  }
  return { status: 200, json: { ok: true, cancelled: true } }
}

/**
 * 이 동아리 일을 해도 되는 사람인가.
 *
 * 길이 둘입니다.
 *
 *   운영진 코드   옛 현장 앱이 쓰던 길. 코드를 아는 사람이 곧 운영진입니다
 *   세션 토큰     지금 앱이 쓰는 길. 로그인한 사람이 clubMembers 에서
 *                 운영진인지 봅니다
 *
 * 코드만 보고 있었습니다. 그런데 지금 앱에서 등록한 동아리에는 코드가
 * 아예 없습니다 (`handleClaim` 이 안 만듭니다). 그래서 운영진이 자기
 * 공연을 올리려 하면 받은 적도 없는 코드가 틀렸다는 말이 떴습니다.
 */
async function requireClubAccess(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { error: { status: 400, json: { ok: false, error: 'invalid_club_id' } } }

  // 플랫폼 관리자 토큰은 모든 동아리에 대한 우회 경로로 둡니다.
  if (body.__adminOverride === true) return { clubId }

  const snap = await db.collection(CLUBS_COLLECTION).doc(clubId).get()
  if (!snap.exists) return { error: { status: 404, json: { ok: false, error: 'club_not_found' } } }

  if (uid) {
    const member = await db
      .collection(CLUB_MEMBERS_COLLECTION)
      .doc(memberDocId(clubId, uid))
      .get()
    // 부원이 아니라 운영진이어야 합니다. 부원이 공연을 올리고 지우면
    // 승인이라는 게 아무 뜻도 없어집니다.
    if (member.exists && member.data()?.role === 'manager') return { clubId, uid, club: snap.data() }
  }

  const code = normalizeText(body.manageCode, 32)
  if (await manageCodeOk(clubId, code, snap.data()?.manageCodeHash)) {
    return { clubId, club: snap.data() }
  }
  return { error: { status: 403, json: { ok: false, error: 'not_a_manager' } } }
}

/**
 * 예매 이름이 「밴디 사용자」 인 줄 — 그 사람의 실명으로 바꿔 보여 줍니다.
 *
 * 카카오 기본 닉네임이 예매 칸에 채워지던 때 들어온 예매입니다(지금은 막혀
 * 있습니다). 예매 문서는 고치지 않고 운영진이 보는 명단에서만 바꿉니다.
 * 로그인하고 예매한 줄이면 계정의 실명을, 없으면 「이름 미입력」 을 적습니다.
 */
/*
  실명이 아닌 이름으로 들어온 예매(「밴디 사용자」 「이름 없음」 「y」 …)는
  운영진 명단에서 그 사람 계정의 실명으로 바꿔 보여 줍니다. 계정에도 쓸 만한
  이름이 없으면 「이름 미입력」 — 연락처로 찾으면 됩니다. 저장된 예매는 고치지
  않습니다. 이름 규칙은 looksLikeRealName (예매할 때 막는 것과 같습니다).
*/
const unclearName = (name) => isDefaultName(name) || !looksLikeRealName(name)

async function withRealNames(db, rows, docs) {
  const userOf = new Map(docs.map((d) => [d.id, d.data?.userId || '']))
  const need = rows.filter((r) => unclearName(r.name))
  if (need.length === 0) return rows
  const ids = [...new Set(need.map((r) => userOf.get(r.id)).filter(Boolean))]
  const people = new Map()
  await Promise.all(
    ids.map(async (id) => {
      const snap = await db.collection(USERS_COLLECTION).doc(id).get()
      if (snap.exists) people.set(id, snap.data() || {})
    })
  )
  return rows.map((r) => {
    if (!unclearName(r.name)) return r
    const who = people.get(userOf.get(r.id)) || {}
    const shown = [who.realName, who.nickname].map((v) => String(v || '').trim()).find((v) => !unclearName(v))
    return { ...r, name: shown || '이름 미입력' }
  })
}

async function handleClubReservations(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const snap = await db
    .collection(EVENT_RESERVATIONS_COLLECTION)
    .where('clubId', '==', access.clubId)
    .get()

  const coded = await withEntryCodes(db, snap.docs)
  const reservations = await withRealNames(
    db,
    await withCurrentEventInfo(
      db,
      coded.map((d) => serializeReservation(d.id, d.data, { includePhone: true, includeRefund: true }))
    ),
    coded,
  )
  reservations.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))

  /**
   * 어느 동아리에서 온 관객인지 — 이름을 붙여 줍니다.
   *
   * 예매할 때 그 사람이 든 동아리(`sourceClubId`)는 처음부터 적고 있었는데
   * 어느 화면에도 안 나왔습니다. 운영진이 「우리 공연에 어느 동아리가
   * 왔나」 를 볼 길이 없었습니다. 우리 동아리 부원은 「온 동아리」 가
   * 아니니 이름을 붙이지 않습니다.
   */
  const fromIds = Array.from(
    new Set(reservations.map((r) => r.sourceClubId).filter((id) => id && id !== access.clubId))
  ).slice(0, 60)
  const fromNames = new Map()
  if (fromIds.length > 0) {
    const docs = await db.getAll(...fromIds.map((id) => db.collection(CLUBS_COLLECTION).doc(id)))
    for (const doc of docs) if (doc.exists) fromNames.set(doc.id, doc.data()?.name || '')
  }
  for (const r of reservations) r.sourceClubName = fromNames.get(r.sourceClubId) || ''

  const active = reservations.filter((r) => r.status !== 'cancelled')
  const summary = {
    total: active.length,
    headcount: active.reduce((sum, r) => sum + r.headcount, 0),
    viaConnection: active.filter((r) => r.viaConnection).length,
    attended: reservations.filter((r) => r.status === 'attended').length,
    cancelled: reservations.filter((r) => r.status === 'cancelled').length,
  }
  summary.attendanceRate = active.length > 0 ? Math.round((summary.attended / active.length) * 100) : 0
  summary.viaConnectionRate =
    active.length > 0 ? Math.round((summary.viaConnection / active.length) * 100) : 0

  return { status: 200, json: { ok: true, reservations, summary } }
}

/**
 * 방금 처리한 입장을 동아리 문서에 적어 둡니다 — 입구 기기에서 찍으면
 * 운영진의 다른 기기가 몇 초 안에 받아 봅니다 (`club-entry-feed`).
 *
 * 예매 명단을 몇 초마다 통째로 다시 읽으면 읽기 한도가 공연 중에 바닥납니다.
 * 동아리 문서는 권한을 볼 때 어차피 읽으니, 여기에 두면 더 읽는 것이 없습니다.
 * 이름 · 연락처는 적지 않습니다. 뜻 없는 입장 코드와 산 물건만 적습니다.
 * 못 적어도 입장은 이미 끝났습니다 — 입장을 실패로 만들지 않습니다.
 */
const ENTRY_FEED_MAX = 12
async function noteEntry(db, clubId, reservation, attended) {
  if (!reservation.entryCode) return
  const entry = {
    code: reservation.entryCode,
    attended,
    at: Date.now(),
    goods: reservation.addons.map((a) => `${a.name} ${a.qty}개`).join(', '),
    due: reservation.addonDue,
  }
  const ref = db.collection(CLUBS_COLLECTION).doc(clubId)
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      const feed = Array.isArray(snap.data()?.entryFeed) ? snap.data().entryFeed : []
      tx.set(ref, { entryFeed: [...feed, entry].slice(-ENTRY_FEED_MAX) }, { merge: true })
    })
  } catch (error) {
    console.warn('[mark-attended] 최근 입장을 못 적었습니다', error?.code || error?.message || error)
  }
}

/** 최근 입장 — 입장 관리 화면이 몇 초마다 읽습니다. 권한을 볼 때 읽은 동아리 문서에서 꺼냅니다 */
async function handleClubEntryFeed(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error
  const feed = access.club?.entryFeed
  return { status: 200, json: { ok: true, feed: Array.isArray(feed) ? feed : [] } }
}

async function handleMarkAttended(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  /*
    입구에서는 둘 중 하나로 찾습니다.

    - `entryCode` — QR 을 읽었을 때. 코드만으로 찾습니다
    - `reservationId` — 이름으로 찾아 손으로 누를 때 (목록에서 바로 옵니다)

    문서 이름에는 연락처가 들어 있어서 QR 에 넣을 수 없습니다. 찍으면
    누구든 읽습니다. 그래서 뜻 없는 코드를 따로 내고 그걸 QR 에 넣습니다.

    코드로 들어온 것도 **그 동아리 공연의 예매인지** 아래에서 다시 봅니다.
    남의 공연 코드를 들고 와도 거기서 걸립니다.
  */
  const code = normalizeText(body.entryCode, 40).toUpperCase()
  let id = normalizeText(body.reservationId, 200)
  if (!id && code) {
    const found = await db
      .collection(EVENT_RESERVATIONS_COLLECTION)
      .where('entryCode', '==', code)
      .limit(1)
      .get()
    if (found.empty) return { status: 404, json: { ok: false, error: 'reservation_not_found' } }
    id = found.docs[0].id
  }
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_reservation_id' } }

  const ref = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'reservation_not_found' } }
  if (snap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  const attended = body.attended !== false
  const now = normalizePayState(snap.data()?.payState, snap.data()?.status)

  /**
   * 돈이 확인된 뒤에만 들여보냅니다.
   *
   * 「입금했어요」 와 「확인했다」 를 같은 것으로 치면, 안 들어온 돈을
   * 확정으로 세어 놓고 공연 날 입구에서 싸웁니다.
   */
  if (attended && now !== 'confirmed' && now !== 'entered') {
    return { status: 409, json: { ok: false, error: `not_confirmed_${now}` } }
  }

  // 되돌리면 확인된 자리로 돌아갑니다. 입장을 물렸다고 돈까지 안 낸
  // 것이 되면, 다시 입장시키려고 입금을 또 확인해야 합니다.
  const payState = attended ? 'entered' : 'confirmed'
  await ref.set(
    {
      payState,
      status: statusForPayState(payState),
      attendedAt: attended ? new Date() : null,
      updatedAt: new Date(),
    },
    { merge: true }
  )

  const updated = await ref.get()
  const reservation = serializeReservation(updated.id, updated.data(), { includePhone: true })
  await noteEntry(db, access.clubId, reservation, attended)
  return { status: 200, json: { ok: true, reservation } }
}

/**
 * 밴디 밖에서 받은 예매자를 운영진이 명단에 넣습니다 (구글 폼 등).
 *
 * 밴디를 쓰기 전에 폼으로 예매를 받은 공연은 명단이 둘이었습니다. 입구에서
 * 밴디 명단과 폼 시트를 번갈아 봐야 했습니다. 이름 · 매수 · 연락처 뒷자리만
 * 받아 「입금 확인됨」 으로 넣습니다 — 돈은 운영진이 폼에서 이미 확인한
 * 사람들입니다. 전화번호가 없어 문자는 가지 않고, 입구에서는 이름으로 찾습니다.
 *
 * 문서 이름이 `공연 + 이름 + 뒷자리` 라서 같은 명단을 두 번 붙여도 늘지 않습니다.
 */
const EXTERNAL_MAX = 100

function externalId(eventId, name, tail) {
  return `${eventId}__ext_${createHash('sha256').update(`${name}|${tail}`).digest('hex').slice(0, 16)}`
}

const gone = (data) => ['cancelled', 'refunded'].includes(normalizePayState(data?.payState, data?.status))

async function handleClubAddGuests(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const eventId = normalizeText(body.eventId, 120)
  if (!eventId) return { status: 400, json: { ok: false, error: 'invalid_payload' } }
  const eventSnap = await db.collection(CLUB_EVENTS_COLLECTION).doc(eventId).get()
  if (!eventSnap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }
  const eventData = eventSnap.data() || {}
  if (eventData.clubId !== access.clubId) return { status: 403, json: { ok: false, error: 'forbidden' } }

  // 같은 사람이 폼을 두 번 냈으면 한 줄로 합칩니다
  const guests = new Map()
  for (const g of Array.isArray(body.guests) ? body.guests.slice(0, EXTERNAL_MAX) : []) {
    const name = normalizeName(g?.name)
    if (!name) continue
    const tail = String(g?.phoneTail ?? '').replace(/\D/g, '').slice(-4)
    const headcount = normalizeCount(g?.headcount, { min: 1, max: 20, fallback: 1 })
    const id = externalId(eventId, name, tail)
    const had = guests.get(id)
    guests.set(id, { name, tail, headcount: Math.min(20, (had?.headcount || 0) + headcount) })
  }
  if (guests.size === 0) return { status: 400, json: { ok: false, error: 'invalid_payload' } }

  const capacity = normalizeCount(eventData.capacity, { fallback: 0 })
  const base = seatBaseOf(eventData)
  let added = 0
  let already = 0
  let full = 0
  const list = [...guests.entries()]
  // 한꺼번에 다 적으면 자리 칸 여덟 개에 쓰기가 몰립니다 — 여덟 명씩 적습니다
  for (let i = 0; i < list.length; i += 8) {
    await Promise.all(
      list.slice(i, i + 8).map(async ([id, g]) => {
        const resRef = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(id)
        const before = await resRef.get()
        // 이미 넣은 사람은 건드리지 않습니다 — 입장 처리한 줄이 되돌아가면 안 됩니다
        if (before.exists && !gone(before.data())) {
          already += 1
          return
        }
        const seated = await reserveSeats(db, {
          eventId,
          resRef,
          capacity,
          base,
          headcount: g.headcount,
          payloadFor: (existing, seatShards) => ({
            eventId,
            eventTitle: eventData.title || '',
            clubId: eventData.clubId || '',
            clubName: eventData.clubName || '',
            name: g.name,
            phone: '',
            phoneTail: g.tail,
            external: true,
            headcount: g.headcount,
            addons: [],
            addonTotal: 0,
            dueAddons: [],
            seatShards,
            viaConnection: false,
            sourceClubId: '',
            status: 'reserved',
            payState: 'confirmed',
            paidAt: new Date(),
            paidBy: 'external',
            refundedAt: null,
            attendedAt: null,
            cancelledAt: null,
            startsAt: eventData.startsAt || null,
            createdAt: new Date(),
            updatedAt: new Date(),
            entryCode: existing?.entryCode || makeEntryCode(),
          }),
        })
        if (seated.error) full += 1
        else added += 1
      })
    )
  }
  if (added > 0) await syncSeatCount(db, eventId, { force: true })
  return { status: 200, json: { ok: true, added, already, full } }
}

/**
 * 운영진이 넣은 예매자를 명단에서 지웁니다 — 잘못 붙여 넣었을 때.
 *
 * 관객이 밴디에서 직접 한 예매는 여기서 지우지 못합니다. 돈이 오간 예매라
 * 취소 · 환불의 길로 가야 합니다.
 */
async function handleClubRemoveGuest(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.reservationId, 200)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_reservation_id' } }

  const resRef = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(id)
  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(resRef)
    if (!snap.exists) return { status: 404, error: 'reservation_not_found' }
    const data = snap.data() || {}
    if (data.clubId !== access.clubId) return { status: 403, error: 'forbidden' }
    if (data.external !== true) return { status: 409, error: 'not_external' }
    // 앉았던 칸에서 자리를 뺍니다 — 읽기는 쓰기보다 먼저 합니다 (seats.js)
    const release = gone(data) ? null : await readRelease(tx, db, data.eventId, data)
    if (release) applyRelease(tx, release)
    tx.delete(resRef)
    return { eventId: data.eventId }
  })
  if (outcome.error) return { status: outcome.status, json: { ok: false, error: outcome.error } }

  await syncSeatCount(db, outcome.eventId, { force: true })
  return { status: 200, json: { ok: true, removed: true } }
}

/**
 * 포스터 주소.
 *
 * `normalizeText(body.poster, 8)` 이었습니다. 여덟 글자. 이모지 한 자를
 * 두려던 자리인 것 같은데, 주소를 넣으면 `https://` 만 남고 잘렸습니다.
 * 저장한 쪽은 올렸다고 알고, 보는 쪽에는 아무것도 안 떴습니다.
 *
 * 우리 저장소 주소만 받습니다. 아무 주소나 받아 두면 남의 서버 그림이
 * 관객 화면에서 열리고, 그 서버는 누가 언제 봤는지 다 알게 됩니다.
 *
 * 거기에 우리 동아리 칸 안의 파일만 받습니다. 호스트만 보면 남의 동아리
 * 포스터 주소를 자기 공연에 적어 두고 그 공연을 지울 수 있었습니다.
 * 공연을 지우면 포스터도 지우니, 남의 포스터가 같이 날아갔습니다.
 */
function posterUrl(value, clubId) {
  const raw = typeof value === 'string' ? value.trim().slice(0, 500) : ''
  if (!raw) return ''
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:') return ''

    /*
      유튜브 썸네일도 받습니다.

      동아리 대부분은 포스터 파일을 안 들고 있지만 공연 영상은 유튜브에
      쌓여 있습니다. 그 공연 자기 영상의 썸네일이면 포스터로 충분합니다.

      주소 모양이 정해져 있어서(/vi/<열한 자>/<파일>.jpg) 남의 것을
      끼워 넣을 자리가 없습니다. 우리가 지우지도 않으므로, 아래 통째
      확인이 막던 「남의 포스터를 같이 지우는」 일도 생기지 않습니다.
    */
    if (u.hostname === 'i.ytimg.com') {
      return /^\/vi\/[A-Za-z0-9_-]{11}\/[a-z0-9]+\.jpg$/.test(u.pathname) ? raw : ''
    }

    /*
      나머지는 우리 저장소 주소만. 판단은 posterUpload 에 맡깁니다.

      전에는 같은 확인을 여기서 한 번 더 적어 뒀습니다. 저장소를
      파이어베이스에서 슈퍼베이스로 옮길 때 이 자리가 옛 주소를 보는 채로
      남아서, 새로 올린 포스터가 전부 버려질 뻔했습니다. 한 군데서만
      정하면 다음에 또 옮겨도 여기는 안 고쳐도 됩니다.
    */
    if (!clubId) return ''
    return storageUrlFor(raw, clubId)
  } catch {
    return ''
  }
}

function buildEventPayload(body, club) {
  const title = normalizeText(body.title, 80)
  if (!title) return { error: 'invalid_title' }

  const startsAtMs = toMillis(body.startsAt)
  if (!startsAtMs) return { error: 'invalid_starts_at' }

  return {
    payload: {
      clubId: normalizeText(body.clubId, 80),
      clubName: club?.name || normalizeText(body.clubName, 60),
      university: club?.university || normalizeText(body.university, 60),
      title,
      category: normalizeCategory(body.category || club?.category),
      description: normalizeText(body.description, 2000),
      /*
        셋리스트는 공연 소개와 따로 둡니다. 한 칸에 같이 적게 했더니 소개 글이
        「1번 곡」 으로 세어지고, 셋리스트를 적으면 공연 화면의 소개가
        곡 목록이 됐습니다.

        보냈을 때만 적습니다. 이 칸을 모르는 화면이 공연을 고칠 때마다
        셋리스트가 지워지면 안 됩니다.
      */
      ...(typeof body.setlist === 'string' ? { setlist: normalizeText(body.setlist, 3000) } : {}),
      startsAt: new Date(startsAtMs),
      doorsAt: normalizeText(body.doorsAt, 10),
      venueName: normalizeText(body.venueName, 80),
      venueAddress: normalizeText(body.venueAddress, 160),
      price: normalizeCount(body.price, { max: 1000000, fallback: 0 }),
      capacity: normalizeCount(body.capacity, { max: 100000, fallback: 0 }),
    poster: posterUrl(body.poster, normalizeText(body.clubId, 80)),
      accent: normalizeText(body.accent, 16) || club?.accent || '',
      tags: normalizeTags(body.tags),
      hubPath: normalizeText(body.hubPath, 120),
      status: body.status === 'closed' ? 'closed' : 'upcoming',
      updatedAt: new Date(),
    },
  }
}

/**
 * 공연장 좌표를 정합니다. 돌려주는 것은 공연 문서에 덮어 적을 칸입니다.
 *
 * - 좌표를 같이 보냈으면 그것을 씁니다 (운영진이 지도에서 찍은 자리)
 * - 주소가 비었으면 좌표도 비웁니다. 주소를 지웠는데 핀이 남으면 안 됩니다
 * - 주소가 그대로고 좌표가 이미 있으면 그대로 둡니다. 제목만 고칠 때마다
 *   다시 물어볼 까닭이 없습니다
 * - 주소가 새로 생겼거나 바뀌었으면 찾아보고, 못 찾으면 비웁니다.
 *   옛 주소의 핀이 새 주소에 남는 쪽이 더 나쁩니다
 * - 정확한 자리를 못 찾으면 대략 위치(`aroundLat` · `aroundLng`)를 따로 적습니다.
 *   지도 탭만 쓰는 값이고, 정확한 좌표가 생기면 지웁니다
 * - 이름과 주소가 함께 맞는 장소를 찾으면 그 장소 번호(`venuePlaceId`)도 적습니다.
 *   길찾기가 주소가 아니라 그 장소로 갑니다
 */
async function venueCoords(body, payload, before) {
  const none = { aroundLat: null, aroundLng: null }
  const noPlace = { venuePlaceId: null, venuePlaceName: null }
  const given = readCoords(body.venueLat, body.venueLng)
  if (given) return { venueLat: given.lat, venueLng: given.lng, ...noPlace, ...none }

  const address = payload.venueAddress
  if (!address) return { venueLat: null, venueLng: null, ...noPlace, ...none }

  const same = Boolean(before) && (before.venueAddress || '') === address
  const had = same ? readCoords(before.venueLat, before.venueLng) : null
  // 공연장 이름이 바뀌면 장소를 다시 맞춰 봅니다
  if (had && (before.venueName || '') === (payload.venueName || '')) return {}

  const found = await geocodeVenue(payload.venueName, address)
  if (found) return { venueLat: found.lat, venueLng: found.lng, venuePlaceId: found.placeId || null, venuePlaceName: found.placeName || null, ...none }
  // 이름만 바뀌었는데 못 찾았으면, 주소로 찾아 둔 자리는 그대로 둡니다
  if (had) return noPlace

  const near = (same && readCoords(before.aroundLat, before.aroundLng)) || (await geocodeRough(address))
  return { venueLat: null, venueLng: null, ...noPlace, aroundLat: near ? near.lat : null, aroundLng: near ? near.lng : null }
}

/** 함께 여는 동아리는 여덟 곳까지 — 화면 한 줄에 읽히는 만큼입니다 */
const CO_HOST_LIMIT = 8

/* ───────────────────────── 공연 소식을 폰 알림으로 ───────────────────────── */

const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토']

/** 한국 시간으로 `12.26 (토) 18:30` */
function whenText(ms) {
  if (!ms) return ''
  const d = new Date(ms + 9 * 60 * 60 * 1000)
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())} (${DAY_NAMES[d.getUTCDay()]}) ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}

/**
 * 이 공연의 소식을 받을 사람 — 여는 동아리의 부원과, 로그인한 채 예매한 사람.
 *
 * 로그인 없이 예매한 사람은 누구 기기인지 알 길이 없어 문자로만 갑니다
 * (`notifyChanged`). 바꾼 사람 자신에게는 보내지 않습니다.
 */
async function showAudience(db, { clubId, eventId, bookers, followers, except }) {
  const ids = new Set()
  if (clubId) {
    const members = await db.collection(CLUB_MEMBERS_COLLECTION).where('clubId', '==', clubId).get()
    for (const d of members.docs) if (d.data()?.userId) ids.add(d.data().userId)
  }
  // 그 동아리를 팔로우한 사람 — 새 공연 소식을 받으려고 누른 것입니다
  if (followers && clubId) {
    const fans = await db.collection(CLUB_FOLLOWS_COLLECTION).where('clubId', '==', clubId).get()
    for (const d of fans.docs) if (d.data()?.userId) ids.add(d.data().userId)
  }
  if (bookers && eventId) {
    const booked = await db.collection(EVENT_RESERVATIONS_COLLECTION).where('eventId', '==', eventId).get()
    for (const d of booked.docs) {
      const data = d.data() || {}
      const pay = normalizePayState(data.payState, data.status)
      if (data.userId && pay !== 'cancelled' && pay !== 'refunded') ids.add(data.userId)
    }
  }
  if (except) ids.delete(except)
  return [...ids]
}

/**
 * 일시나 공연장이 바뀌었으면 폰 알림으로 알립니다. 제목이나 소개만 고친 것은
 * 알리지 않습니다 — 고칠 때마다 울리면 알림을 끕니다. 초안과 지난 공연도
 * 알릴 것이 없습니다.
 */
async function pushShowChanged(db, { eventId, before, after, actor }) {
  try {
    const startsAt = toMillis(after?.startsAt)
    const was = toMillis(before?.startsAt)
    const timeMoved = Math.floor(was / 60000) !== Math.floor(startsAt / 60000)
    const venueMoved = (after?.venueName || '') !== (before?.venueName || '')
    if (!timeMoved && !venueMoved) return
    if (!startsAt || startsAt <= Date.now()) return
    if (normalizeStage(before?.stage) === 'draft') return

    const to = await showAudience(db, { clubId: after.clubId, eventId, bookers: true, except: actor })
    await pushToUsers(db, to, {
      title: `${after.title} 공연 정보가 바뀌었습니다`,
      body: [whenText(startsAt), after.venueName].filter(Boolean).join(' · '),
      link: `/ui/show/${encodeURIComponent(eventId)}`,
      tag: `show:${eventId}`,
    })
  } catch (error) {
    console.warn('[push] 공연 변경 알림을 못 보냈습니다', error?.message || error)
  }
}

/**
 * 예매가 열리면 그 동아리 부원과 팔로우한 사람에게 알립니다. 팔로우한 사람은
 * 어느 동아리 공연인지부터 알아야 해서 동아리 이름을 앞에 적습니다.
 */
async function pushShowOpened(db, { eventId, event, actor }) {
  try {
    const startsAt = toMillis(event?.startsAt)
    if (!startsAt || startsAt <= Date.now()) return
    const to = await showAudience(db, { clubId: event.clubId, eventId, bookers: false, followers: true, except: actor })
    await pushToUsers(db, to, {
      title: `${event.title} 예매가 열렸습니다`,
      body: [event.clubName, whenText(startsAt), event.venueName].filter(Boolean).join(' · '),
      link: `/ui/show/${encodeURIComponent(eventId)}`,
      tag: `show:${eventId}`,
    })
  } catch (error) {
    console.warn('[push] 예매 열림 알림을 못 보냈습니다', error?.message || error)
  }
}

/**
 * 함께 여는 동아리 (연합 공연).
 *
 * 등록된 동아리는 id 로 받아 **이름을 서버가 적습니다** — 보낸 이름을 믿으면
 * 남의 동아리 페이지로 가는 줄에 아무 이름이나 붙일 수 있습니다. 밴디에 없는
 * 동아리는 이름만 받습니다 (연합 공연의 상대가 다 가입해 있지는 않습니다).
 *
 * 이름을 올리는 것뿐입니다. 운영 권한 · 입금 계좌 · 동아리 페이지의 공연 목록은
 * 공연을 만든 동아리의 것 그대로입니다. 상대의 동의를 받는 길이 없는 동안에는
 * 남의 페이지에 공연을 세우지 않습니다.
 */
async function coHostsFrom(db, list, hostId, hostName) {
  const out = []
  const seen = new Set([String(hostName || '').replace(/\s+/g, '').toLowerCase()])
  for (const raw of list.slice(0, 30)) {
    if (out.length >= CO_HOST_LIMIT) break
    const id = normalizeText(typeof raw === 'string' ? raw : raw?.clubId, 80)
    let row = null
    if (id) {
      if (id === hostId) continue
      const snap = await db.collection(CLUBS_COLLECTION).doc(id).get()
      // 없는 동아리 id 는 버립니다 — 이름만 남겨 주지 않습니다
      if (snap.exists && snap.data()?.name) row = { clubId: id, clubName: normalizeText(snap.data().name, 60) }
    } else {
      const name = normalizeText(raw?.clubName ?? raw?.name, 40)
      if (name) row = { clubId: '', clubName: name }
    }
    if (!row) continue
    const key = row.clubName.replace(/\s+/g, '').toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(row)
  }
  return out
}

async function upsertEvent(db, body, actor = '') {
  const clubId = normalizeText(body.clubId, 80)
  const clubSnap = clubId ? await db.collection(CLUBS_COLLECTION).doc(clubId).get() : null
  const club = clubSnap?.exists ? clubSnap.data() : null

  const built = buildEventPayload(body, club)
  if (built.error) return { status: 400, json: { ok: false, error: built.error } }

  // 보냈을 때만 적습니다. 이 칸을 모르는 화면이 공연을 고쳐도 지워지지 않게
  if (Array.isArray(body.coHosts)) {
    built.payload.coHosts = await coHostsFrom(db, body.coHosts, clubId, built.payload.clubName)
  }
  // 굿즈 · 음료도 보냈을 때만. 「공연 만들기」 에서 같이 적을 수 있습니다
  if (Array.isArray(body.shop)) {
    built.payload.shop = cleanShop(body.shop, clubId)
  }

  // 제목만으로 id 를 지으면 같은 제목의 공연이 서로를 덮어씁니다.
  // 「정기 공연」 을 해마다 올리는 동아리에게는 그게 보통입니다.
  // 고치는 건 id 를 적어 보낼 때고, 새로 만들 때는 겹치지 않게 둡니다.
  const given = normalizeText(body.eventId || body.id, 120)
  const id = given || randomId(slugify(built.payload.title, 'event'))
  const ref = db.collection(CLUB_EVENTS_COLLECTION).doc(id)
  const existing = await ref.get()

  if (!existing.exists) {
    built.payload.reservedCount = 0
    built.payload.createdAt = new Date()
    // 만들자마자 파는 게 아닙니다. 갖춘 것도 없는 공연이 곧바로
    // 둘러보기에 서지 않게, 처음은 우리만 보는 초안입니다.
    built.payload.stage = normalizeStage(body.stage, 'draft')
  }
  // 고칠 때는 단계를 건드리지 않습니다 — 제목만 고쳤는데 마감이 풀리면
  // 안 됩니다. 단계는 club-set-stage 로만 옮깁니다.

  Object.assign(built.payload, await venueCoords(body, built.payload, existing.exists ? existing.data() : null))

  await ref.set(built.payload, { merge: true })

  // 굿즈 줄을 빼거나 사진을 바꿨으면 안 쓰는 그림은 저장소에서도 지웁니다
  if (existing.exists && Array.isArray(built.payload.shop)) {
    const kept = new Set(built.payload.shop.map((item) => item.image).filter(Boolean))
    await Promise.all(
      shopOf(existing.data()?.shop)
        .filter((item) => item.image && !kept.has(item.image))
        .map((item) => removePoster(item.image, clubId).catch(() => {})),
    )
  }

  // 이미 있던 공연의 날짜 · 시각 · 공연장이 바뀌었으면 예매자에게 알립니다.
  // 바뀐 것이 없거나 지난 공연이면 안에서 그냥 돌아옵니다.
  if (existing.exists) {
    await notifyChanged(db, { eventId: id, before: existing.data(), after: built.payload })
    await pushShowChanged(db, { eventId: id, before: existing.data(), after: built.payload, actor })
  }

  // 동아리 카드의 행사 수 갱신
  if (clubId) {
    const countSnap = await db
      .collection(CLUB_EVENTS_COLLECTION)
      .where('clubId', '==', clubId)
      .get()
    await db
      .collection(CLUBS_COLLECTION)
      .doc(clubId)
      .set({ eventCount: countSnap.size, updatedAt: new Date() }, { merge: true })
  }

  const saved = await ref.get()
  const event = serializeClubEvent(saved.id, saved.data())
  // 함께 여는 동아리를 적어 보냈으면, 상대 동아리 운영진에게 확인을 청합니다
  if (clubId && Array.isArray(body.coHosts)) {
    await askCoHosts(db, {
      fromClubId: clubId,
      fromClubName: event.clubName,
      coHosts: event.coHosts,
      title: event.title,
      startsAt: event.startsAt,
      actor,
    })
  }
  return { status: 200, json: { ok: true, event } }
}

async function handleClubUpsertEvent(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  /**
   * 우리 동아리 운영진이라는 것만 봤고, 고치려는 공연이 우리 것인지는
   * 안 봤습니다.
   *
   * 동아리 등록은 누구나, 그 자리에서 운영진입니다. 그러니 계정 하나로
   * 동아리를 하나 만들고, eventId 에 남의 공연 id 를 적으면 그 공연의
   * 제목·일시·공연장·포스터를 덮어쓸 수 있었습니다. 공연 id 는 공개
   * 목록에 그대로 나옵니다.
   *
   * 지우기와 입장 확인은 이미 보고 있었습니다. 고치기만 빠져 있었습니다.
   */
  const id = normalizeText(body.eventId || body.id, 120)
  if (id) {
    const snap = await db.collection(CLUB_EVENTS_COLLECTION).doc(id).get()
    if (snap.exists && snap.data()?.clubId !== access.clubId) {
      return { status: 403, json: { ok: false, error: 'forbidden' } }
    }
  }
  return upsertEvent(db, body, uid)
}

async function deleteEvent(db, body) {
  const id = normalizeText(body.eventId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const ref = db.collection(CLUB_EVENTS_COLLECTION).doc(id)
  const snap = await ref.get()
  const clubId = snap.exists ? snap.data()?.clubId : ''
  const poster = snap.exists ? snap.data()?.poster : ''

  await ref.delete()
  await removeSeatShards(db, id)

  // 공연을 지우면 포스터도 같이. 안 지우면 아무도 안 보는 그림이 요금만
  // 쓰면서 남고, 주소를 아는 사람에게는 계속 열립니다.
  await removePoster(poster, clubId)

  if (clubId) {
    const countSnap = await db.collection(CLUB_EVENTS_COLLECTION).where('clubId', '==', clubId).get()
    await db
      .collection(CLUBS_COLLECTION)
      .doc(clubId)
      .set({ eventCount: countSnap.size, updatedAt: new Date() }, { merge: true })
  }

  return { status: 200, json: { ok: true, deleted: true } }
}

/**
 * 공연 단계를 옮깁니다 — 운영진만.
 *
 * 폰 안에만 있었습니다. 그래서 운영진이 「예매 중」 으로 옮겨도 관객
 * 화면은 그대로였고, 반대로 마감해도 예매가 계속 들어왔습니다. 여는
 * 것과 닫는 것이 아무 뜻도 없었습니다.
 */
async function handleClubSetStage(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.eventId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const stage = normalizeText(body.stage, 20)
  if (!EVENT_STAGES.includes(stage)) {
    return { status: 400, json: { ok: false, error: 'invalid_stage' } }
  }

  const ref = db.collection(CLUB_EVENTS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }
  if (snap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  await ref.set({ stage, updatedAt: new Date() }, { merge: true })
  const saved = await ref.get()
  // 예매가 막 열렸을 때만 알립니다. 이미 열려 있던 것을 또 누른 것은 소식이 아닙니다
  if (stage === 'selling' && normalizeStage(snap.data()?.stage) !== 'selling') {
    await pushShowOpened(db, { eventId: id, event: saved.data(), actor: uid })
  }
  return { status: 200, json: { ok: true, event: serializeClubEvent(saved.id, saved.data()) } }
}

/**
 * 공연 당일 타임라인의 재료를 남깁니다 — 운영진만.
 *
 * 서는 팀과 계산 조건입니다. 공연을 고칠 때 쓰는 길(`club-upsert-event`)과
 * 따로 둡니다. 그 길은 보낸 칸을 통째로 덮어쓰는데, 타임라인은 공연 정보를
 * 고치는 화면이 모르는 값이라 같이 실려 다니지 않습니다.
 */
async function handleClubSetRunPlan(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.eventId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const plan = cleanRunPlan(body.plan)
  if (!plan) return { status: 400, json: { ok: false, error: 'invalid_run_plan' } }

  const ref = db.collection(CLUB_EVENTS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }
  if (snap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  await ref.set({ runPlan: plan, updatedAt: new Date() }, { merge: true })
  const saved = await ref.get()
  return { status: 200, json: { ok: true, event: serializeClubEvent(saved.id, saved.data()) } }
}

/* ───────────────────────── 굿즈 · 음료 · 앵콜 투표 ───────────────────────── */

/**
 * 굿즈 · 음료 목록과 앵콜 투표 설정을 고칩니다. 보낸 칸만 고칩니다.
 *
 * 공연 정보를 고치는 길(`club-upsert-event`)과 따로 둡니다. 거기는 제목과
 * 일시가 있어야 하고, 공연 중에 투표를 켜고 끄는 데 그것까지 보낼 까닭이
 * 없습니다.
 */
async function handleClubSetExtras(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.eventId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const ref = db.collection(CLUB_EVENTS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }
  if (snap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  const patch = {}
  if (Array.isArray(body.shop)) {
    patch.shop = cleanShop(body.shop, access.clubId)
    // 목록에서 빠진 그림은 저장소에서도 지웁니다. 못 지워도 저장은 합니다
    const kept = new Set(patch.shop.map((item) => item.image).filter(Boolean))
    await Promise.all(
      shopOf(snap.data()?.shop)
        .filter((item) => item.image && !kept.has(item.image))
        .map((item) => removePoster(item.image, access.clubId).catch(() => {}))
    )
  }
  if (body.encore && typeof body.encore === 'object') {
    const cleaned = cleanEncore(body.encore, snap.data()?.setlist, snap.data()?.encore)
    if (cleaned.error) return { status: 400, json: { ok: false, error: cleaned.error } }
    patch.encore = cleaned.encore
  }
  if (Object.keys(patch).length === 0) {
    return { status: 400, json: { ok: false, error: 'nothing_to_save' } }
  }

  await ref.set({ ...patch, updatedAt: new Date() }, { merge: true })
  const saved = await ref.get()
  return { status: 200, json: { ok: true, event: serializeClubEvent(saved.id, saved.data()) } }
}

/** 그 공연의 예매에 적힌 표와 입장한 예매 수를 한 번에 읽습니다 */
async function encoreCount(db, eventId, songs) {
  const snap = await db.collection(EVENT_RESERVATIONS_COLLECTION).where('eventId', '==', eventId).get()
  const rows = snap.docs.map((d) => d.data() || {})
  const tally = tallyEncore(
    songs,
    rows.map((r) => r.encoreVote).filter((v) => typeof v === 'string' && v)
  )
  const entered = rows.filter((r) => normalizePayState(r.payState, r.status) === 'entered').length
  return { tally, turnout: { voted: tally.total, entered } }
}

/**
 * 관객에게 가는 답. 곡별 집계는 운영진이 결과를 공개한 뒤에만 보냅니다 —
 * 먼저 보이면 앞선 곡으로 표가 쏠립니다. 그 전에는 투표율만 갑니다.
 */
async function encoreAnswer(db, mine, vote) {
  const count =
    mine.entered && (vote || mine.encore.revealed)
      ? await encoreCount(db, mine.eventId, mine.encore.songs)
      : null
  return {
    ok: true,
    encore: mine.encore,
    entered: mine.entered,
    vote,
    tally: count && mine.encore.revealed ? count.tally : null,
    turnout: count ? count.turnout : null,
  }
}

/** 운영진이 보는 집계 */
async function handleClubEncoreTally(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.eventId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }
  const snap = await db.collection(CLUB_EVENTS_COLLECTION).doc(id).get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }
  if (snap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  const encore = encoreOf(snap.data()?.encore, snap.data()?.setlist)
  // 꺼 둔 동안에도 모인 표는 보입니다
  return {
    status: 200,
    json: { ok: true, encore, ...(await encoreCount(db, id, encore.songs)) },
  }
}

/**
 * 이름과 번호로 그 공연의 내 예매를 찾습니다. 남의 이름이면 못 찾은 것으로
 * 답합니다 — 번호만 알아서는 남의 표를 못 던집니다.
 */
async function findMyReservation(db, body, req) {
  const eventId = normalizeText(body.eventId, 120)
  const name = normalizeName(body.name)
  const phone = normalizePhone(body.phone)
  if (!eventId || !name || phone.length < 9) {
    return { error: { status: 400, json: { ok: false, error: 'invalid_identity' } } }
  }

  const clientIp = getClientIp(req)
  const limit = await checkRateLimit(ENCORE_SCOPE, clientIp, { maxFailures: 1500, windowMs: 10 * 60 * 1000 })
  if (!limit.allowed) return { error: { status: 429, json: { ok: false, error: 'rate_limited' } } }
  await recordRateLimitFailure(ENCORE_SCOPE, clientIp, { windowMs: 10 * 60 * 1000 })

  const eventSnap = await db.collection(CLUB_EVENTS_COLLECTION).doc(eventId).get()
  if (!eventSnap.exists) return { error: { status: 404, json: { ok: false, error: 'event_not_found' } } }

  const ref = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(reservationId(eventId, phone))
  const snap = await ref.get()
  if (!snap.exists || normalizeName(snap.data()?.name) !== name) {
    return { error: { status: 404, json: { ok: false, error: 'reservation_not_found' } } }
  }
  const data = snap.data() || {}
  return {
    eventId,
    ref,
    encore: encoreOf(eventSnap.data()?.encore, eventSnap.data()?.setlist),
    entered: normalizePayState(data.payState, data.status) === 'entered',
    vote: typeof data.encoreVote === 'string' ? data.encoreVote : '',
  }
}

/** 티켓이 투표 칸을 그릴 때 읽는 값 */
async function handleEncoreState(db, body, req) {
  const mine = await findMyReservation(db, body, req)
  if (mine.error) return mine.error

  const vote = mine.encore.songs.includes(mine.vote) ? mine.vote : ''
  return { status: 200, json: await encoreAnswer(db, mine, vote) }
}

/**
 * 앵콜 곡에 표를 던집니다. 예매 하나에 한 표이고, 켜져 있는 동안은 바꿀 수
 * 있습니다.
 *
 * 입장한 티켓만 받습니다. 예매만 해 두고 안 온 사람이 공연장에 있는 사람들의
 * 앵콜을 정하면 안 됩니다.
 */
async function handleEncoreVote(db, body, req) {
  const mine = await findMyReservation(db, body, req)
  if (mine.error) return mine.error

  // 결과를 공개한 뒤에는 더 받지 않습니다 — 결과를 보고 던지는 표가 됩니다
  if (!mine.encore.on || mine.encore.revealed) {
    return { status: 409, json: { ok: false, error: 'encore_closed' } }
  }
  if (!mine.entered) return { status: 403, json: { ok: false, error: 'not_entered' } }

  const song = normalizeText(body.song, 60)
  if (!mine.encore.songs.includes(song)) {
    return { status: 400, json: { ok: false, error: 'invalid_song' } }
  }

  await mine.ref.set({ encoreVote: song, encoreVotedAt: new Date() }, { merge: true })
  return { status: 200, json: await encoreAnswer(db, mine, song) }
}

/**
 * 관객이 「입금했어요」 라고 알립니다.
 *
 * 이게 확인은 아닙니다. 둘을 같은 것으로 치면, 돈이 안 들어온 자리를
 * 확정으로 세어 놓고 공연 날 입구에서 싸웁니다.
 */
async function handleReportPaid(db, body) {
  const eventId = normalizeText(body.eventId, 120)
  const name = normalizeName(body.name)
  const phone = normalizePhone(body.phone)
  if (!eventId || !name || phone.length < 9) {
    return { status: 400, json: { ok: false, error: 'invalid_payload' } }
  }

  const ref = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(reservationId(eventId, phone))
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'reservation_not_found' } }

  const data = snap.data() || {}
  // 이름까지 맞아야 합니다. 번호만으로 남의 예매를 건드리게 두지 않습니다.
  if (normalizeName(data.name) !== name) {
    return { status: 404, json: { ok: false, error: 'reservation_not_found' } }
  }

  const now = normalizePayState(data.payState, data.status)
  // 취소한 예매는 되살아나지 않고, 이미 확인된 것은 되돌아가지 않습니다.
  if (now !== 'waiting' && now !== 'reported') {
    return { status: 409, json: { ok: false, error: 'already_' + now } }
  }

  await ref.set({ payState: 'reported', updatedAt: new Date() }, { merge: true })

  /*
    운영진 폰으로 알립니다. 전에는 누른 사람도 받는 사람도 아무 소식이 없었습니다 —
    운영진은 앱을 열어 봐야 알았고, 예매자는 그동안 「확인 기다리는 중」 만 봤습니다.
    처음 알릴 때만 보냅니다. 같은 버튼을 또 눌러도 다시 울리지 않습니다.
  */
  if (now === 'waiting' && data.clubId) {
    try {
      const members = await db.collection(CLUB_MEMBERS_COLLECTION).where('clubId', '==', data.clubId).get()
      const managers = members.docs.map((d) => d.data()).filter((m) => m.role === 'manager').map((m) => m.userId)
      await pushToUsers(db, managers, {
        title: `${data.eventTitle || '공연'} 입금 확인 요청`,
        body: `${data.name}님이 입금 완료를 알렸습니다. 통장을 확인한 뒤 입금 확인을 눌러 주세요.`,
        link: '/ui/deposits',
        tag: `deposit:${eventId}`,
      })
    } catch (error) {
      console.warn('[push] 입금 알림을 못 보냈습니다', error?.message || error)
    }
  }

  const saved = await ref.get()
  return {
    status: 200,
    json: { ok: true, reservation: serializeReservation(saved.id, saved.data()) },
  }
}

/**
 * 은행 입금 알림을 넘겨받는 주소 — 보기 · 만들기 · 끄기. 운영진만.
 * 무엇을 받고 어떻게 맞추는지는 `depositNotes.js` 에 있습니다.
 */
async function handleClubDepositHook(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error
  const op = body.op === 'create' || body.op === 'revoke' ? body.op : 'status'
  return depositHookAction(db, access.clubId, op)
}

/** 운영진이 통장을 보고 확인합니다 */
async function handleClubConfirmPaid(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.reservationId, 200)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_reservation_id' } }

  const ref = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'reservation_not_found' } }
  if (snap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  const now = normalizePayState(snap.data()?.payState, snap.data()?.status)
  if (now === 'cancelled') return { status: 409, json: { ok: false, error: 'already_cancelled' } }

  /*
    추가 구매분의 입금 확인 — 티켓의 입금 상태는 건드리지 않고 `dueAddons` 만 비웁니다.
    shortcut: 물리는 길이 없습니다. 잘못 눌렀으면 그 예매자와 직접 맞춰야 합니다. 물려야 할 일이 생기면 낸 것 목록을 따로 적어야 합니다
  */
  if (body.addon === true) {
    await ref.set({ dueAddons: [], addonPaidAt: new Date(), updatedAt: new Date() }, { merge: true })
    const after = await ref.get()
    return {
      status: 200,
      json: { ok: true, reservation: serializeReservation(after.id, after.data(), { includePhone: true }) },
    }
  }

  // 되돌릴 수 있어야 합니다 — 잘못 누른 확인을 못 물리면 그 사람은 안
  // 낸 돈으로 들어오거나, 낸 돈으로 못 들어옵니다.
  const paid = body.paid !== false
  const payState = paid ? 'confirmed' : 'reported'

  await ref.set(
    {
      payState,
      status: statusForPayState(payState),
      paidAt: paid ? new Date() : null,
      // 누가 확인했는지 — 사람이 눌렀으면 'manager', 입금이 맞아서 자동으로
      // 됐으면 'auto' (autoDeposit.js)
      paidBy: paid ? 'manager' : null,
      updatedAt: new Date(),
    },
    { merge: true }
  )

  // 사람이 확인했으면 기다리던 입금 주문은 닫고, 확인을 물렸으면 다시 엽니다
  if (paid) await closeInvoice(ref, snap.data(), 'confirmed_by_manager')
  else await openInvoice(db, ref)

  // 입금 확인 문자 — 확인되지 않았던 예매가 확인으로 바뀔 때만. 확인을
  // 취소할 때나, 이미 확인된(입장까지 한) 예매를 다시 누를 때는 안 갑니다.
  if (paid && now !== 'confirmed' && now !== 'entered') {
    await notifyPaid(db, { ref, reservation: snap.data() })
    await pushPaid(db, snap.data())
  }

  const saved = await ref.get()
  return {
    status: 200,
    json: {
      ok: true,
      reservation: serializeReservation(saved.id, saved.data(), { includePhone: true }),
    },
  }
}

/**
 * 「돌려줬다」 고 표시합니다 — 운영진만.
 *
 * **밴디가 돈을 보내지는 않습니다.** 계좌이체라서 보내는 사람은 운영진이고
 * 여기 적는 것은 보냈다는 표시입니다. 그래도 적을 자리가 있어야 합니다 —
 * 예매자 화면이 「이미 보낸 돈이 있으면 운영진이 확인한 뒤 돌려줍니다」 라고
 * 약속해 놓고, 돌려받았는지 볼 자리가 어디에도 없었습니다. 약속한 말과
 * 실제로 되는 일이 맞아야 합니다.
 *
 * 되돌릴 수 있습니다. 잘못 누른 표시를 못 물리면 예매자는 받은 적 없는
 * 돈을 받았다고 적힌 화면을 봅니다.
 */
async function handleClubMarkRefunded(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.reservationId, 200)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_reservation_id' } }

  const ref = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'reservation_not_found' } }

  const data = snap.data() || {}
  if (data.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  const now = normalizePayState(data.payState, data.status)
  const refunded = body.refunded !== false

  // 아직 오는 사람입니다. 돌려줄 자리가 아닙니다.
  if (now !== 'cancelled' && now !== 'refunded') {
    return { status: 409, json: { ok: false, error: `not_cancelled_${now}` } }
  }
  // 받은 적 없는 돈은 돌려줄 것도 없습니다. 입금했다고 알리고 취소하며 환불 계좌를 남긴 예매는
  // 운영진이 통장을 보고 돌려줄 수 있어야 하니 막지 않습니다
  if (refunded && !data.paidAt && !data.refundAccount) {
    return { status: 409, json: { ok: false, error: 'never_paid' } }
  }

  const payState = refunded ? 'refunded' : 'cancelled'
  await ref.set(
    {
      payState,
      status: statusForPayState(payState),
      refundedAt: refunded ? new Date() : null,
      updatedAt: new Date(),
      // 돌려줬으면 계좌는 더 들고 있을 까닭이 없습니다
      ...(refunded ? { refundAccount: null } : {}),
    },
    { merge: true }
  )
  const saved = await ref.get()
  return {
    status: 200,
    json: {
      ok: true,
      reservation: serializeReservation(saved.id, saved.data(), { includePhone: true }),
    },
  }
}

/**
 * 포스터 한 장을 올립니다.
 *
 * 공연을 만들기 전에 올리고 주소만 받아 둡니다. 그래야 포스터를 고르고
 * 다시 생각해도 빈 공연이 안 남습니다.
 */
async function handleClubPosterUpload(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const bytes = bytesFromDataUrl(body.dataUrl)
  if (!bytes) return { status: 400, json: { ok: false, error: 'invalid_image' } }
  if (bytes.length > MAX_BYTES) {
    return { status: 413, json: { ok: false, error: 'image_too_large', maxBytes: MAX_BYTES } }
  }

  // 적어 보낸 타입이 아니라 앞머리 바이트를 봅니다. .jpg 라고 적힌 실행
  // 파일을 받아 두면, 나중에 그 주소를 누가 어디에 쓸지 모릅니다.
  const kind = sniff(bytes)
  if (!kind) return { status: 400, json: { ok: false, error: 'not_an_image' } }

  try {
    const url = await putPoster(access.clubId, bytes, kind)
    return { status: 200, json: { ok: true, poster: url } }
  } catch (error) {
    if (error?.code === 'not_configured') {
      return { status: 503, json: { ok: false, error: 'storage_not_configured' } }
    }
    /*
      저장소가 거절한 까닭을 그대로 돌려줍니다.

      전에는 통째로 500 이 나가서, 통 이름이 틀린 건지 열쇠가 틀린 건지
      파일이 큰 건지 밖에서는 알 길이 없었습니다. 여기까지 온 사람은 이미
      그 동아리 운영진이고(requireClubAccess), 돌려주는 것은 우리 저장소가
      한 말이라 남의 것이 섞이지 않습니다.
    */
    return {
      status: 502,
      json: { ok: false, error: 'storage_failed', detail: String(error?.message || error).slice(0, 300) },
    }
  }
}

/** 살아 있는 예매 — 취소한 것은 세지 않습니다 */
async function liveReservationCount(db, eventId) {
  const snap = await db
    .collection(EVENT_RESERVATIONS_COLLECTION)
    .where('eventId', '==', eventId)
    .get()
  return snap.docs.filter(
    (d) => normalizePayState(d.data()?.payState, d.data()?.status) !== 'cancelled'
  ).length
}

/**
 * 공연을 내립니다 — 운영진만, 우리 공연만.
 *
 * **표가 한 장이라도 팔린 공연은 지우지 않습니다.** 지우면 그 표를 들고
 * 있는 사람의 예매가 가리킬 공연이 없어집니다. 「내 티켓」 에는 남는데
 * 눌러도 아무것도 안 열리고, 입구에서는 확인할 길이 없습니다. 돈을 낸
 * 쪽이 잃는 것이라 운영진이 혼자 정할 일이 아닙니다.
 *
 * 공연이 엎어진 경우에 길이 막히지 않게, 몇 건이 걸렸는지를 같이
 * 돌려줍니다. 화면은 그 수를 적고 「마감」 으로 보냅니다 — 예매는 더
 * 안 들어오고 이미 산 표는 그대로입니다.
 */
async function handleClubDeleteEvent(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const id = normalizeText(body.eventId || body.id, 120)
  if (!id) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const snap = await db.collection(CLUB_EVENTS_COLLECTION).doc(id).get()
  if (snap.exists && snap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  const sold = await liveReservationCount(db, id)
  if (sold > 0) {
    // `detail` 로 보냅니다 — 화면 쪽 JoinApiError 가 그 칸을 들고 옵니다
    return { status: 409, json: { ok: false, error: 'has_reservations', detail: sold } }
  }

  // 공연이 사라지면 그 공연의 방명록도 가리킬 곳이 없습니다
  const gb = await db.collection(EVENT_GUESTBOOK_COLLECTION).where('eventId', '==', id).get()
  await Promise.all(
    gb.docs.map((d) => db.collection(EVENT_GUESTBOOK_COLLECTION).doc(d.id).delete())
  )

  // 굿즈 · 음료 그림도 함께. 포스터는 deleteEvent 가 지웁니다
  await Promise.all(
    shopOf(snap.exists ? snap.data()?.shop : []).map((item) =>
      item.image ? removePoster(item.image, access.clubId).catch(() => {}) : null
    )
  )

  // 공연진 명단도 함께. 남겨 두면 지워진 공연이 「내가 서는 공연」 에 남습니다.
  const crew = await db.collection(EVENT_CREW_COLLECTION).where('eventId', '==', id).get()
  await Promise.all(crew.docs.map((d) => db.collection(EVENT_CREW_COLLECTION).doc(d.id).delete()))

  return deleteEvent(db, body)
}

/* ───────────────────────── 방명록 ───────────────────────── */

/**
 * 밖으로 내보내는 방명록 한 줄.
 *
 * `userId` 는 안 내보냅니다. 익명으로 적은 줄에서 그게 나가면 익명이
 * 아니고, 이름을 밝힌 줄에서도 남의 계정 id 를 알 이유가 없습니다.
 * 대신 **신고할 때 쓸 줄 id** 를 내보냅니다 — 신고는 사람이 아니라
 * 글을 가리킵니다.
 *
 * 서버에는 `userId` 가 남습니다. 신고가 들어왔을 때 누가 적은 줄인지
 * 못 찾으면 조치할 길이 없습니다.
 */
function serializeGuestbookEntry(id, data = {}) {
  const anonymous = data.anonymous === true
  const name = anonymous ? '익명' : data.name || '익명'
  return {
    id,
    eventId: data.eventId || '',
    name,
    initial: name.slice(0, 1),
    text: data.text || '',
    anonymous,
    /** 이름을 밝힌 줄만. 차단은 사람 단위라 id 가 있어야 합니다 */
    // 계정 id 가 아니라 섞은 값입니다 — 이메일 계정은 id 에 주소가 들어 있습니다 (publicIdOf)
    authorId: anonymous ? '' : publicIdOf(data.userId),
    at: toMillis(data.createdAt),
  }
}

async function handleGuestbookList(db, body) {
  const eventId = normalizeText(body.eventId, 120)
  if (!eventId) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const snap = await db
    .collection(EVENT_GUESTBOOK_COLLECTION)
    .where('eventId', '==', eventId)
    .get()

  /**
   * 새로 적은 것이 위로.
   *
   * 같은 밀리초에 둘이 들어오면 `at` 만으로는 순서가 안 정해져서, 같은
   * 목록을 두 번 읽을 때 줄 순서가 달라집니다. id 로 갈라 **언제나 같은
   * 순서**가 나오게 둡니다 (`randomId` 가 앞머리에 시각을 적습니다).
   */
  const entries = snap.docs
    .map((d) => serializeGuestbookEntry(d.id, d.data()))
    .sort((a, b) => (b.at || 0) - (a.at || 0) || (a.id < b.id ? 1 : -1))
    .slice(0, 200)

  return { status: 200, json: { ok: true, entries } }
}

/**
 * 방명록에 한 줄 남깁니다.
 *
 * 로그인한 사람만. 이름을 몸통에서 받아 쓰면 남의 이름으로 적을 수
 * 있어서, 이름은 `users` 줄에서 읽습니다 — 적어 보낸 이름은 안 씁니다.
 *
 * 없는 공연에는 안 적습니다. 주소를 바꿔 가며 아무 id 로나 부르면
 * 아무도 안 보는 줄이 쌓이고, 지울 길이 없습니다.
 */
async function handleGuestbookAdd(db, body, uid, req) {
  if (!uid) return { status: 401, json: { ok: false, error: 'unauthorized' } }

  const eventId = normalizeText(body.eventId, 120)
  const text = normalizeText(body.text, GUESTBOOK_MAX)
  if (!eventId || !text) return { status: 400, json: { ok: false, error: 'invalid_payload' } }

  const clientIp = getClientIp(req)
  const limit = await checkRateLimit(GUESTBOOK_SCOPE, clientIp, {
    maxFailures: 30,
    windowMs: 10 * 60 * 1000,
  })
  if (!limit.allowed) {
    return {
      status: 429,
      json: { ok: false, error: 'rate_limited', retryAfterMs: limit.retryAfterMs },
    }
  }
  await recordRateLimitFailure(GUESTBOOK_SCOPE, clientIp, { windowMs: 10 * 60 * 1000 })

  const eventSnap = await db.collection(CLUB_EVENTS_COLLECTION).doc(eventId).get()
  if (!eventSnap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }
  // 초안은 우리만 보는 공연입니다. 거기에 남이 적을 일은 없습니다.
  if (normalizeStage(eventSnap.data()?.stage) === 'draft') {
    return { status: 409, json: { ok: false, error: 'event_not_open' } }
  }

  const anonymous = body.anonymous === true
  const me = anonymous ? null : await readUser(db, uid)
  const name = anonymous ? '' : normalizeName(me?.nickname) || '이름 없음'

  const id = randomId('gb')
  await db.collection(EVENT_GUESTBOOK_COLLECTION).doc(id).set({
    eventId,
    clubId: eventSnap.data()?.clubId || '',
    userId: uid,
    name,
    anonymous,
    text,
    createdAt: new Date(),
  })

  const saved = await db.collection(EVENT_GUESTBOOK_COLLECTION).doc(id).get()
  return { status: 200, json: { ok: true, entry: serializeGuestbookEntry(id, saved.data()) } }
}

/** 공연 하나에 세울 수 있는 사람 수 — 넘기면 명단이 아니라 전체 부원입니다 */
const CREW_MAX = 60

/** 이름 순. 명단은 사람이 눈으로 훑는 것이라 들어온 순서보다 이름이 낫습니다 */
function byCrewName(a, b) {
  return (a.name || '').localeCompare(b.name || '', 'ko')
}

/**
 * 이 공연에 서는 부원을 정합니다 — **운영진만.**
 *
 * 보내는 쪽은 userId 목록입니다. 그 목록이 정말 이 동아리 부원인지는
 * 여기서 봅니다. 화면에서 부원 명단만 고르게 해 두어도 주소로 아무
 * userId 나 적어 보낼 수 있습니다. 부원이 아닌 것은 쓰지 않고
 * `notMembers` 로 돌려줘서 화면이 그 자리에서 이유를 말하게 합니다.
 */
async function handleClubSetCrew(db, body, uid) {
  const access = await requireClubAccess(db, body, uid)
  if (access.error) return access.error

  const eventId = normalizeText(body.eventId, 120)
  if (!eventId) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const eventSnap = await db.collection(CLUB_EVENTS_COLLECTION).doc(eventId).get()
  if (!eventSnap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }
  if (eventSnap.data()?.clubId !== access.clubId) {
    return { status: 403, json: { ok: false, error: 'forbidden' } }
  }

  const raw = Array.isArray(body.userIds) ? body.userIds : []
  if (raw.length > CREW_MAX) {
    return { status: 400, json: { ok: false, error: 'too_many_crew', detail: CREW_MAX } }
  }
  const userIds = []
  for (const value of raw) {
    const id = normalizeText(value, 120)
    if (id && !userIds.includes(id)) userIds.push(id)
  }

  const memberSnaps =
    userIds.length > 0
      ? await db.getAll(
          ...userIds.map((id) =>
            db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(access.clubId, id))
          )
        )
      : []
  const members = new Map()
  memberSnaps.forEach((snap, i) => {
    if (snap?.exists) members.set(userIds[i], snap.data() || {})
  })
  const notMembers = userIds.filter((id) => !members.has(id))

  const parts = body.parts && typeof body.parts === 'object' ? body.parts : {}
  const before = await db.collection(EVENT_CREW_COLLECTION).where('eventId', '==', eventId).get()
  const firstSeen = new Map()
  for (const d of before.docs) firstSeen.set(d.id, toMillis(d.data()?.createdAt))

  const now = Date.now()
  const keep = new Set()
  const writes = []
  for (const [userId, member] of members) {
    const docId = crewDocId(eventId, userId)
    keep.add(docId)
    writes.push(
      db
        .collection(EVENT_CREW_COLLECTION)
        .doc(docId)
        .set({
          eventId,
          clubId: access.clubId,
          userId,
          name: member.name || '',
          initial: member.initial || '',
          part: normalizeText(parts[userId], 40),
          // 이미 있던 줄은 처음 올린 때를 지킵니다
          createdAt: firstSeen.get(docId) || now,
        })
    )
  }
  // 명단에서 빠진 사람은 지웁니다. 안 지우면 한 번 올라간 사람이 계속 봅니다.
  for (const d of before.docs) {
    if (!keep.has(d.id)) writes.push(db.collection(EVENT_CREW_COLLECTION).doc(d.id).delete())
  }
  await Promise.all(writes)

  const after = await db.collection(EVENT_CREW_COLLECTION).where('eventId', '==', eventId).get()
  const crew = after.docs.map((d) => serializeCrew(d.id, d.data())).sort(byCrewName)
  return { status: 200, json: { ok: true, crew, notMembers } }
}

/**
 * 이 공연의 공연진 명단과 공연 정보 — 공연진 본인과 운영진만.
 *
 * 돌려주는 공연 정보는 `serializeCrewShow` 입니다. 예매 수도, 예매자도
 * 들어 있지 않습니다. 공연진은 언제 · 어디서 · 무슨 곡인지를 봅니다.
 */
async function handleEventCrew(db, body, uid) {
  if (!uid) return { status: 401, json: { ok: false, error: 'unauthorized' } }

  const eventId = normalizeText(body.eventId, 120)
  if (!eventId) return { status: 400, json: { ok: false, error: 'invalid_event_id' } }

  const eventSnap = await db.collection(CLUB_EVENTS_COLLECTION).doc(eventId).get()
  if (!eventSnap.exists) return { status: 404, json: { ok: false, error: 'event_not_found' } }
  const event = eventSnap.data() || {}

  const snap = await db.collection(EVENT_CREW_COLLECTION).where('eventId', '==', eventId).get()
  const crew = snap.docs.map((d) => serializeCrew(d.id, d.data())).sort(byCrewName)

  const youAreCrew = crew.some((c) => c.userId === uid)
  const youAreManager = await isManagerOf(db, event.clubId, uid)
  // 명단에 없고 운영진도 아니면 남의 동아리 명단입니다
  if (!youAreCrew && !youAreManager) {
    return { status: 403, json: { ok: false, error: 'not_crew' } }
  }

  return {
    status: 200,
    json: {
      ok: true,
      crew,
      youAreCrew,
      youAreManager,
      show: serializeCrewShow(eventSnap.id, event),
    },
  }
}

/** 내가 서는 공연들 — 「내 티켓」 에서 부릅니다 */
async function handleMyCrewShows(db, uid) {
  if (!uid) return { status: 401, json: { ok: false, error: 'unauthorized' } }

  const snap = await db.collection(EVENT_CREW_COLLECTION).where('userId', '==', uid).get()
  const rows = snap.docs.map((d) => serializeCrew(d.id, d.data())).filter((r) => r.eventId)
  if (rows.length === 0) return { status: 200, json: { ok: true, shows: [] } }

  const snaps = await db.getAll(
    ...rows.map((r) => db.collection(CLUB_EVENTS_COLLECTION).doc(r.eventId))
  )
  const shows = []
  snaps.forEach((eventSnap, i) => {
    // 지워진 공연은 건너뜁니다 — 명단 줄만 남아 있을 수 있습니다
    if (!eventSnap?.exists) return
    shows.push({ ...serializeCrewShow(eventSnap.id, eventSnap.data()), part: rows[i].part })
  })
  shows.sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0))
  return { status: 200, json: { ok: true, shows } }
}

/**
 * 내가 찜한 공연 id 들. 로그인하면 어느 기기에서나 같은 목록을 봅니다.
 *
 * `uid` 를 같이 돌려줍니다. 기기에 남은 쪽지와 기기가 알고 있는 로그인이
 * 서로 다른 사람일 수 있어서(쪽지를 못 받은 채 다른 계정으로 들어온
 * 기기), 앱이 「이 목록이 내가 아는 그 사람 것이 맞는지」 를 견줘 본 뒤에
 * 기기의 찜을 올립니다.
 */
async function handleMyLikes(db, uid) {
  if (!uid) return { status: 401, json: { ok: false, error: 'unauthorized' } }
  return { status: 200, json: { ok: true, uid, likes: await readLikes(db, uid) } }
}

/**
 * 찜을 더하고 뺍니다. `add` 와 `remove` 에 공연 id 를 적어 보냅니다.
 *
 * 공연이 실제로 있는지는 여기서 안 봅니다. 찜해 둔 공연이 나중에
 * 지워지는 일은 어차피 생기고, 찜 화면이 못 찾은 공연을 따로 세어 보여
 * 줍니다. 대신 글자와 개수를 막습니다 (`userRecord.js`).
 */
async function handleMyLikesUpdate(db, body, uid) {
  if (!uid) return { status: 401, json: { ok: false, error: 'unauthorized' } }

  const add = body.add === undefined ? [] : body.add
  const remove = body.remove === undefined ? [] : body.remove
  // 목록이 아니거나 상한보다 길면 우리 앱이 보낸 것이 아닙니다
  if (!Array.isArray(add) || !Array.isArray(remove)) {
    return { status: 400, json: { ok: false, error: 'invalid_payload' } }
  }
  if (add.length > LIKES_MAX || remove.length > LIKES_MAX) {
    return { status: 400, json: { ok: false, error: 'invalid_payload' } }
  }

  const out = await changeLikes(db, uid, { add, remove })
  return { status: 200, json: { ok: true, uid, likes: out.likes, skipped: out.skipped } }
}

async function handleAllReservations(db) {
  const snap = await db.collection(EVENT_RESERVATIONS_COLLECTION).get()
  const reservations = snap.docs
    .map((d) => serializeReservation(d.id, d.data(), { includePhone: true }))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  return { status: 200, json: { ok: true, reservations } }
}

/** 파일럿 성과 지표 — 사업계획서의 검증 항목과 같은 정의 */
async function handleStats(db) {
  const [clubsSnap, eventsSnap, connectionsSnap, reservationsSnap] = await Promise.all([
    db.collection(CLUBS_COLLECTION).get(),
    db.collection(CLUB_EVENTS_COLLECTION).get(),
    db.collection(CLUB_CONNECTIONS_COLLECTION).get(),
    db.collection(EVENT_RESERVATIONS_COLLECTION).get(),
  ])

  const connections = connectionsSnap.docs.map((d) => d.data() || {})
  const answered = connections.filter((c) => c.status === 'accepted' || c.status === 'declined')
  const accepted = connections.filter((c) => c.status === 'accepted')

  const reservations = reservationsSnap.docs.map((d) => d.data() || {})
  const active = reservations.filter((r) => r.status !== 'cancelled')
  const attended = reservations.filter((r) => r.status === 'attended')
  const viaConnection = active.filter((r) => r.viaConnection === true)

  const headcount = active.reduce(
    (sum, r) => sum + normalizeCount(r.headcount, { min: 1, max: 20, fallback: 1 }),
    0
  )
  const grossValue = active.reduce((sum, r) => {
    const event = eventsSnap.docs.find((d) => d.id === r.eventId)
    const price = normalizeCount(event?.data()?.price, { fallback: 0 })
    return sum + amountOf(price, r)
  }, 0)

  return {
    status: 200,
    json: {
      ok: true,
      stats: {
        clubs: clubsSnap.size,
        events: eventsSnap.size,
        connections: connections.length,
        connectionsAccepted: accepted.length,
        /** 교류 요청 수락률 — 응답된 건 기준 */
        connectionAcceptRate: answered.length > 0 ? Math.round((accepted.length / answered.length) * 100) : 0,
        connectionsPending: connections.filter((c) => c.status === 'pending').length,
        reservations: active.length,
        headcount,
        attended: attended.length,
        /** 예약 대비 실제 방문율 */
        attendanceRate: active.length > 0 ? Math.round((attended.length / active.length) * 100) : 0,
        /** 교류로 유입된 신규 관객 비율 — 기존 인맥 밖 유입 검증 지표 */
        viaConnection: viaConnection.length,
        viaConnectionRate: active.length > 0 ? Math.round((viaConnection.length / active.length) * 100) : 0,
        /** 거래액(예약 기준) — 수수료 매출 추정의 기초 */
        grossValue,
      },
    },
  }
}

export async function handleClubEventsRequest(req, res) {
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

  const isPublic = PUBLIC_ACTIONS.has(action)
  const isUser = USER_ACTIONS.has(action)
  const isClub = CLUB_ACTIONS.has(action)
  const isAdmin = ADMIN_ACTIONS.has(action)

  if (!isPublic && !isUser && !isClub && !isAdmin) {
    return res.status(400).json({ ok: false, error: 'unknown_action' })
  }

  const bearer = getBearerToken(req)
  const hasAdminToken = verifyAdminToken(bearer)
  if (isAdmin && !hasAdminToken) {
    return res.status(401).json({ ok: false, error: 'unauthorized' })
  }
  // 동아리 액션은 운영진 코드 또는 플랫폼 관리자 토큰으로 수행
  if (isClub && hasAdminToken) body.__adminOverride = true

  // 지금 앱의 신원. 몸통에 적어 보낸 userId 는 쓰지 않습니다. 적어
  // 보내는 대로 믿으면 아무나 남의 동아리 운영진이라고 말할 수 있습니다.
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
        result = await handleList(db, body, uid)
        break
      case 'get':
        result = await handleGet(db, body, uid)
        break
      case 'reserve':
        result = await handleReserve(db, body, req)
        break
      case 'add-goods':
        result = await handleAddGoods(db, body, req)
        break
      case 'my-reservations':
        result = await handleMyReservations(db, body, req)
        break
      case 'cancel':
        result = await handleCancel(db, body, req)
        break
      case 'club-reservations':
        result = await handleClubReservations(db, body, uid)
        break
      case 'club-set-crew':
        result = await handleClubSetCrew(db, body, uid)
        break
      case 'event-crew':
        result = await handleEventCrew(db, body, uid)
        break
      case 'my-crew-shows':
        result = await handleMyCrewShows(db, uid)
        break
      case 'my-likes':
        result = await handleMyLikes(db, uid)
        break
      case 'my-likes-update':
        result = await handleMyLikesUpdate(db, body, uid)
        break
      case 'mark-attended':
        result = await handleMarkAttended(db, body, uid)
        break
      case 'club-entry-feed':
        result = await handleClubEntryFeed(db, body, uid)
        break
      case 'club-add-guests':
        result = await handleClubAddGuests(db, body, uid)
        break
      case 'club-remove-guest':
        result = await handleClubRemoveGuest(db, body, uid)
        break
      case 'club-upsert-event':
        result = await handleClubUpsertEvent(db, body, uid)
        break
      case 'club-set-stage':
        result = await handleClubSetStage(db, body, uid)
        break
      case 'club-set-extras':
        result = await handleClubSetExtras(db, body, uid)
        break
      case 'club-encore-tally':
        result = await handleClubEncoreTally(db, body, uid)
        break
      case 'encore-state':
        result = await handleEncoreState(db, body, req)
        break
      case 'encore-vote':
        result = await handleEncoreVote(db, body, req)
        break
      case 'club-set-run-plan':
        result = await handleClubSetRunPlan(db, body, uid)
        break
      case 'club-confirm-paid':
        result = await handleClubConfirmPaid(db, body, uid)
        break
      case 'club-deposit-hook':
        result = await handleClubDepositHook(db, body, uid)
        break
      case 'club-mark-refunded':
        result = await handleClubMarkRefunded(db, body, uid)
        break
      case 'report-paid':
        result = await handleReportPaid(db, body)
        break
      case 'club-poster-upload':
        result = await handleClubPosterUpload(db, body, uid)
        break
      case 'club-delete-event':
        result = await handleClubDeleteEvent(db, body, uid)
        break
      case 'guestbook-list':
        result = await handleGuestbookList(db, body)
        break
      case 'guestbook-add':
        result = await handleGuestbookAdd(db, body, uid, req)
        break
      case 'upsert':
        result = await upsertEvent(db, body)
        break
      case 'delete':
        result = await deleteEvent(db, body)
        break
      case 'all-reservations':
        result = await handleAllReservations(db)
        break
      case 'stats':
        result = await handleStats(db)
        break
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' })
    }
    return res.status(result.status).json(result.json)
  } catch (error) {
    console.error('[clubEventsApi] error:', error)
    const mapped = mapFirestoreError(error)
    return res.status(mapped === 'internal_error' ? 500 : 503).json({ ok: false, error: mapped })
  }
}
