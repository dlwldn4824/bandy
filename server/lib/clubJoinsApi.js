import { getAdminDb } from './firebaseAdmin.js'
import { readRelease, applyRelease, syncSeatCount, removeSeatShards } from './seats.js'
import { verifyAdminToken, getBearerToken } from './adminToken.js'
import { verifySessionToken } from './sessionToken.js'
import {
  normalizeText,
  slugify,
  CLUBS_COLLECTION,
  CLUB_EVENTS_COLLECTION,
  EVENT_RESERVATIONS_COLLECTION,
  normalizeCategory,
  normalizeCount,
  normalizeBank,
  rememberUniversity,
  serializeClub,
  isDefaultName,
  looksLikeRealName,
  looksLikeRealPhone, birthDateProblem } from './bandyCore.js'
import crypto from 'crypto'
import { pushToUsers, savePushToken, removePushToken, validPushToken } from './push.js'
import {
  bytesFromDataUrl,
  sniff,
  putPoster,
  removePoster,
  storageUrlFor,
  FOLDERS,
  MAX_BYTES,
} from './posterUpload.js'
import { readChannel, readAvatar } from './youtubeChannel.js'
import { getClientIp, checkRateLimit, recordRateLimitFailure } from './rateLimit.js'
import { baseDomain, checkSchoolMail, isSchoolDomain } from './schoolDomains.js'
import {
  MAIL_RE,
  CODE_TTL_MS,
  MAX_ATTEMPTS,
  RESEND_COOLDOWN_MS,
  mailConfigured,
  hashCode,
  newCode,
  sendSchoolCode,
  canRevealCode,
} from './schoolMail.js'

/**
 * 동아리 참여 · 생성 신청, 그리고 부원 명단.
 *
 * 여기까지는 전부 기기 안(localStorage)에 있었습니다. 그래서 **신청을 보낸
 * 사람과 받는 사람이 같은 기기일 때만** 가입이 끝까지 돌았습니다. 다른 두
 * 사람이 각자 폰으로 들어오면 신청이 서로에게 보이지 않습니다.
 *
 *   있는 동아리  → 참여 신청 → 그 동아리 **운영진**이 받아 주면 부원
 *   없는 동아리  → 등록하면 **그 자리에서** 내 동아리고 내가 운영자
 *
 * 전에는 등록도 밴디가 확인해 줘야 했습니다. 확인하는 방법이 「동아리 공식
 * 인스타그램 계정에서 코드를 밴디로 보내기」 였는데, 그건 실제로는 못 합니다 —
 * 밴디 계정이 DM 을 받아야 하고 사람이 봐야 하고 동아리는 그동안 기다립니다.
 * 그래서 등록은 기다림 없이 끝내고, **딱지**를 따로 뒀습니다. 학교 메일로
 * 인증하면 학교 딱지가 붙습니다. 학교가 없는 밴드는 딱지 없이 그냥 씁니다.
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
export const CLUB_VERIFY_COLLECTION = 'clubVerifications'
export const CLUB_FOLLOWS_COLLECTION = 'clubFollows'

/**
 * 한 사람이 팔로우할 수 있는 동아리 수.
 *
 * 막으려는 건 사람이 아니라 끝없이 밀어 넣는 쪽입니다. 동아리를 삼백 곳
 * 넘게 챙겨 보는 사람은 없습니다.
 */
const FOLLOW_LIMIT = 300

/**
 * 운영진 수 한도.
 *
 * 운영진은 돈과 남의 공연을 건드립니다 — 정산 계좌를 고치고, 공연을 내리고,
 * 부원을 받습니다. 한 동아리에서 그 권한을 가진 사람이 끝없이 늘어나면
 * 누가 무엇을 했는지 아무도 모릅니다. 집행부 크기(회장·부회장·총무·기획·
 * 회계)보다 넉넉하게 두되, 무제한은 아닙니다.
 */
import {
  readUser,
  saveUser,
  verifyMyEmail,
  verifyMyPhone,
  sendMyPhoneCode,
  USERS_COLLECTION,
} from './userRecord.js'

export const MANAGER_LIMIT = 10

/*
  읽은 알림 — **계정에** 남깁니다.

  알림은 기기에서 예매 · 신청을 보고 만들고, 읽었는지는 그 기기에만 적고
  있었습니다. 그래서 폰에서 다 읽고 노트북으로 들어오면 같은 알림이 전부
  새 알림으로 떴고, 기기를 바꿀 때마다 그랬습니다.

  알림 열쇠(`join:…`, `bk:…`, `ok:…`)만 적습니다. 알림 내용은 적지 않습니다.
  오래된 것부터 버려 300개까지만 둡니다.
*/
const NOTICE_READS_COLLECTION = 'noticeReads'
const NOTICE_READ_MAX = 300

async function handleNoticeRead(db, body, uid) {
  const add = (Array.isArray(body.add) ? body.add : [])
    .map((k) => normalizeText(k, 160))
    .filter(Boolean)
    .slice(0, 100)
  const ref = db.collection(NOTICE_READS_COLLECTION).doc(uid)
  const keys = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const had = Array.isArray(snap.data()?.keys) ? snap.data().keys : []
    if (add.length === 0) return had
    const next = [...had.filter((k) => !add.includes(k)), ...add].slice(-NOTICE_READ_MAX)
    tx.set(ref, { keys: next, updatedAt: new Date() })
    return next
  })
  return { status: 200, json: { ok: true, read: keys } }
}

const USER_ACTIONS = new Set([
  // 내 프로필 — 전에는 브라우저 안에만 있어서 기록을 지우면 사라졌습니다
  'me',
  'me-save',
  'me-verify-email',
  // 번호 확인 — 보내기도 로그인한 사람만 부릅니다. 문자는 건당 돈이
  // 나가서, 로그인 전에 열려 있는 입구를 하나 더 만들지 않았습니다
  'me-send-phone-code',
  'me-verify-phone',
  'claim',
  'create',
  'profile',
  'profile-save',
  // 입금 계좌 — 적는 것은 운영진만, 읽는 것은 공연에 붙어 누구에게나
  'bank-save',
  'club-image',
  'verify-school-send',
  'verify-school-check',
  // 내 프로필 사진 — 동아리 로고(`club-image`)와 같은 길입니다
  'me-image',
  'mine',
  'cancel',
  'membership',
  'inbox',
  'decide',
  'members',
  'set-role',
  // 부원 내보내기 — 운영진만, 부원만
  'remove-member',
  // 직책(회장 · 총무 …) 적기 — 권한은 안 바뀝니다
  'set-title',
  // 폰 알림을 받을 기기 — 켜면 적고 끄면 지웁니다
  'push-token',
  // 읽은 알림 — 기기마다가 아니라 계정에 남깁니다
  'notice-read',
  // 부원·운영진 초대 — 부원 코드는 여러 번, 운영진 코드는 한 번
  'invite',
  // 받은 코드가 어느 동아리 것인지 찾습니다
  'find-code',
  'hand-over-and-leave',
  'leave',
  'follow',
  'unfollow',
  'following',
  // 계정 삭제 — 미리 보기와 실제 삭제
  'delete-account-preview',
  'delete-account',
  // 나가기 전에 동아리가 같이 닫히는지 미리 봅니다
  'leave-preview',
  // 우리 동아리 부원들이 같이 하는 다른 동아리 — 추천 이유로 씁니다
  'peer-clubs',
])
const ADMIN_ACTIONS = new Set(['admin-verifications'])

/** 메일을 보내거나 문서를 만드는 길 — 세어 둡니다 */
const COSTLY_ACTIONS = new Set([
  // 틀린 코드를 무제한으로 넣어 보지 못하게. 안쪽에도 다섯 번 제한이
  // 있지만, 주소를 바꿔 가며 부르는 길은 그것만으로 안 막힙니다
  'me-verify-email',
  'me-send-phone-code',
  'me-verify-phone',
  'follow',
  'claim',
  'create',
  'profile-save',
  // 코드를 맞혀 보는 길입니다. 세어 두지 않으면 운영진 코드를 끝없이 찍어 봅니다
  'find-code',
  // 돈을 받을 곳을 바꾸는 길입니다. 세어 두지 않으면 쪽지 하나로
  // 계좌를 끝없이 갈아 볼 수 있습니다.
  'bank-save',
  // 남의 통에 파일을 쌓는 길입니다. 세어 두지 않으면 계정 하나로
  // 사진을 계속 밀어 넣을 수 있습니다.
  'club-image',
  'me-image',
  'verify-school-send',
  'verify-school-check',
])

const RATE_LIMITS = {
  // 남의 주소로 메일이 나가는 유일한 길입니다
  // 다른 학교 메일을 넣어 돌려보낸 것도 한 번으로 셉니다. 주소를 고쳐 다시
  // 넣을 여유는 있어야 해서 다섯에서 열로 늘렸습니다. 메일이 실제로 나가는
  // 횟수는 동아리마다 60초 간격이 따로 막습니다
  'verify-school-send': { maxFailures: 10, windowMs: 60 * 60 * 1000 },
  // 코드를 맞혀 보는 길 — 동아리마다 다섯 번 틀리면 코드가 버려지지만,
  // 동아리를 갈아 가며 맞히는 것은 여기서 막습니다
  'verify-school-check': { maxFailures: 20, windowMs: 60 * 60 * 1000 },
  // 코드 찾기 — 적다가 틀리는 것까지는 받아 주고, 찍어 보는 것은 막습니다
  'find-code': { maxFailures: 30, windowMs: 15 * 60 * 1000 },
  // 동아리·신청을 끝없이 찍어 내지 못하게
  default: { maxFailures: 40, windowMs: 15 * 60 * 1000 },
}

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

export function memberDocId(clubId, userId) {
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

/** 적어 넣은 코드를 견줄 수 있게 — 대문자, 글자와 숫자만 */
function normalizeCode(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16)
}

/**
 * 새 부원 코드 — 동아리 이름 앞 글자에 난수 여섯 글자.
 *
 * `joinCodeFor` 는 동아리 id 에서 뽑아서, 계산법을 아는 사람은 남의 동아리
 * 코드를 맞힐 수 있습니다. 코드만 맞으면 승인 없이 부원이 되므로 새로 만드는
 * 코드는 맞힐 수 없는 값이어야 합니다. 동아리 문서(`joinCode`)에 적어 두고
 * 운영진이 언제든 새로 받습니다.
 */
function makeMemberCode(clubId, clubName) {
  const head = String(clubName || clubId).replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4) || 'BAND'
  const chars = '23456789ACDEFGHJKLMNPQRSTUVWXYZ'
  let tail = ''
  for (let i = 0; i < 6; i++) tail += chars[crypto.randomInt(chars.length)]
  return `${head}${tail}`
}

/**
 * 이 동아리의 부원 코드 — 동아리 문서에 적힌 값이 먼저입니다.
 *
 * 칸이 생기기 전에 만든 동아리는 비어 있어서 예전 계산값으로 읽습니다.
 * 단톡에 이미 올라간 링크가 그 값이라 그대로 통해야 합니다.
 */
function memberCodeOf(clubId, club, clubName) {
  return normalizeCode(club?.joinCode) || normalizeCode(joinCodeFor(clubId, club?.name || clubName || clubId))
}

/**
 * 운영진 초대 코드 — **한 사람이 한 번만** 씁니다.
 *
 * 부원 코드(`joinCodeFor`)는 동아리 id 에서 뽑은 고정 값이라 단톡에 올려
 * 두고 계속 씁니다. 운영진 자리는 그럴 수 없습니다. 그래서 따로 난수로
 * 만들고, 누가 쓰면 그 자리에서 버리고, 안 써도 이레 뒤에는 못 쓰게 합니다.
 *
 * 열 글자입니다. 서른한 글자 중에서 고르니 맞혀 볼 수 있는 길이가 아니고,
 * 찾는 길(`find-code`)에는 횟수 제한이 따로 걸려 있습니다.
 */
const MANAGER_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000
function makeManagerCode() {
  const chars = '23456789ACDEFGHJKLMNPQRSTUVWXYZ'
  let out = ''
  for (let i = 0; i < 10; i++) out += chars[crypto.randomInt(chars.length)]
  return out
}

/** 동아리 문서에 살아 있는 운영진 코드가 있으면 돌려줍니다 */
function liveManagerInvite(club = {}) {
  const code = normalizeCode(club.managerInviteCode)
  const expiresAt = Number(club.managerInviteExpiresAt) || 0
  if (!code || expiresAt <= Date.now()) return null
  return { code, expiresAt }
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
    realName: data.realName || '',
    state: data.state || 'pending',
    reason: data.reason || '',
    code: data.code || '',
    // 운영진 코드로 들어온 신청인가 — 받는 화면이 이 사람만 운영진으로 골라 둡니다
    invitedRole: data.invitedRole === 'manager' ? 'manager' : 'member',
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
    /** 직책 — 「회장」 「총무」 처럼 동아리가 적는 말. 권한과는 상관없습니다 */
    title: data.title || '',
    joined: when ? `${when.getFullYear()}.${String(when.getMonth() + 1).padStart(2, '0')}` : '',
  }
}

/**
 * 동아리 id — **학교까지 넣습니다.**
 *
 * 이름만 쓰면 광운대 「노을」 과 한양대 「노을」 이 같은 칸에 들어갑니다.
 * 먼저 등록한 쪽이 이름을 가져가고 뒤에 온 학교는 자기 동아리를 못 만드는데,
 * 두 동아리는 서로 아무 상관이 없습니다.
 *
 * 학교가 없는 밴드(직장인·연합·지역)는 이름만으로 잡습니다 — 그쪽은
 * 가를 기준이 없습니다.
 */
function clubIdFor(school, clubName) {
  return slugify(school ? `${school}-${clubName}` : clubName, 'club')
}

function membershipOf(clubId, clubName, row, code) {
  return {
    clubId,
    clubName,
    role: row.role === 'manager' ? 'manager' : 'member',
    code: code || joinCodeFor(clubId, clubName),
  }
}

async function readMember(db, clubId, userId) {
  const snap = await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, userId)).get()
  return snap.exists ? snap.data() : null
}

/** 사람들의 프로필을 한꺼번에 — 없는 사람은 빠집니다 */
async function readPeople(db, userIds) {
  const ids = [...new Set(userIds.filter(Boolean))]
  const out = new Map()
  if (ids.length === 0) return out
  const snaps = await Promise.all(ids.map((id) => db.collection(USERS_COLLECTION).doc(id).get()))
  snaps.forEach((snap, i) => {
    if (snap.exists) out.set(ids[i], snap.data() || {})
  })
  return out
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

/**
 * 동아리 등록 — **그 자리에서 내 동아리가 되고 내가 운영자입니다.**
 *
 * 기다리는 단계를 없앴습니다. 먼저 등록한 사람이 운영자이고, 딱지는 따로
 * 받습니다(`verify-school-*`). 딱지가 없어도 동아리는 돌아갑니다 — 부원을
 * 받고 공연을 올립니다. 딱지는 「이 사람이 진짜 그 학교 사람인가」 를
 * 보는 사람에게 말해 주는 것이지, 쓰게 해 주는 열쇠가 아닙니다.
 *
 * 이름이 이미 잡혀 있으면 여기서 가로채지 않습니다. 그 동아리에 참여
 * 신청을 보내는 게 맞는 길이라, 어느 쪽인지 화면이 고르게 돌려줍니다.
 */
async function handleClaim(db, body, uid) {
  const clubName = normalizeText(body.clubName, 60)
  if (!clubName) return { status: 400, json: { ok: false, error: 'club_name_required' } }

  const school = normalizeText(body.school, 60)
  const clubId = clubIdFor(school, clubName)

  const clubRef = db.collection(CLUBS_COLLECTION).doc(clubId)
  const existing = await clubRef.get()

  if (existing.exists) {
    const data = existing.data() || {}
    // 이미 그 동아리 사람이면 등록이 아니라 소속을 돌려줍니다
    const mine = await readMember(db, clubId, uid)
    if (mine) {
      return {
        status: 200,
        json: { ok: true, alreadyMember: true, membership: membershipOf(clubId, data.name || clubName, mine, memberCodeOf(clubId, data, clubName)) },
      }
    }
    return {
      status: 409,
      json: {
        ok: false,
        error: 'name_taken',
        club: {
          id: clubId,
          name: data.name || clubName,
          university: data.university || '',
          verified: data.verified === true,
          // 학교까지 같아서 막힌 것인지 — 화면이 할 말이 달라집니다
          sameSchool: Boolean(school) && (data.university || '') === school,
        },
      },
    }
  }

  const now = new Date()
  const memberCode = makeMemberCode(clubId, clubName)
  await clubRef.set({
    name: clubName,
    university: school,
    // 만들 때 고른 갈래와 대략의 부원 수 — 다른 동아리가 찾고 고를 때 봅니다
    category: normalizeCategory(body.category),
    tagline: '',
    intro: '',
    tags: [],
    // 안 적었으면 비워 둡니다. 창단 연도는 운영진이 나중에 채웁니다
    memberCount: Number(body.memberCount) > 0 ? normalizeCount(body.memberCount, { min: 1, max: 2000, fallback: 0 }) || null : null,
    foundedYear: null,
    emblem: '',
    accent: '',
    instagram: '',
    contactEmail: '',
    openToExchange: true,
    connectionCount: 0,
    eventCount: 0,
    // 딱지 — 학교 메일 인증 전까지는 없습니다
    verified: false,
    verifiedBy: '',
    verifiedDomain: '',
    // 부원 코드 — 받은 사람이 코드로 이 동아리를 찾습니다 (`find-code`)
    joinCode: memberCode,
    claimedBy: uid,
    createdAt: now,
    updatedAt: now,
  })

  // 학교 목록은 집계 문서에서 읽습니다 (`meta/clubIndex`). 적어 두지 않으면
  // 새 학교가 탐색 화면의 학교 고르기에 안 뜹니다.
  await rememberUniversity(db, school)

  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).set({
    clubId,
    clubName,
    userId: uid,
    name: normalizeText(body.userName, 40),
    initial: normalizeText(body.userInitial, 4),
    school,
    kind: 'club',
    role: 'manager',
    joinedAt: Date.now(),
  })

  return {
    status: 200,
    json: {
      ok: true,
      membership: { kind: 'club', clubId, clubName, role: 'manager', code: memberCode },
    },
  }
}

/**
 * 참여 신청 — 있는 동아리에 부원으로 들어가기.
 *
 * 팔로우와 다릅니다. 팔로우는 누구나(관객도) 바로 하고, 부원은 그 동아리
 * 운영진이 받아 줘야 됩니다. 명단에 모르는 사람이 서면 그 명단을 믿을 수
 * 없게 되니까요.
 */
async function handleCreate(db, body, uid) {
  const clubName = normalizeText(body.clubName, 60)
  if (!clubName) return { status: 400, json: { ok: false, error: 'club_name_required' } }

  const clubId = normalizeText(body.clubId, 80) || slugify(clubName, 'club')

  const clubRef = db.collection(CLUBS_COLLECTION).doc(clubId)
  const clubSnap = await clubRef.get()
  const club = clubSnap.exists ? clubSnap.data() || {} : {}

  const already = await readMember(db, clubId, uid)
  if (already) {
    const name = already.clubName || clubName
    return {
      status: 200,
      json: {
        ok: true,
        alreadyMember: true,
        membership: membershipOf(clubId, name, already, memberCodeOf(clubId, club, name)),
      },
    }
  }

  /*
    실명이 없으면 신청을 받지 않습니다.

    운영진은 신청함에서 실명을 보고 받을지 정합니다. 닉네임만 보고 받으면
    누가 들어오는지 모릅니다. 실명은 화면이 보낸 값이 아니라 그 사람 프로필에
    저장된 값을 읽습니다 — 화면 값은 신청할 때마다 아무렇게나 바꿔 보낼 수
    있습니다.
  */
  const meSnap = await db.collection(USERS_COLLECTION).doc(uid).get()
  const realName = normalizeText(meSnap.exists ? meSnap.data()?.realName : '', 20)
  // 닉네임도 프로필 것이 먼저입니다 — 기기의 값은 온보딩 전이면 카카오 기본값(「밴디 사용자」)입니다
  const profileNick = normalizeText(meSnap.exists ? meSnap.data()?.nickname : '', 40)
  if (!realName) return { status: 400, json: { ok: false, error: 'real_name_required' } }

  const id = joinDocId(clubId, uid)
  const joinRef = db.collection(CLUB_JOINS_COLLECTION).doc(id)
  const before = await joinRef.get()
  const prev = before.exists ? before.data() || {} : {}

  /*
    코드를 같이 보냈으면 어느 코드인지 봅니다.

    운영진 코드면 **그 자리에서 운영진**이고(2027-01-01 결정), **코드를 그
    자리에서 버립니다.** 한 번 쓴 코드로 다음 사람이 또 운영진 자리를 얻으면
    안 됩니다. 승인을 한 번 더 거치게 했더니, 페이지를 만들어 넘겨주려는
    동아리에서 받는 사람이 기다려야 했습니다. 한 사람에게 직접 보내는
    한 번짜리 코드라 이미 아는 사람입니다. 전에 거절했거나 내보낸 사람만
    지금처럼 「들어온 신청」 에서 받습니다.

    신청 문서에는 코드를 적지 않습니다. 이미 버린 값이고, 남겨 봐야 쓸 데가
    없습니다.
  */
  const entered = normalizeCode(body.code)
  const live = liveManagerInvite(club)
  const byManagerCode = Boolean(entered && live && entered === live.code)
  let invitedRole = ''
  if (byManagerCode) {
    invitedRole = 'manager'
    await clubRef.update({ managerInviteCode: '', managerInviteExpiresAt: 0, managerInviteUsedAt: Date.now() })
  } else if (prev.state === 'pending' && prev.invitedRole === 'manager') {
    // 코드 없이 다시 보내도, 운영진 코드로 보낸 신청이 아직 기다리는 중이면 그대로 둡니다
    invitedRole = 'manager'
  }

  /*
    부원 코드(초대 링크)가 맞으면 **그 자리에서 부원**입니다 (2026-12-14 결정).

    운영진이 직접 보낸 링크라 이미 아는 사람입니다. 한때는 실명을 지어 적고
    들어오는 사람 때문에 링크로 온 사람도 승인을 거치게 했는데, 승인이
    부원을 받는 데 가장 큰 걸림이었습니다. 대신:
    - 전에 거절했거나 내보낸 사람은 링크로 와도 승인을 거칩니다
    - 운영진에게 「초대 링크로 들어왔다」 알림이 가고, 부원 관리에서
      바로 내보낼 수 있습니다
    - 검색으로 찾아온 사람(코드 없음)은 지금처럼 승인
  */
  const byMemberCode =
    clubSnap.exists && Boolean(entered) && !invitedRole && entered === memberCodeOf(clubId, club, clubName)
  const turnedAway = prev.noCode === true || prev.state === 'rejected' || prev.state === 'removed'

  const doc = {
    kind: 'join',
    clubId,
    clubName,
    school: normalizeText(body.school, 60),
    userId: uid,
    userName: profileNick || normalizeText(body.userName, 40),
    userInitial: (profileNick ? profileNick.slice(0, 1) : '') || normalizeText(body.userInitial, 4),
    realName,
    state: 'pending',
    reason: '',
    // 부원 코드로 찾아 들어왔으면 그렇다고 남깁니다 — 운영진이 「우리가 부른 사람」 인지 봅니다
    code: byMemberCode && !turnedAway ? entered : '',
    // 거절했거나 내보낸 사람이라는 표시 — 다시 신청해도 따라갑니다
    noCode: turnedAway,
    invitedRole,
    createdAt: Date.now(),
    decidedAt: null,
    decidedBy: '',
  }
  const asManager = byManagerCode && !turnedAway
  const instant = asManager || (byMemberCode && !turnedAway && !invitedRole)
  if (instant) {
    doc.state = 'approved'
    doc.decidedAt = Date.now()
    doc.decidedBy = asManager ? 'manager-code' : 'invite-link'
  }
  // 같은 동아리로 다시 신청하면 덮어씁니다 — 거절당한 뒤 다시 보내는 길입니다
  await joinRef.set(doc)

  if (instant) {
    const row = {
      clubId,
      clubName,
      userId: uid,
      name: doc.userName || '',
      initial: doc.userInitial || '',
      school: doc.school || '',
      realName,
      kind: 'club',
      role: asManager ? 'manager' : 'member',
      joinedAt: Date.now(),
      via: asManager ? 'manager-code' : 'invite-link',
    }
    await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).set(row)
    const managers = (await listMembers(db, clubId).catch(() => []))
      .filter((r) => r.role === 'manager' && r.userId !== uid)
      .map((r) => r.userId)
    await pushToUsers(db, managers, {
      title: `${club.name || clubName} ${asManager ? '새 운영진' : '새 부원'}`,
      body: `${realName}${doc.userName && doc.userName !== realName ? `(${doc.userName})` : ''}님이 ${asManager ? '운영진 코드로 운영진이 됐습니다' : '초대 링크로 가입했습니다'}. 모르는 사람이면 부원 관리에서 내보낼 수 있습니다.`,
      link: '/ui/console/members',
      tag: `joined-link:${clubId}`,
    })
    return {
      status: 200,
      json: {
        ok: true,
        joined: true,
        request: serializeJoin(id, doc),
        membership: membershipOf(clubId, club.name || clubName, row, memberCodeOf(clubId, club, clubName)),
      },
    }
  }

  /*
    운영진의 폰으로 알립니다. 신청한 사람은 「기다리는 중」 인데 받는 사람은 앱을
    열어 봐야 온 줄 알았습니다. 알림을 켠 기기가 없으면 아무 일도 없습니다.
  */
  const managerIds = (await listMembers(db, clubId).catch(() => []))
    .filter((r) => r.role === 'manager')
    .map((r) => r.userId)
  await pushToUsers(db, managerIds, {
    title: `${club.name || clubName} 참여 신청`,
    body: `${realName}${doc.userName && doc.userName !== realName ? `(${doc.userName})` : ''}님이 ${doc.code ? '초대 링크로 ' : ''}참여를 신청했습니다. 들어온 신청에서 승인하실 수 있습니다.`,
    link: '/ui/console/joins',
    tag: `join:${clubId}`,
  })
  return { status: 200, json: { ok: true, request: serializeJoin(id, doc) } }
}

async function handleMine(db, body, uid) {
  const snap = await db
    .collection(CLUB_JOINS_COLLECTION)
    .where('userId', '==', uid)
    .get()
  // 내보내진 줄은 신청이 아닙니다 — 다시 들어올 때 코드만으로 못 들어오게 남겨 둔 표시입니다
  const rows = snap.docs
    .map((d) => serializeJoin(d.id, d.data()))
    .filter((r) => r.state !== 'removed')
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  const top = rows[0] || null

  /**
   * 기다리던 생성 신청은 그 자리에서 동아리가 됩니다.
   *
   * 등록이 즉시가 되기 전에 신청을 보낸 사람이 있습니다. 그대로 두면 영영
   * 「확인 중」 으로 남습니다 — 확인해 줄 자리가 없어졌으니까요. 다시 신청
   * 하라고 하는 대신 여기서 넘깁니다.
   */
  if (top && top.kind === 'create' && top.state === 'pending') {
    const claimed = await handleClaim(db, { clubName: top.clubName, school: top.school }, uid)
    await db.collection(CLUB_JOINS_COLLECTION).doc(top.id).delete()
    if (claimed.json?.ok) {
      return { status: 200, json: { ok: true, request: null, membership: claimed.json.membership } }
    }
    // 이름이 그 사이에 잡혔으면 신청은 사라지고 참여 신청을 새로 보내야 합니다
    return { status: 200, json: { ok: true, request: null, nameTaken: claimed.json?.club ?? null } }
  }

  return { status: 200, json: { ok: true, request: top } }
}

/** 팔로우 문서 이름 — 같은 사람이 같은 동아리를 두 번 담지 않게 */
function followDocId(uid, clubId) {
  return `${uid}__${clubId}`
}

/**
 * 팔로우 — 부원이 되는 것과 다릅니다.
 *
 * 부원은 승인이 필요하고 운영 화면이 열립니다. 팔로우는 소식만 받는
 * 것이어서 누구 허락도 필요 없습니다. 섞으면 「팔로우했는데 왜 공연을
 * 못 올리나」 가 되거나, 더 나쁘게는 눌러서 부원이 됩니다.
 */
async function handleFollow(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  const mine = await db
    .collection(CLUB_FOLLOWS_COLLECTION)
    .where('userId', '==', uid)
    .get()
  const already = mine.docs.some((d) => d.data()?.clubId === clubId)
  if (!already && mine.size >= FOLLOW_LIMIT) {
    return { status: 409, json: { ok: false, error: 'follow_limit' } }
  }

  await db
    .collection(CLUB_FOLLOWS_COLLECTION)
    .doc(followDocId(uid, clubId))
    .set(
      {
        userId: uid,
        clubId,
        clubName: normalizeText(body.clubName, 60),
        followedAt: Date.now(),
      },
      { merge: true },
    )

  return { status: 200, json: { ok: true, following: true } }
}

async function handleUnfollow(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }
  // 없는 것을 지워도 성공입니다 — 두 번 눌러도 같은 결과여야 합니다
  await db.collection(CLUB_FOLLOWS_COLLECTION).doc(followDocId(uid, clubId)).delete()
  return { status: 200, json: { ok: true, following: false } }
}

async function handleFollowing(db, _body, uid) {
  const snap = await db
    .collection(CLUB_FOLLOWS_COLLECTION)
    .where('userId', '==', uid)
    .get()
  const clubs = snap.docs
    .map((d) => d.data() || {})
    .filter((r) => r.clubId)
    .map((r) => ({ clubId: r.clubId, clubName: r.clubName || r.clubId, followedAt: r.followedAt || 0 }))
    .sort((a, b) => b.followedAt - a.followedAt)
  return { status: 200, json: { ok: true, clubs } }
}

async function handleCancel(db, body, uid) {
  const id = normalizeText(body.requestId, 200)
  if (!id) return { status: 400, json: { ok: false, error: 'request_id_required' } }
  const ref = db.collection(CLUB_JOINS_COLLECTION).doc(id)
  const snap = await ref.get()
  if (!snap.exists) return { status: 200, json: { ok: true } }
  // 내 신청만 거둘 수 있습니다
  if (snap.data()?.userId !== uid) return { status: 403, json: { ok: false, error: 'not_yours' } }
  // 거절·내보내기 표시는 본인이 지울 수 없습니다. 지우면 같은 코드로 바로 돌아옵니다.
  // 신청만 거두고 표시는 남깁니다 (`removed` 는 신청함에도 내 신청에도 안 나갑니다)
  const mineDoc = snap.data() || {}
  if (mineDoc.state === 'removed') return { status: 200, json: { ok: true } }
  if (mineDoc.noCode === true || mineDoc.state === 'rejected') {
    await ref.update({ state: 'removed', noCode: true })
    return { status: 200, json: { ok: true } }
  }
  await ref.delete()
  return { status: 200, json: { ok: true } }
}

/**
 * 내 소속 — **여러 개일 수 있습니다.**
 *
 * 한 사람이 학교 동아리와 직장인 밴드를 같이 운영하는 일은 흔합니다.
 * 한동안 하나만 돌려줬는데, 그러면 두 번째로 등록한 동아리는 화면에
 * 뜨지도 않고 들어갈 길도 없는 채로 서버에만 남았습니다.
 *
 * `membership` 은 그중 하나(운영진인 것 우선)를 그대로 둡니다 — 화면이
 * 고를 때까지 쓸 기본값입니다.
 */
async function handleMembership(db, _body, uid) {
  const snap = await db
    .collection(CLUB_MEMBERS_COLLECTION)
    .where('userId', '==', uid)
    .get()
  if (snap.empty) return { status: 200, json: { ok: true, membership: null, memberships: [] } }

  /*
    공연장으로 들어와 있던 줄은 소속으로 치지 않습니다.

    공연장은 사람의 종류가 아니라 공연이 열리는 장소입니다. 그 종류를
    없애기 전에 만들어진 줄이 남아 있을 수 있는데, 그 줄에는
    `role: 'manager'` 가 적혀 있어서 그냥 내보내면 **공연장이던 사람이
    말없이 어느 동아리의 운영진이 됩니다.** 그래서 내보내는 자리에서
    걸러 냅니다. 적힌 줄은 지우지 않고 그대로 둡니다 — 남의 데이터를
    말없이 지우지 않습니다.
  */
  const rows = snap.docs.map((d) => d.data()).filter((row) => row.kind !== 'venue')
  if (!rows.length) return { status: 200, json: { ok: true, membership: null, memberships: [] } }

  // 딱지는 동아리 문서에 있습니다 — 화면이 「인증하기」 를 띄울지 정합니다
  const clubs = await Promise.all(
    rows.map((row) => db.collection(CLUBS_COLLECTION).doc(row.clubId).get()),
  )

  const memberships = rows.map((row, i) => {
    const club = clubs[i]?.exists ? clubs[i].data() || {} : {}
    return {
      clubId: row.clubId,
      clubName: row.clubName || row.clubId,
      role: row.role === 'manager' ? 'manager' : 'member',
      code: memberCodeOf(row.clubId, club, row.clubName || row.clubId),
      verified: club.verified === true,
      verifiedDomain: club.verifiedDomain || '',
    }
  })
  // 운영진인 쪽을 먼저 — 화면이 기본으로 고를 값입니다
  memberships.sort((a, b) => (a.role === 'manager' ? -1 : 1) - (b.role === 'manager' ? -1 : 1))

  return { status: 200, json: { ok: true, membership: memberships[0] ?? null, memberships } }
}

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
  /*
    이름은 지금의 프로필에서 읽습니다 — 명단과 같은 까닭입니다. 신청 문서에는
    보낸 순간 기기에 있던 닉네임이 복사돼 있어서, 온보딩 전에 보낸 신청은
    받은 뒤에도 「밴디 사용자」 로 남았습니다. 실명은 신청 때 것이 먼저이고,
    실명을 받기 전에 온 신청만 프로필 것을 씁니다.
  */
  const people = await readPeople(db, snap.docs.map((d) => d.data()?.userId))
  const requests = snap.docs
    .map((d) => {
      const r = serializeJoin(d.id, d.data())
      const who = people.get(r.userId) || {}
      const nick = String(who.nickname || '').trim()
      return {
        ...r,
        userName: nick || r.userName,
        userInitial: nick ? nick.slice(0, 1) : r.userInitial,
        realName: r.realName || String(who.realName || '').trim(),
        // 신청 문서의 school 은 동아리의 학교입니다 — 사람 옆에는 그 사람이 적은 학교만 씁니다.
        // 안 적은 사람은 비워 둡니다: 동아리 학교를 붙이면 그 학교 학생처럼 보입니다
        school: String(who.school || '').trim(),
        clubSchool: r.school,
      }
    })
    .filter((r) => r.state !== 'removed')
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
  // 받아 주면 표시를 풉니다. 거절하면 코드로 바로 들어오지 못하게 남깁니다
  await ref.update({ state, reason, decidedAt, decidedBy: uid, noCode: state === 'rejected' })

  if (state === 'approved') {
    /*
      받는 쪽이 역할을 고릅니다. 전에는 무조건 부원이라, 다음 집행부를
      받을 때도 「받기 → 부원 관리에서 올리기」 두 번을 거쳐야 했고
      화면에는 그 차이가 어디에도 안 보였습니다.

      고르지 않으면 부원입니다. 운영진으로 받는 것은 그 동아리 운영진만
      할 수 있는데, 바로 위 requireManager 가 이미 그걸 봤습니다.
    */
    const role = body.role === 'manager' ? 'manager' : 'member'
    await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(req.clubId, req.userId)).set({
      clubId: req.clubId,
      clubName: req.clubName || '',
      userId: req.userId,
      name: req.userName || '',
      initial: req.userInitial || '',
      school: req.school || '',
      // 운영진이 보고 받은 실명입니다. 들어온 뒤 본인이 프로필에서 바꿔도 명단은 이것을 씁니다
      realName: req.realName || '',
      kind: 'club',
      role,
      joinedAt: Date.now(),
    })

    // 신청한 사람에게 — 받아들여졌는지 앱을 열어 보지 않아도 알게
    await pushToUsers(db, [req.userId], {
      title: req.clubName || '밴디',
      body: '참여 신청이 승인됐습니다. 이제 부원입니다.',
      link: '/ui/clubs',
      tag: `joined:${req.clubId}`,
    })
  }

  return { status: 200, json: { ok: true, request: serializeJoin(id, { ...req, state, reason, decidedAt }) } }
}

/* ─────────────────────────── 부원 ─────────────────────────── */

/**
 * 우리 동아리 부원들이 같이 하고 있는 다른 동아리 — 몇 명인지만.
 *
 * 동아리 탭의 「이런 동아리는 어때요」 가 「우리 부원 2명이 활동」 을 이유로
 * 적습니다. 누구인지는 내보내지 않습니다. 세는 사람은 내 동아리 부원으로
 * 한정하고, 한 번에 읽는 부원 수에 상한을 둡니다.
 */
const PEER_SCAN_MAX = 200
async function handlePeerClubs(db, uid) {
  const mine = await db.collection(CLUB_MEMBERS_COLLECTION).where('userId', '==', uid).get()
  const myClubIds = new Set(
    mine.docs.map((d) => d.data()).filter((r) => r.kind !== 'venue').map((r) => r.clubId).filter(Boolean),
  )
  if (!myClubIds.size) return { status: 200, json: { ok: true, peers: [] } }

  // 내 동아리 명단은 한꺼번에 읽습니다 (전에는 동아리마다 하나씩 차례로)
  const mates = new Set()
  const rosters = await Promise.all(
    Array.from(myClubIds).map((clubId) => db.collection(CLUB_MEMBERS_COLLECTION).where('clubId', '==', clubId).get()),
  )
  for (const snap of rosters) {
    for (const d of snap.docs) {
      const who = d.data().userId
      if (who && who !== uid) mates.add(who)
    }
  }

  /*
    같은 동아리 사람들이 든 곳 — 30명씩 묶어 묻습니다(Firestore 'in' 의 윗값).
    전에는 사람마다 질의를 하나씩 보내서 탭을 열 때마다 최대 200개가 나갔습니다.
  */
  const counts = new Map()
  const people = Array.from(mates).slice(0, PEER_SCAN_MAX)
  const chunks = []
  for (let i = 0; i < people.length; i += 30) chunks.push(people.slice(i, i + 30))
  const rows = await Promise.all(
    chunks.map((ids) => db.collection(CLUB_MEMBERS_COLLECTION).where('userId', 'in', ids).get()),
  )
  // 한 사람이 같은 동아리에 두 줄로 세어지지 않게 사람마다 한 번씩
  const byPerson = new Map()
  for (const snap of rows) {
    for (const d of snap.docs) {
      const r = d.data()
      if (r.kind === 'venue' || !r.userId || !r.clubId) continue
      if (!byPerson.has(r.userId)) byPerson.set(r.userId, new Set())
      byPerson.get(r.userId).add(r.clubId)
    }
  }
  for (const theirs of byPerson.values()) {
    for (const clubId of theirs) {
      if (myClubIds.has(clubId)) continue
      counts.set(clubId, (counts.get(clubId) || 0) + 1)
    }
  }
  const peers = Array.from(counts, ([clubId, members]) => ({ clubId, members }))
    .sort((a, b) => b.members - a.members)
    .slice(0, 20)
  return { status: 200, json: { ok: true, peers } }
}

async function handleMembers(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  // 남의 동아리 명단을 보여 주면 거기서 운영진을 올릴 수도 있게 됩니다
  const mine = await readMember(db, clubId, uid)
  if (!mine) return { status: 403, json: { ok: false, error: 'not_member' } }

  const rows = await listMembers(db, clubId)
  /*
    이름은 지금의 프로필에서 읽습니다.

    명단 줄에는 들어온 순간의 닉네임이 복사돼 있습니다. 동아리를 만들 때
    닉네임이 비어 있었으면 그 뒤에 정해도 명단에는 계속 「이름 없음」 이었고,
    닉네임을 바꿔도 옛 이름이 남았습니다. 실명도 여기서 붙입니다.
  */
  const people = await readPeople(db, rows.map((r) => r.userId))
  const members = rows
    .map((r) => {
      const who = people.get(r.userId) || {}
      return {
        ...serializeMember(r),
        // 카카오 기본 닉네임(「밴디 사용자」)은 이름이 아니라 실명으로 대신합니다
        name:
          [String(who.nickname || '').trim(), r.name || '', String(who.realName || '').trim()].find(
            (x) => x && !isDefaultName(x),
          ) || '이름 미입력',
        /*
          운영진이 보고 받은 실명(또는 명단에서 고친 실명)이 먼저입니다.
          전에는 본인이 프로필에 적은 것이 먼저라, 들어온 뒤에 실명을 바꾸면
          운영진이 고쳐 둔 이름까지 덮였습니다. 명단 줄에 없을 때만(실명
          받기 전에 들어온 부원) 프로필 것을 씁니다.
        */
        realName: String(r.realName || '').trim() || String(who.realName || '').trim(),
        /*
          명단 줄의 school 은 가입할 때 넘어온 **동아리의** 학교입니다. 그것을 사람 옆에
          적어서, 다른 학교 학생이 들어오면 그 사람이 동아리 학교 학생으로 보였습니다.
          본인이 프로필에 적은 학교만 씁니다. 안 적은 사람은 비워 둡니다 — 동아리
          학교를 대신 붙이면 학교를 안 적은 사람이 그 학교 학생으로 보입니다.
        */
        sub: String(who.school || '').trim(),
        me: r.userId === uid,
      }
    })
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

  const rows = await listMembers(db, clubId)
  const managers = rows.filter((r) => r.role === 'manager')

  if (role === 'member' && target.role === 'manager') {
    // 마지막 운영진이 내려가면 공연도 못 올리고 정산도 못 받는 동아리가 남습니다
    if (managers.length <= 1) return { status: 409, json: { ok: false, error: 'last_manager' } }
  }

  if (role === 'manager' && target.role !== 'manager' && managers.length >= MANAGER_LIMIT) {
    return { status: 409, json: { ok: false, error: 'manager_limit', limit: MANAGER_LIMIT } }
  }

  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, userId)).update({ role })
  return { status: 200, json: { ok: true } }
}

/**
 * 부원 내보내기.
 *
 * 코드가 맞으면 승인 없이 부원이 됩니다. 그러면 모르는 사람이 들어왔을 때
 * 뺄 길이 있어야 합니다. 전에는 본인이 나가는 길뿐이었습니다.
 *
 * 운영진은 여기서 못 뺍니다. 먼저 운영진에서 빼야 하고(`set-role`), 그 길이
 * 마지막 한 명을 지킵니다. 자기 자신은 「나가기」 로 나갑니다.
 *
 * 신청 문서에 `removed` 를 적어 둡니다. 다음에 같은 코드로 와도 바로 부원이
 * 되지 않고 신청으로 남습니다.
 */
async function handleRemoveMember(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  const userId = normalizeText(body.userId, 120)
  if (!clubId || !userId) return { status: 400, json: { ok: false, error: 'invalid_input' } }

  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied
  if (userId === uid) return { status: 409, json: { ok: false, error: 'use_leave' } }

  const target = await readMember(db, clubId, userId)
  if (!target) return { status: 404, json: { ok: false, error: 'member_not_found' } }
  if (target.role === 'manager') return { status: 409, json: { ok: false, error: 'is_manager' } }

  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, userId)).delete()
  await db
    .collection(CLUB_JOINS_COLLECTION)
    .doc(joinDocId(clubId, userId))
    .set({
      kind: 'join',
      clubId,
      clubName: target.clubName || '',
      school: target.school || '',
      userId,
      userName: target.name || '',
      userInitial: target.initial || '',
      state: 'removed',
      reason: '',
      code: '',
      noCode: true,
      invitedRole: '',
      createdAt: Date.now(),
      decidedAt: Date.now(),
      decidedBy: uid,
    })
  return { status: 200, json: { ok: true } }
}

/**
 * 직책 적기 — 「회장」 「부회장」 「총무」.
 *
 * 권한과는 따로입니다. 운영진이냐 부원이냐는 `role` 이 정하고, 이것은 명단에
 * 같이 표시되는 말일 뿐입니다. 운영진만 적을 수 있고, 비워 보내면 지워집니다.
 */
const TITLE_MAX = 12

/**
 * 폰 알림을 받을 기기를 적습니다 (`off` 면 지웁니다).
 *
 * 토큰은 브라우저가 기기마다 받아 오는 값입니다. 로그인한 사람 것으로만 적습니다.
 */
async function handlePushToken(db, body, uid) {
  if (!uid) return { status: 401, json: { ok: false, error: 'login_required' } }
  const token = typeof body.token === 'string' ? body.token.trim() : ''
  if (!validPushToken(token)) return { status: 400, json: { ok: false, error: 'bad_token' } }
  try {
    if (body.off) await removePushToken(db, uid, token)
    else await savePushToken(db, uid, token)
  } catch (error) {
    // 토큰을 둘 곳이 없는 저장소(옮기는 중인 쪽)에서는 알림만 안 갑니다
    console.warn('[push] 토큰을 못 적었습니다', error?.message || error)
    return { status: 503, json: { ok: false, error: 'push_unavailable' } }
  }
  return { status: 200, json: { ok: true } }
}

async function handleSetTitle(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  const userId = normalizeText(body.userId, 120)
  if (!clubId || !userId) return { status: 400, json: { ok: false, error: 'invalid_input' } }

  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied

  const target = await readMember(db, clubId, userId)
  if (!target) return { status: 404, json: { ok: false, error: 'member_not_found' } }

  const title = normalizeText(body.title, TITLE_MAX)
  const patch = { title }
  /*
    실명 — 운영진이 명단에서 고칩니다. 이 동아리 명단에만 남고, 본인이
    프로필에서 바꿔도 이 값이 먼저 보입니다. 지어낸 이름을 운영진이 바로잡는
    자리입니다.
  */
  if (body.realName !== undefined) patch.realName = normalizeText(body.realName, 20)
  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, userId)).update(patch)
  return { status: 200, json: { ok: true, title, ...(patch.realName !== undefined ? { realName: patch.realName } : {}) } }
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
 * 사람 사진 올리기.
 *
 * 동아리 로고와 같은 길을 씁니다(`club-image`) — 다른 점은 「그 동아리
 * 운영진인가」 대신 **내 것만** 이라는 것뿐입니다. 쪽지의 uid 로 칸이
 * 정해지니 남의 자리에 올릴 길이 없습니다.
 *
 * 카카오 사진은 아직 안 고른 사람의 기본값입니다. 여기서 한 번 올리면
 * `profileImageOwn` 이 서고, 그 뒤로는 로그인이 덮지 않습니다
 * (`userRecord.js` 의 `touchUser`).
 */
async function handleMeImage(db, body, uid) {
  let bytes
  try {
    bytes = bytesFromDataUrl(body.image)
  } catch {
    return { status: 400, json: { ok: false, error: 'invalid_image' } }
  }
  if (!bytes) return { status: 400, json: { ok: false, error: 'invalid_image' } }
  if (bytes.length > MAX_BYTES) return { status: 413, json: { ok: false, error: 'image_too_big' } }

  // 앞머리 바이트로 봅니다 — 보내는 쪽이 말하는 종류는 믿을 게 못 됩니다
  const kind = sniff(bytes)
  if (!kind) return { status: 400, json: { ok: false, error: 'not_an_image' } }

  let url
  try {
    url = await putPoster(uid, bytes, kind, FOLDERS.user)
  } catch (error) {
    if (error?.code === 'not_configured' || error?.code === 404) {
      return { status: 503, json: { ok: false, error: 'storage_not_configured' } }
    }
    return { status: 502, json: { ok: false, error: 'upload_failed' } }
  }

  // 올린 그 자리에서 내 줄에 적습니다. 따로 저장을 누르게 하면, 안 누르고
  // 나간 사람에게는 통에만 남고 화면에는 안 보이는 사진이 생깁니다.
  const user = await saveUser(db, uid, { profileImage: url })
  return { status: 200, json: { ok: true, url, user } }
}

/**
 * 동아리를 닫습니다 — 문서와 그 동아리에 매달린 줄까지.
 *
 * 마지막 한 사람이 나가거나 계정을 지울 때 부릅니다. 동아리만 지우고
 * 나머지를 두면 공연은 목록에 남아 예매를 받고, 챔한 사람은 없는 동아리를
 * 챔한 채로 있고, 신청은 받아 줄 사람이 없는 채로 남습니다.
 *
 * 예매(`eventReservations`)는 건드리지 않습니다 — 관객의 거래 기록이라
 * 동아리가 닫힌다고 지울 것이 아닙니다.
 */
async function closeClub(db, clubId, clubName) {
  const [events, follows, joins] = await Promise.all([
    db.collection(CLUB_EVENTS_COLLECTION).where('clubId', '==', clubId).get(),
    db.collection(CLUB_FOLLOWS_COLLECTION).where('clubId', '==', clubId).get(),
    db.collection(CLUB_JOINS_COLLECTION).where('clubId', '==', clubId).get(),
  ])
  await Promise.all([
    ...events.docs.map((d) => db.collection(CLUB_EVENTS_COLLECTION).doc(d.id).delete()),
    ...events.docs.map((d) => removeSeatShards(db, d.id)),
    ...follows.docs.map((d) => db.collection(CLUB_FOLLOWS_COLLECTION).doc(d.id).delete()),
    ...joins.docs.map((d) => db.collection(CLUB_JOINS_COLLECTION).doc(d.id).delete()),
  ])
  await db.collection(CLUBS_COLLECTION).doc(clubId).delete()
  return { clubId, clubName, eventCount: events.size }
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

  const rows = await listMembers(db, clubId)

  /*
    부원이 나 하나면 동아리도 같이 닫습니다.

    전에는 그냥 나갔고, 그러면 `clubs` 문서와 공연이 **주인 없이** 남았습니다.
    이름은 잡혀 있는데 아무도 손댈 수 없어서, 같은 동아리를 다시 등록할
    수도 없습니다. 화면은 그 자리에서 「동아리를 닫으려면 문의해 주세요」 라고
    했는데 밴디에는 문의 창구가 없습니다 — 막아 놓고 길이 없었습니다.
  */
  if (rows.length <= 1) {
    const closed = await closeClub(db, clubId, mine.clubName || clubId)
    await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).delete()
    return { status: 200, json: { ok: true, closedClub: closed } }
  }

  // 부원이 남아 있는데 운영진이 나뿐이면 막습니다 — 이때는 넘길 상대가 있습니다
  if (mine.role === 'manager' && rows.filter((r) => r.role === 'manager').length <= 1) {
    return { status: 409, json: { ok: false, error: 'hand_over_first' } }
  }

  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(clubId, uid)).delete()
  return { status: 200, json: { ok: true } }
}

/**
 * 나가기 전에 무엇이 같이 닫히는지.
 *
 * 「나가면 동아리도 사라집니다」 를 누른 뒤에 알게 되면 늦습니다. 시트가
 * 동아리 이름과 공연 개수를 적을 수 있게 미리 돌려줍니다.
 */
async function handleLeavePreview(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  const mine = await readMember(db, clubId, uid)
  if (!mine) return { status: 403, json: { ok: false, error: 'not_member' } }

  const rows = await listMembers(db, clubId)
  const closesClub = rows.length <= 1
  const events = closesClub
    ? await db.collection(CLUB_EVENTS_COLLECTION).where('clubId', '==', clubId).get()
    : null

  return {
    status: 200,
    json: {
      ok: true,
      plan: {
        clubId,
        clubName: mine.clubName || clubId,
        closesClub,
        eventCount: events ? events.size : 0,
        // 부원이 남았는데 운영진이 나뿐 — 넘길 사람을 먼저 골라야 합니다
        handOverFirst:
          !closesClub &&
          mine.role === 'manager' &&
          rows.filter((r) => r.role === 'manager').length <= 1,
      },
    },
  }
}


/* ─────────────────────── 계정 삭제 ─────────────────────── */

/**
 * 지우기 전에 무엇이 같이 사라지는지 세어 둡니다.
 *
 * 미리 보기와 실제 삭제가 **같은 함수**를 씁니다. 따로 두면 화면이
 * 「소속만 떨어진다」 고 적어 놓고 서버가 동아리를 지우는 일이 생기고,
 * 그건 되돌릴 수가 없습니다.
 *
 *   혼자인 동아리 (clubMembers 줄이 나 하나)  → 동아리도 같이 지웁니다
 *   부원이 남았는데 내가 마지막 운영진        → 막습니다 (넘길 사람 먼저)
 *   그 밖                                     → 내 소속만 뗍니다
 */
async function planAccountDeletion(db, uid) {

  const mineSnap = await db.collection(CLUB_MEMBERS_COLLECTION).where('userId', '==', uid).get()
  const mine = mineSnap.docs.map((d) => d.data() || {}).filter((r) => r.clubId)

  const solo = [] // 같이 지워질 동아리
  const blocked = [] // 넘길 사람을 먼저 골라야 하는 동아리
  const kept = [] // 내 소속만 떼는 동아리

  for (const row of mine) {
    const clubId = row.clubId
    const clubName = row.clubName || clubId
    const members = await listMembers(db, clubId)

    // 나 하나뿐이면 넘겨줄 사람이 없습니다 — 남겨 두면 주인 없는 동아리입니다
    if (members.length <= 1) {
      /*
        팔로워도 같이 셉니다.

        전에는 부원 수만 봤습니다. 그런데 부원이 나 하나여도 밖에서
        지켜보는 사람은 있을 수 있습니다 — 팔로우는 승인이 필요 없어서
        누구나 바로 하기 때문입니다. 그 사람들에게는 어느 날 갑자기
        팔로우하던 동아리가 없어집니다.

        막지는 않습니다. 주인이 떠난 동아리를 남겨 두면 아무도 손댈 수
        없는 채로 남습니다. 대신 몇 명이 보고 있었는지 누르기 전에
        알려 줍니다 — 숫자를 보고 결정이 달라질 수 있습니다.
      */
      const [events, follows] = await Promise.all([
        db.collection(CLUB_EVENTS_COLLECTION).where('clubId', '==', clubId).get(),
        db.collection(CLUB_FOLLOWS_COLLECTION).where('clubId', '==', clubId).get(),
      ])
      solo.push({
        clubId,
        clubName,
        eventCount: events.size,
        followerCount: follows.size,
      })
      continue
    }

    const managers = members.filter((r) => r.role === 'manager')
    if (row.role === 'manager' && managers.length <= 1) {
      blocked.push({ clubId, clubName })
      continue
    }
    kept.push({ clubId, clubName })
  }

  const [joinsSnap, followsSnap] = await Promise.all([
    db.collection(CLUB_JOINS_COLLECTION).where('userId', '==', uid).get(),
    db.collection(CLUB_FOLLOWS_COLLECTION).where('userId', '==', uid).get(),
  ])

  return {
    solo,
    blocked,
    kept,
    /*
      예매는 이제 로그인한 계정(uid)으로 찾습니다 — 연락처가 없어도 찾으니
      「연락처를 몰라 못 찾았다」 고 말할 일이 없습니다. 로그인 없이 한
      예매는 계정에 붙지 않아 여기서 지우지 않습니다(이름 · 번호로 취소).
    */
    phoneKnown: true,
    joins: joinsSnap.docs,
    follows: followsSnap.docs,
    reservations: await findMyReservations(db, uid),
  }
}

/**
 * 내 예매 줄 찾기.
 *
 * 예매는 사람 id 로 들어오지 않습니다 — 로그인 없이도 예매하니까
 * **이름+연락처**가 그 줄의 열쇠입니다 (`reserve`, `cancel`,
 * `my-reservations` 가 모두 그렇습니다). 그래서 연락처는 몸통에서 받습니다.
 * 신원은 여전히 쪽지의 uid 로 보고, 연락처는 「내 예매가 어느 줄인가」 를
 * 찾는 열쇠로만 씁니다.
 *
 * 연락처를 안 보내면 예매는 손대지 않습니다. 모르는 채로 지우는 것보다
 * 남겨 두고 화면에 0건이라고 적는 쪽이 낫습니다.
 */
async function findMyReservations(db, uid) {
  /*
    **로그인한 그 계정이 한 예매만** 찾습니다.

    전에는 몸통에 온 연락처로 찾았습니다. 그러면 버릴 계정으로 로그인해
    남의 번호를 보내면 그 사람의 다가오는 예매가 입금 확인된 것까지 모두
    지워졌습니다. 연락처는 몸통에 적힌 값이라 아무것도 증명하지 못합니다.
  */
  if (!uid) return []
  const snap = await db
    .collection(EVENT_RESERVATIONS_COLLECTION)
    .where('userId', '==', uid)
    .get()
  const rows = snap.docs.map((d) => ({ id: d.id, data: d.data() || {} }))

  /*
    「끝난 공연」 은 공연 문서의 날짜로 봅니다. 예매 줄에도 날짜가 복사돼
    있지만 공연이 나중에 미뤄지면 그 복사본은 틀립니다.
  */
  const ids = Array.from(new Set(rows.map((r) => r.data.eventId).filter(Boolean)))
  const starts = new Map()
  for (const id of ids) {
    const event = await db.collection(CLUB_EVENTS_COLLECTION).doc(id).get()
    if (event.exists) starts.set(id, Number(event.data()?.startsAt) || 0)
  }

  const now = Date.now()
  return rows.map((r) => {
    const startsAt = starts.get(r.data.eventId) || Number(r.data.startsAt) || 0
    return { ...r, finished: startsAt > 0 && startsAt < now }
  })
}

/** 화면에 적어 줄 숫자들 — 미리 보기와 삭제 결과가 같은 모양입니다 */
function serializeDeletionPlan(plan) {
  return {
    // 같이 지워지는 동아리 — 화면이 이름과 공연 개수를 적습니다
    clubsRemoved: plan.solo,
    // 소속만 떼는 동아리
    clubsLeft: plan.kept,
    // 넘길 사람을 먼저 골라야 하는 동아리 — 비어 있어야 삭제가 됩니다
    handOverFirst: plan.blocked,
    phoneKnown: plan.phoneKnown,
    pendingJoins: plan.joins.filter((d) => (d.data() || {}).state === 'pending').length,
    follows: plan.follows.length,
    reservationsRemoved: plan.reservations.filter((r) => !r.finished).length,
    reservationsKept: plan.reservations.filter((r) => r.finished).length,
  }
}

async function handleDeleteAccountPreview(db, body, uid) {
  const plan = await planAccountDeletion(db, uid)
  return { status: 200, json: { ok: true, preview: serializeDeletionPlan(plan) } }
}

/**
 * 계정 삭제 — **앱 안에서 끝납니다.**
 *
 * 가입을 받는 앱은 앱 안에서 삭제를 끝낼 수 있어야 합니다 (Apple
 * 5.1.1(v)). 전에는 화면이 로그아웃만 하고 서버에는 아무것도 지우지
 * 않았습니다. 그러면 지웠다고 적힌 것이 거짓말이 됩니다.
 *
 * 남기는 것은 둘입니다 — 끝난 공연의 예매·입금 기록(대금과 공급에 관한
 * 기록이라 전자상거래법상 5년간 보관합니다)과 `clubConnections`(동아리
 * 사이의 기록이라 사람 것이 아닙니다).
 */
async function handleDeleteAccount(db, body, uid) {
  const plan = await planAccountDeletion(db, uid)

  // 넘길 사람을 안 고르고 지우면 그 동아리는 공연도 못 올리고 정산도 못
  // 받는 채로 남습니다. `leave` 가 막는 것과 같은 자리입니다.
  if (plan.blocked.length > 0) {
    return { status: 409, json: { ok: false, error: 'hand_over_first', clubs: plan.blocked } }
  }

  // 혼자인 동아리는 동아리째로. 그 동아리의 공연·팔로우·신청까지 같이
  // 지웁니다 — 동아리가 없는데 남아 있으면 아무도 손댈 수 없는 줄입니다.
  for (const club of plan.solo) {
    await closeClub(db, club.clubId, club.clubName)
  }

  /*
    내 소속·팔로우·신청.

    신청은 미처리만이 아니라 전부 지웁니다. 승인·거절된 줄에도 내 이름이
    적혀 있고, 그건 계정을 지운 사람의 이름이 남의 신청함에 계속 보인다는
    뜻입니다.
  */
  const members = await db.collection(CLUB_MEMBERS_COLLECTION).where('userId', '==', uid).get()
  await Promise.all([
    ...members.docs.map((d) => db.collection(CLUB_MEMBERS_COLLECTION).doc(d.id).delete()),
    ...plan.follows.map((d) => db.collection(CLUB_FOLLOWS_COLLECTION).doc(d.id).delete()),
    ...plan.joins.map((d) => db.collection(CLUB_JOINS_COLLECTION).doc(d.id).delete()),
  ])

  // 아직 안 지난 공연의 예매는 지웁니다. 끝난 공연의 것은 남깁니다.
  for (const row of plan.reservations) {
    if (row.finished) continue
    /*
      예매를 지우면서 자리도 돌려놓습니다 — 안 돌려놓으면 동아리 쪽에 없는
      관객이 남고 그만큼 표가 안 팔립니다. 앉았던 칸에서 빼고, 옛 예매면
      공연 문서의 수에서 뺍니다 (seats.js).
    */
    const resRef = db.collection(EVENT_RESERVATIONS_COLLECTION).doc(row.id)
    const eventId = row.data.eventId
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(resRef)
      if (!snap.exists) return
      const data = snap.data() || {}
      const release = eventId && data.status === 'reserved' ? await readRelease(tx, db, eventId, data) : null
      tx.delete(resRef)
      applyRelease(tx, release)
    })
    if (eventId && row.data.status === 'reserved') await syncSeatCount(db, eventId, { force: true })
  }

  await db.collection(NOTICE_READS_COLLECTION).doc(uid).delete()

  // 사람 줄은 마지막에. 이것부터 지우면 중간에 끊겼을 때 「계정은 없는데
  // 소속은 남은」 상태가 되고, 그 줄은 아무도 찾지 못합니다.
  await db.collection(USERS_COLLECTION).doc(uid).delete()

  return { status: 200, json: { ok: true, removed: serializeDeletionPlan(plan) } }
}

/* ───────────────────── 동아리 소개 ───────────────────── */

/**
 * 링크를 받아 둡니다 — 주소만, 주소가 아닌 것은 버립니다.
 *
 * `@노을밴드` 처럼 아이디만 적는 사람이 많아서 그것도 받습니다. 대신
 * 아무 주소나 들이지는 않습니다. 동아리 소개에 걸린 링크를 누르는 사람은
 * 그게 그 동아리 계정이라고 믿고 누릅니다.
 */
function normalizeLink(value, hosts, handlePrefix) {
  const raw = normalizeText(value, 200)
  if (!raw) return ''

  // 아이디만 적은 경우
  const handle = raw.replace(/^@/, '')
  if (/^[A-Za-z0-9._-]{1,40}$/.test(handle) && !raw.includes('.')) {
    return `${handlePrefix}${handle}`
  }

  let url
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`)
  } catch {
    return ''
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
  const host = url.hostname.replace(/^www\./, '').toLowerCase()
  if (!hosts.includes(host)) return ''
  return `https://${host}${url.pathname}${url.search}`
}

/**
 * 동아리 표지와 로고를 올립니다 — 그 동아리 운영진만.
 *
 * 브라우저에서 바로 통에 올리게 두면 규칙만으로 「이 사람이 이
 * 동아리 운영진인가」 를 못 봅니다. 서버를 거칩니다.
 */
async function handleClubImage(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied

  let bytes
  try {
    bytes = bytesFromDataUrl(body.image)
  } catch {
    return { status: 400, json: { ok: false, error: 'invalid_image' } }
  }
  if (!bytes) return { status: 400, json: { ok: false, error: 'invalid_image' } }
  if (bytes.length > MAX_BYTES) return { status: 413, json: { ok: false, error: 'image_too_big' } }

  // 앞머리 바이트로 봅니다. 파일 이름이나 보내는 쪽이 말하는 종류는
  // 믿을 게 못 됩니다.
  const kind = sniff(bytes)
  if (!kind) return { status: 400, json: { ok: false, error: 'not_an_image' } }

  let url
  try {
    url = await putPoster(clubId, bytes, kind, FOLDERS.club)
  } catch (error) {
    if (error?.code === 'not_configured' || error?.code === 404) {
      return { status: 503, json: { ok: false, error: 'storage_not_configured' } }
    }
    return { status: 502, json: { ok: false, error: 'upload_failed' } }
  }

  return { status: 200, json: { ok: true, url } }
}

/**
 * 창단 연도 — **모르면 비워 둡니다.**
 *
 * 전에는 숫자를 꼭 받았습니다. 모르는 사람이 아무 해나 적으면 그게 그대로
 * 「2008년 창단」 으로 남습니다. 비어 있는 편이 틀린 것보다 낫습니다.
 */
function normalizeFoundedYear(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isInteger(n)) return null
  const thisYear = new Date().getFullYear()
  // 대학 밴드 동아리가 1945년 이전에 생겼을 리 없고, 내년에 생길 수도 없습니다
  if (n < 1945 || n > thisYear) return null
  return n
}

async function handleProfile(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }
  const mine = await readMember(db, clubId, uid)
  if (!mine) return { status: 403, json: { ok: false, error: 'not_member' } }

  const snap = await db.collection(CLUBS_COLLECTION).doc(clubId).get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'club_not_found' } }
  /**
   * 계좌는 `serializeClub` 에 넣지 않고 여기서만 따로 붙입니다.
   *
   * `serializeClub` 은 동아리 **목록**도 씁니다 — 거기에 넣으면 한 번
   * 부르는 것으로 모든 동아리의 계좌가 쏟아집니다. 예매자가 봐야 하는
   * 것은 **지금 보는 공연을 연 동아리** 하나뿐이고, 그건 공연 응답에
   * 붙여 보냅니다 (`clubEventsApi` 의 `get`).
   */
  return {
    status: 200,
    json: {
      ok: true,
      club: serializeClub(clubId, snap.data()),
      bank: normalizeBank(snap.data()?.bank),
      // 갈래를 안 적은 동아리도 serializeClub 은 「기타」 로 줍니다. 꾸미기
      // 화면은 안 적은 것과 기타를 골라 둔 것을 구별해야 해서 적힌 그대로
      basics: {
        category: snap.data()?.category || '',
        size: normalizeCount(snap.data()?.memberCount) || null,
      },
    },
  }
}

/**
 * 대표 영상. 유튜브 영상 id 와 제목만 받습니다.
 *
 * 주소를 통째로 두지 않는 까닭은, 썸네일과 링크를 화면이 지어야 하기
 * 때문입니다. id 만 들고 있으면 남의 주소가 섞여 들어올 자리가 없습니다.
 * id 는 열한 자의 글자·숫자·밑줄·붙임표입니다.
 */
const YT_ID = /^[A-Za-z0-9_-]{11}$/
function normalizeVideos(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const v of value) {
    const id = typeof v?.id === 'string' ? v.id.trim() : ''
    if (!YT_ID.test(id) || seen.has(id)) continue
    seen.add(id)
    out.push({ id, title: normalizeText(v?.title, 120) })
    if (out.length === 6) break
  }
  return out
}

async function handleProfileSave(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied

  const ref = db.collection(CLUBS_COLLECTION).doc(clubId)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'club_not_found' } }

  /**
   * 사진은 주소로 받습니다. 바이트는 club-image 로 따로 올리고, 여기서는
   * 그 결과 주소가 우리 통의 이 동아리 칸에서 나온 것인지만 봅니다.
   *
   * 아무 주소나 받아 두면 남의 서버 그림이 동아리 페이지에서 열리고,
   * 그 서버는 누가 언제 봤는지 다 알게 됩니다.
   */
  const logoUrl = storageUrlFor(body.logoUrl, clubId, FOLDERS.club)
  const coverUrl = storageUrlFor(body.coverUrl, clubId, FOLDERS.club)

  // 보낸 적 없는 칸은 건드리지 않습니다. 한 줄 소개만 고치러 왔다가
  // 사진이 지워지면 안 됩니다. 빈 문자열은 「떼 주세요」 입니다.
  const before = snap.data() || {}
  if (body.logoUrl !== undefined) {
    if (before.logoUrl && before.logoUrl !== logoUrl) {
      await removePoster(before.logoUrl, clubId, FOLDERS.club)
    }
  }
  if (body.coverUrl !== undefined) {
    if (before.coverUrl && before.coverUrl !== coverUrl) {
      await removePoster(before.coverUrl, clubId, FOLDERS.club)
    }
  }

  /*
    보낸 칸만 고칩니다.

    전에는 한 줄 소개·소개·링크·창단을 **안 보내도 빈 값으로 덮었습니다.**
    영상만 고치러 부르거나, 화면이 저장된 값을 미처 못 읽은 채로 저장을
    누르면 적어 둔 소개와 링크가 같이 지워졌습니다. 사진과 영상은 이미
    「보냈을 때만」 이었는데 글자 칸만 달랐습니다.

    비우고 싶으면 빈 글자를 보내면 됩니다. 안 보낸 것과 비운 것은 다릅니다.
  */
  const patch = {
    ...(body.logoUrl !== undefined ? { logoUrl } : {}),
    ...(body.coverUrl !== undefined ? { coverUrl } : {}),
    ...(body.tagline !== undefined ? { tagline: normalizeText(body.tagline, 60) } : {}),
    ...(body.intro !== undefined ? { intro: normalizeText(body.intro, 1000) } : {}),
    ...(body.instagram !== undefined
      ? { instagram: normalizeLink(body.instagram, ['instagram.com'], 'https://instagram.com/') }
      : {}),
    ...(body.youtube !== undefined
      ? {
          youtube: normalizeLink(
            body.youtube,
            ['youtube.com', 'youtu.be', 'm.youtube.com'],
            'https://youtube.com/@',
          ),
        }
      : {}),
    ...(body.foundedYear !== undefined ? { foundedYear: normalizeFoundedYear(body.foundedYear) } : {}),
    ...(body.videos !== undefined ? { videos: normalizeVideos(body.videos) } : {}),
    // 만들 때 묻지 않던 항목 — 일찍 만든 동아리가 나중에 채웁니다
    ...(body.category !== undefined && body.category ? { category: normalizeCategory(body.category) } : {}),
    ...(body.memberCount !== undefined
      ? { memberCount: normalizeCount(body.memberCount, { max: 2000, fallback: 0 }) || null }
      : {}),
    updatedAt: new Date(),
  }
  /*
    유튜브만 적어도 페이지가 차게 — 새 유튜브 주소를 저장하거나 「가져오기」
    를 누르면 채널에서 최근 영상 · 소개 · 프로필 사진을 가져와 **빈 칸만**
    채웁니다. 운영진이 적은 것은 덮지 않습니다. 못 읽으면 저장은 그대로.
  */
  const filled = []
  const youtubeNow = patch.youtube !== undefined ? patch.youtube : before.youtube || ''
  if (youtubeNow && (body.autofill === true || (patch.youtube && patch.youtube !== before.youtube))) {
    const ch = await readChannel(youtubeNow).catch(() => null)
    if (ch) {
      const videosNow = patch.videos !== undefined ? patch.videos : before.videos || []
      if (videosNow.length === 0 && ch.videos.length > 0) {
        patch.videos = normalizeVideos(ch.videos)
        filled.push(`영상 ${patch.videos.length}개`)
      }
      const introNow = patch.intro !== undefined ? patch.intro : before.intro || ''
      if (!introNow && ch.about) {
        patch.intro = normalizeText(ch.about, 1000)
        filled.push('소개')
      }
      const logoNow = patch.logoUrl !== undefined ? patch.logoUrl : before.logoUrl || ''
      if (!logoNow && ch.avatar) {
        try {
          const bytes = await readAvatar(ch.avatar)
          const kind = bytes ? sniff(bytes) : null
          if (bytes && kind) {
            patch.logoUrl = await putPoster(clubId, bytes, kind, FOLDERS.club)
            filled.push('로고')
          }
        } catch (error) {
          console.warn('[profile-save] 유튜브 프로필 사진을 못 옮겼습니다', error?.message || error)
        }
      }
    }
  }

  await ref.update(patch)

  const after = await ref.get()
  return { status: 200, json: { ok: true, club: serializeClub(clubId, after.data()), filled } }
}

/**
 * 입금 계좌를 서버에 적습니다.
 *
 * 왜 따로 둔 action 인가
 * ----------------------
 * `profile-save` 에 얹을 수도 있었지만, 계좌는 동아리 소개와 보는 사람이
 * 다릅니다 (소개는 누구나, 계좌는 그 공연을 예매하는 사람만). 길을 따로
 * 두면 소개를 내보내는 자리에 계좌가 딸려 나갈 일이 없습니다.
 *
 * 왜 서버인가
 * -----------
 * 전에는 이 값이 운영진 **기기에만** 있었습니다. 그래서 예매자 기기에는
 * 그 동아리의 계좌가 아예 없었고, 입금 안내는 늘 「아직 등록 전」 이었습니다.
 * 운영진이 폰을 바꾸면 그것마저 사라졌습니다.
 *
 * 동아리마다 하나입니다. 한 사람이 동아리를 둘 운영하면 계좌도 둘입니다 —
 * 기기에 한 벌만 두면 노을 공연 티켓값이 멜로딕 계좌로 들어옵니다.
 */
async function handleBankSave(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  // 읽는 것은 누구나지만 바꾸는 것은 운영진만입니다 — 돈이 들어오는 곳입니다
  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied

  const ref = db.collection(CLUBS_COLLECTION).doc(clubId)
  const snap = await ref.get()
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'club_not_found' } }

  // 「지워 주세요」 — 계좌를 내리면 예매도 못 열립니다. 그게 맞습니다.
  if (body.clear === true) {
    await ref.update({ bank: null, updatedAt: new Date() })
    return { status: 200, json: { ok: true, bank: null } }
  }

  const bank = normalizeBank(body)
  // 어디가 틀렸는지 말해 줍니다. 「저장 실패」 만 뜨면 운영진은 같은 값을
  // 다시 넣어 보는 수밖에 없습니다.
  if (!bank) {
    const field =
      !normalizeText(body.name, 20) ? 'name'
      : !normalizeText(body.holder, 30) ? 'holder'
      : 'account'
    return { status: 400, json: { ok: false, error: 'invalid_bank', field } }
  }

  await ref.update({ bank, updatedAt: new Date() })
  return { status: 200, json: { ok: true, bank } }
}

/* ───────────────────── 학교 딱지 ───────────────────── */

/**
 * 학교 메일로 코드 받기.
 *
 * `ac.kr` 메일함은 그 학교 사람만 엽니다. 자동으로 되는 인증은 이것 하나라
 * 이것만 둡니다 — 사람이 DM 을 읽어 줘야 하는 인증은 결국 아무도 못 합니다.
 *
 * 메일 설정이 없으면 코드를 화면으로 돌려줍니다. 로그인과 같은 방식입니다.
 */
async function handleVerifySchoolSend(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied

  const email = normalizeText(body.email, 120).toLowerCase()
  const match = email.match(MAIL_RE)
  // 학교 메일이 아니면 증명되는 게 없습니다
  if (!match || !isSchoolDomain(match[1])) {
    return { status: 400, json: { ok: false, error: 'not_a_school_mail' } }
  }
  const domain = baseDomain(match[1])

  const clubSnap = await db.collection(CLUBS_COLLECTION).doc(clubId).get()
  if (!clubSnap.exists) return { status: 404, json: { ok: false, error: 'club_not_found' } }
  const club = clubSnap.data() || {}
  if (club.verified === true) return { status: 409, json: { ok: false, error: 'already_verified' } }

  /**
   * 메일이 **이 동아리에 적힌 학교** 것인지 봅니다.
   *
   * 전에는 `ac.kr` 이기만 하면 됐습니다. 광운대학교 동아리가 다른 학교
   * 메일로 코드를 받아도 딱지가 붙었고, 딱지에는 학교 이름이 안 적히니
   * 보는 사람은 광운대학교가 확인해 준 줄 압니다.
   *
   * 학교를 안 적은 동아리는 학교 딱지를 달 수 없습니다. 무엇을
   * 인증하는지가 없습니다.
   */
  const school = normalizeText(club.university, 60)
  if (!school) return { status: 400, json: { ok: false, error: 'no_school' } }
  const fit = await checkSchoolMail(school, domain)
  if (fit.result === 'mismatch') {
    return {
      status: 400,
      json: { ok: false, error: 'school_mismatch', detail: { school, expected: fit.expected || [] } },
    }
  }
  // 표에 없는 학교인데 등록 기록도 못 읽었습니다. 맞는지 모르는 채로
  // 보내지 않습니다. 다시 하면 될 수 있는 일이라 그렇게 말합니다
  if (fit.result !== 'ok') {
    return { status: 503, json: { ok: false, error: 'school_check_failed', detail: { school } } }
  }

  const ref = db.collection(CLUB_VERIFY_COLLECTION).doc(safeId(clubId))
  const now = Date.now()
  const prev = await ref.get()
  if (prev.exists) {
    const sentAt = prev.data()?.sentAt ?? 0
    if (now - sentAt < RESEND_COOLDOWN_MS) {
      return {
        status: 429,
        json: { ok: false, error: 'cooldown', retryAfterSec: Math.ceil((RESEND_COOLDOWN_MS - (now - sentAt)) / 1000) },
      }
    }
  }

  const code = newCode()
  await ref.set({
    clubId,
    clubName: club.name || clubId,
    email,
    domain,
    codeHash: hashCode(email, code),
    sentAt: now,
    expiresAt: now + CODE_TTL_MS,
    attempts: 0,
    requestedBy: uid,
  })

  if (!mailConfigured()) {
    // 집에서는 코드를 돌려줘 화면을 이어 볼 수 있게 합니다. 올라간 곳에서는
    // 안 됩니다 — 코드를 받아 그대로 쓰면 아무 학교나 자기 것이 됩니다.
    if (canRevealCode()) {
      return { status: 200, json: { ok: true, delivered: false, devCode: code, domain } }
    }
    return { status: 503, json: { ok: false, error: 'email_not_configured' } }
  }
  try {
    await sendSchoolCode(email, code, club.name || clubId)
  } catch {
    return { status: 502, json: { ok: false, error: 'send_failed' } }
  }
  return { status: 200, json: { ok: true, delivered: true, domain } }
}

/** 코드를 맞춰 보고 딱지를 답니다 */
async function handleVerifySchoolCheck(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  const entered = normalizeText(body.code, 10)
  if (!clubId || !/^\d{6}$/.test(entered)) {
    return { status: 400, json: { ok: false, error: 'invalid_input' } }
  }

  const denied = await requireManager(db, clubId, uid)
  if (denied) return denied

  const ref = db.collection(CLUB_VERIFY_COLLECTION).doc(safeId(clubId))
  const snap = await ref.get()
  if (!snap.exists) return { status: 400, json: { ok: false, error: 'no_pending_code' } }
  const row = snap.data() || {}

  if ((row.expiresAt ?? 0) < Date.now()) {
    await ref.delete()
    return { status: 400, json: { ok: false, error: 'expired' } }
  }
  if ((row.attempts ?? 0) >= MAX_ATTEMPTS) {
    await ref.delete()
    return { status: 429, json: { ok: false, error: 'too_many_attempts' } }
  }

  // 길이가 같은 두 해시를 시간 일정하게 견줍니다
  const given = Buffer.from(hashCode(row.email, entered), 'hex')
  const want = Buffer.from(String(row.codeHash || ''), 'hex')
  const ok = given.length === want.length && crypto.timingSafeEqual(given, want)
  if (!ok) {
    await ref.update({ attempts: (row.attempts ?? 0) + 1 })
    return { status: 400, json: { ok: false, error: 'wrong_code' } }
  }

  await db.collection(CLUBS_COLLECTION).doc(clubId).update({
    verified: true,
    verifiedBy: 'school',
    verifiedDomain: row.domain || '',
    updatedAt: new Date(),
  })
  // 쓴 코드는 버리고, 어느 도메인으로 달렸는지만 남깁니다
  await ref.set({
    clubId,
    clubName: row.clubName || clubId,
    domain: row.domain || '',
    school: '',
    verifiedBy: uid,
    verifiedAt: Date.now(),
    state: 'done',
  })

  return { status: 200, json: { ok: true, verified: true, domain: row.domain || '' } }
}

/**
 * 밴디가 보는 인증 기록.
 *
 * 자동으로 다는 딱지라 사람이 승인할 것은 없습니다. 대신 **어긋난 것**이
 * 보여야 합니다 — 「광운대학교」 로 적어 놓고 다른 학교 메일로 인증한 경우.
 * 그건 이름 선점이거나 적은 학교가 틀린 것이고, 둘 다 사람이 봐야 압니다.
 */
async function handleAdminVerifications(db) {
  const [rows, clubs] = await Promise.all([
    db.collection(CLUB_VERIFY_COLLECTION).get(),
    db.collection(CLUBS_COLLECTION).get(),
  ])
  const byId = new Map(clubs.docs.map((d) => [d.id, d.data() || {}]))
  const list = rows.docs
    .map((d) => {
      const r = d.data() || {}
      const club = byId.get(r.clubId) || {}
      return {
        clubId: r.clubId || d.id,
        clubName: club.name || r.clubName || r.clubId || d.id,
        university: club.university || '',
        domain: r.domain || '',
        state: r.state === 'done' ? 'done' : 'pending',
        verifiedAt: r.verifiedAt ? new Date(r.verifiedAt).toISOString() : null,
      }
    })
    .sort((a, b) => String(b.verifiedAt || '').localeCompare(String(a.verifiedAt || '')))

  const unverified = clubs.docs
    .map((d) => ({ id: d.id, ...(d.data() || {}) }))
    .filter((c) => c.verified !== true)
    .map((c) => ({ clubId: c.id, clubName: c.name || c.id, university: c.university || '' }))

  return { status: 200, json: { ok: true, verifications: list, unverified } }
}

/* ─────────────────────────── 초대 ─────────────────────────── */

/**
 * 부원·운영진 초대 — **코드가 둘입니다.**
 *
 *   부원 코드    동아리에 하나, 바뀌지 않습니다. 단톡에 올려 두고 계속 씁니다.
 *   운영진 코드  부를 때마다 새로 만듭니다. 한 사람이 쓰면 버려지고,
 *                안 써도 이레 뒤에는 못 씁니다.
 *
 * 전에는 코드를 하나로 두고, 운영진으로 부를 때는 동아리 문서에 「다음에
 * 들어오는 사람은 운영진으로 받겠다」 를 적어 뒀습니다(`inviteRole`). 그러면
 * 그 표시가 켜진 동안 **누가 신청하든** 받는 화면이 운영진을 골라 둔 채로
 * 열렸습니다 — 단톡에 올라간 부원 코드를 보고 온 신입까지. 운영진으로 부른
 * 것은 한 사람인데 표시는 동아리 전체에 걸려 있었습니다.
 *
 * 그래서 「운영진으로」 를 코드에 묶습니다. 그 코드를 넣고 신청한 사람의
 * 신청에만 적히고(`invitedRole`), 쓴 코드는 그 자리에서 사라집니다.
 * 그 코드로 신청하면 승인 없이 그 자리에서 운영진입니다 (2027-01-01 결정).
 * 전에 거절했거나 내보낸 사람만 「들어온 신청」 을 거칩니다.
 *
 * 새 모음을 만들지 않고 동아리 문서에 칸으로 둡니다. 이 칸들은
 * `serializeClub` 이 내보내지 않으니 밖으로 나가지 않습니다.
 *
 * 읽기도 쓰기도 **그 동아리 운영진만** 합니다.
 *
 *   { clubId }                  지금 상태를 읽습니다
 *   { clubId, role: 'manager' } 살아 있는 운영진 코드가 없으면 하나 만듭니다
 *   { clubId, renew: true }     있던 것을 버리고 새로 만듭니다
 *   { clubId, revoke: true }    버립니다
 *   { clubId, renewMember: true } 부원 코드를 새로 만듭니다 (전에 보낸 링크는 못 씁니다)
 */
async function handleInvite(db, body, uid) {
  const clubId = normalizeText(body.clubId, 80)
  if (!clubId) return { status: 400, json: { ok: false, error: 'club_id_required' } }

  const mine = await readMember(db, clubId, uid)
  if (!mine || mine.role !== 'manager') {
    return { status: 403, json: { ok: false, error: 'not_manager' } }
  }

  const clubRef = db.collection(CLUBS_COLLECTION).doc(clubId)
  const snap = await clubRef.get()
  // 없는 문서에 적으면 이름도 없는 동아리가 목록에 생깁니다 — 없다고 말하는 쪽이 맞습니다
  if (!snap.exists) return { status: 404, json: { ok: false, error: 'club_not_found' } }
  const club = snap.data() || {}

  /*
    부원 코드는 동아리 문서에 적힌 값입니다. 칸이 생기기 전에 만든 동아리에는
    비어 있어서, 초대 시트를 여는 김에 예전 계산값으로 채웁니다.

    `renewMember` 를 보내면 새 코드로 바꿉니다. 코드가 맞으면 승인 없이 부원이
    되므로, 엉뚱한 곳에 퍼진 코드는 죽일 수 있어야 합니다. 전에 보낸 링크는
    그때부터 통하지 않습니다.
  */
  let code = memberCodeOf(clubId, club, mine.clubName || clubId)
  if (body.renewMember === true) {
    code = makeMemberCode(clubId, club.name || mine.clubName || clubId)
    await clubRef.update({ joinCode: code, joinCodeRenewedAt: Date.now(), joinCodeRenewedBy: uid })
  } else if (normalizeCode(club.joinCode) !== code) {
    await clubRef.update({ joinCode: code })
  }

  let live = liveManagerInvite(club)
  const answer = () => ({
    status: 200,
    json: {
      ok: true,
      code,
      managerCode: live?.code ?? '',
      managerCodeExpiresAt: live ? new Date(live.expiresAt).toISOString() : null,
    },
  })

  if (body.revoke === true) {
    if (live) await clubRef.update({ managerInviteCode: '', managerInviteExpiresAt: 0 })
    live = null
    return answer()
  }

  const wantsManager = body.role === 'manager' || body.renew === true
  if (!wantsManager) return answer()
  if (live && body.renew !== true) return answer()

  // 자리가 이미 찼으면 코드를 줘도 받지 못합니다. 받을 때 말하는 대신 지금 말합니다
  const managers = (await listMembers(db, clubId)).filter((r) => r.role === 'manager')
  if (managers.length >= MANAGER_LIMIT) {
    return { status: 409, json: { ok: false, error: 'manager_limit', limit: MANAGER_LIMIT } }
  }

  live = { code: makeManagerCode(), expiresAt: Date.now() + MANAGER_CODE_TTL_MS }
  // updatedAt 은 건드리지 않습니다. 동아리를 고친 게 아니라 부를 사람을 정한 것입니다.
  // 옛 표시(`inviteRole`)는 여기서 지웁니다 — 이제 아무도 읽지 않습니다
  await clubRef.update({
    managerInviteCode: live.code,
    managerInviteExpiresAt: live.expiresAt,
    managerInviteBy: uid,
    inviteRole: '',
  })
  return answer()
}

/**
 * 받은 코드가 어느 동아리 것인지.
 *
 * 초대 글은 「참여 코드를 넣고 신청해 주세요」 라고 하는데, 넣어도 아무
 * 동아리도 안 나왔습니다. 동아리 목록에는 코드가 없고(없어야 합니다 —
 * 목록은 누구에게나 나갑니다), 코드로 찾는 길이 서버에 없었습니다.
 *
 * 운영진 코드를 먼저 봅니다. 맞으면 그렇다고 알려 줍니다 — 받은 사람이
 * 「운영진으로 부른 게 맞구나」 를 확인하고 신청합니다. 코드는 여기서
 * 버리지 않습니다. 버리는 것은 신청할 때입니다(`create`).
 *
 * 로그인한 사람만 부르고, 횟수를 셉니다. 운영진 코드를 찍어 보는 길입니다.
 */
async function handleFindCode(db, body) {
  const code = normalizeCode(body.code)
  if (code.length < 5) return { status: 400, json: { ok: false, error: 'invalid_code' } }

  const clubs = db.collection(CLUBS_COLLECTION)
  const out = (id, data, role) => ({
    status: 200,
    json: {
      ok: true,
      role,
      club: { id, name: data.name || id, university: data.university || '', logoUrl: data.logoUrl || '' },
    },
  })

  const asManager = await clubs.where('managerInviteCode', '==', code).limit(1).get()
  if (!asManager.empty) {
    const doc = asManager.docs[0]
    const data = doc.data() || {}
    // 날짜가 지난 코드는 「없는 코드」 가 아니라 「지난 코드」 라고 말해 줍니다
    if (!liveManagerInvite(data)) return { status: 410, json: { ok: false, error: 'code_expired' } }
    return out(doc.id, data, 'manager')
  }

  const asMember = await clubs.where('joinCode', '==', code).limit(1).get()
  if (!asMember.empty) return out(asMember.docs[0].id, asMember.docs[0].data() || {}, 'member')

  /*
    부원 코드 칸이 생기기 전에 만든 동아리는 위에서 안 잡힙니다. 한 번 훑어
    맞는 곳을 찾고, 훑는 김에 빈 칸을 채웁니다 — 다음부터는 위에서 잡힙니다.
    동아리가 수백 곳을 넘으면 이 훑기는 걷어 내야 합니다. 그때는 칸이 다
    채워져 있을 것입니다.
  */
  const all = await clubs.limit(500).get()
  let found = null
  for (const doc of all.docs) {
    const data = doc.data() || {}
    if (data.joinCode) continue
    const mineCode = joinCodeFor(doc.id, data.name || doc.id)
    await clubs.doc(doc.id).update({ joinCode: mineCode })
    if (!found && mineCode === code) found = out(doc.id, data, 'member')
  }
  return found ?? { status: 404, json: { ok: false, error: 'code_not_found' } }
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

  /**
   * 값이 드는 길에는 한 시간에 몇 번인지 셉니다.
   *
   * `verify-school-send` 가 특히 그렇습니다 — 아무나 가입해서 동아리를
   * 등록하면, 그 뒤로는 **우리 서버가 남의 ac.kr 주소로 메일을 보내는
   * 도구**가 됩니다. 동아리마다 60초 간격을 두긴 했지만 동아리는 얼마든지
   * 만들 수 있으니, 사람(IP)을 기준으로 한 번 더 셉니다.
   *
   * 쪽지를 맞춘 뒤에 셉니다. 쪽지가 없으면 위에서 이미 돌아갔고, 메일을
   * 보내려는 사람은 어차피 가입한 사람이라 거기서는 걸러지지 않습니다.
   */
  if (COSTLY_ACTIONS.has(action)) {
    const ip = getClientIp(req)
    const limit = RATE_LIMITS[action] ?? RATE_LIMITS.default
    const gate = await checkRateLimit(`clubJoins_${action}`, ip, limit)
    if (!gate.allowed) {
      return res.status(429).json({ ok: false, error: 'too_many_requests' })
    }
    await recordRateLimitFailure(`clubJoins_${action}`, ip, limit)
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
      case 'claim':
        result = await handleClaim(db, body, uid)
        break
      case 'create':
        result = await handleCreate(db, body, uid)
        break
      case 'profile':
        result = await handleProfile(db, body, uid)
        break
      case 'club-image':
        result = await handleClubImage(db, body, uid)
        break
      case 'profile-save':
        result = await handleProfileSave(db, body, uid)
        break
      case 'bank-save':
        result = await handleBankSave(db, body, uid)
        break
      case 'me':
        result = { status: 200, json: { ok: true, user: await readUser(db, uid) } }
        break
      case 'me-image':
        result = await handleMeImage(db, body, uid)
        break
      case 'me-save':
        // 실명 · 연락처는 예매자 확인에 쓰입니다 — 비우는 것은 되고, 「이름 없음」 · 010-0000-0000 은 안 됩니다
        if (String(body.realName || '').trim() && !looksLikeRealName(body.realName)) {
          result = { status: 400, json: { ok: false, error: 'invalid_real_name' } }
        } else if (String(body.phone || '').trim() && !looksLikeRealPhone(body.phone)) {
          result = { status: 400, json: { ok: false, error: 'invalid_phone' } }
        } else if (body.birthDate !== undefined && birthDateProblem(body.birthDate)) {
          result = { status: 400, json: { ok: false, error: 'invalid_birth_date', reason: birthDateProblem(body.birthDate) } }
        } else {
          result = { status: 200, json: { ok: true, user: await saveUser(db, uid, body) } }
        }
        break
      case 'me-verify-email':
        result = await verifyMyEmail(db, uid, body)
        break
      case 'me-send-phone-code':
        result = await sendMyPhoneCode(db, req, body)
        break
      case 'me-verify-phone':
        result = await verifyMyPhone(db, uid, body)
        break
      case 'verify-school-send':
        result = await handleVerifySchoolSend(db, body, uid)
        break
      case 'verify-school-check':
        result = await handleVerifySchoolCheck(db, body, uid)
        break
      case 'mine':
        result = await handleMine(db, body, uid)
        break
      case 'follow':
        result = await handleFollow(db, body, uid)
        break
      case 'unfollow':
        result = await handleUnfollow(db, body, uid)
        break
      case 'following':
        result = await handleFollowing(db, body, uid)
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
      case 'peer-clubs':
        result = await handlePeerClubs(db, uid)
        break
      case 'find-code':
        result = await handleFindCode(db, body)
        break
      case 'invite':
        result = await handleInvite(db, body, uid)
        break
      case 'set-role':
        result = await handleSetRole(db, body, uid)
        break
      case 'remove-member':
        result = await handleRemoveMember(db, body, uid)
        break
      case 'push-token':
        result = await handlePushToken(db, body, uid)
        break
      case 'notice-read':
        result = await handleNoticeRead(db, body, uid)
        break
      case 'set-title':
        result = await handleSetTitle(db, body, uid)
        break
      case 'hand-over-and-leave':
        result = await handleHandOverAndLeave(db, body, uid)
        break
      case 'leave':
        result = await handleLeave(db, body, uid)
        break
      case 'leave-preview':
        result = await handleLeavePreview(db, body, uid)
        break
      case 'delete-account-preview':
        result = await handleDeleteAccountPreview(db, body, uid)
        break
      case 'delete-account':
        result = await handleDeleteAccount(db, body, uid)
        break
      case 'admin-verifications':
        result = await handleAdminVerifications(db)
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
