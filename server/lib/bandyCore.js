/**
 * BANDY 플랫폼 레이어 공통 유틸
 *
 * 단일 공연 운영(guests_v2 · performanceData)과 분리된,
 * 다중 동아리 · 다중 행사 · 교류 · 현장 프로필 도메인을 다룹니다.
 */

import crypto from 'crypto'
import { runPlanOrNull } from './runPlan.js'
import { shopOf, encoreOf } from './showExtras.js'

export const CLUBS_COLLECTION = 'clubs'
/**
 * 집계 — 모음 전체를 읽지 않고도 답할 수 있는 것들을 적어 둡니다.
 *
 * 학교 목록이 첫 손님입니다. 전에는 동아리 문서를 전부 읽어 university 를
 * 모아야 했고, 그래서 목록을 거르든 말든 전체 읽기가 따라왔습니다.
 */
export const META_COLLECTION = 'meta'
export const CLUB_INDEX_DOC = 'clubIndex'

/**
 * 새 동아리의 학교를 집계에 한 줄 보탭니다.
 *
 * 등록하는 쪽에서 부릅니다. 실패해도 등록을 막지 않습니다 — 집계가
 * 비면 목록 쪽이 받아 온 범위에서 뽑아 답합니다.
 */
export async function rememberUniversity(db, university) {
  const name = typeof university === 'string' ? university.trim().slice(0, 60) : ''
  if (!name) return
  /*
    전에는 FieldValue.arrayUnion 을 썼습니다. 그건 파이어스토어만 아는
    물건이라, 데이터베이스를 바꾸면 여기만 조용히 안 됩니다. 읽고 더해서
    적습니다 — 집계라 둘이 동시에 들어와 하나 빠져도 괜찮습니다.
  */
  try {
    const ref = db.collection(META_COLLECTION).doc(CLUB_INDEX_DOC)
    const snap = await ref.get()
    const before = (snap.exists && snap.data()?.universities) || []
    if (Array.isArray(before) && before.includes(name)) return
    const next = Array.isArray(before) ? [...before, name] : [name]
    await ref.set({ universities: next }, { merge: true })
  } catch {
    /* 집계는 거들기만 합니다 */
  }
}
export const CLUB_EVENTS_COLLECTION = 'clubEvents'
export const CLUB_CONNECTIONS_COLLECTION = 'clubConnections'
export const EVENT_RESERVATIONS_COLLECTION = 'eventReservations'
export const PROFILE_CARDS_COLLECTION = 'profileCards'
export const PROFILE_EXCHANGES_COLLECTION = 'profileExchanges'
/**
 * 그 공연에 서는 사람 — **공연진**.
 *
 * 운영진과 다릅니다. 공연진은 공연이 몇 시에 어디서 열리고 무슨 곡을
 * 하는지 봐야 하지만, 예매자 명단·입금 확인·정산에는 들어갈 일이 없습니다.
 * 그래서 부원 문서의 role 을 올리는 대신 공연마다 따로 적습니다 —
 * 공연 하나에 서려고 운영진이 되면 그 권한이 공연이 끝나도 남습니다.
 */
export const EVENT_CREW_COLLECTION = 'eventCrew'

/** 분야 — 탐색 필터와 동아리·행사 분류의 단일 소스 */
export const CLUB_CATEGORIES = [
  { id: 'band', label: '밴드' },
  { id: 'dance', label: '댄스' },
  { id: 'acappella', label: '아카펠라' },
  { id: 'theater', label: '연극·뮤지컬' },
  { id: 'film', label: '영화·영상' },
  { id: 'art', label: '미술·디자인' },
  { id: 'photo', label: '사진' },
  { id: 'it', label: 'IT·개발' },
  { id: 'etc', label: '기타' },
]

const CATEGORY_IDS = new Set(CLUB_CATEGORIES.map((c) => c.id))

export function normalizeCategory(value) {
  const id = String(value || '').trim()
  return CATEGORY_IDS.has(id) ? id : 'etc'
}

export function normalizeText(value, maxLength = 200) {
  if (value === null || value === undefined) return ''
  return String(value).trim().slice(0, maxLength)
}

/**
 * 동아리 입금 계좌 — 동아리 문서의 `bank` 칸.
 *
 * **셋이 다 있어야 하나로 봅니다.** 은행만 적힌 계좌로는 돈을 못 보내는데,
 * 반쯤 적힌 값을 들여보내면 예매 화면에 「국민 — —」 이 뜨고 예매자는
 * 그게 고장인지 자기가 잘못 본 것인지 모릅니다. 모자라면 없는 것입니다.
 *
 * 계좌번호는 **숫자와 붙임표만** 받습니다. 「계좌는 디엠으로」 같은 말이
 * 번호 자리에 들어오면 복사 버튼이 그 말을 복사해 주게 됩니다. 그리고
 * 숫자가 여섯 자도 안 되는 것은 계좌번호가 아닙니다.
 */
const BANK_ACCOUNT_RE = /^[0-9][0-9-]*$/

export function normalizeBank(value) {
  if (!value || typeof value !== 'object') return null
  const name = normalizeText(value.name, 20)
  // 띄어쓰기는 떼 줍니다 — 통장에 적힌 대로 옮기다 보면 섞여 들어옵니다
  const account = normalizeText(value.account, 40).replace(/\s+/g, '')
  const holder = normalizeText(value.holder, 30)
  if (!name || !holder) return null
  if (account.length > 30 || !BANK_ACCOUNT_RE.test(account)) return null
  if (account.replace(/-/g, '').length < 6) return null
  return { name, account, holder }
}

export function normalizeTags(value, maxCount = 6) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const tags = []
  for (const raw of value) {
    const tag = normalizeText(raw, 20)
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    tags.push(tag)
    if (tags.length >= maxCount) break
  }
  return tags
}

export function normalizeBool(value) {
  return value === true
}

export function normalizeCount(value, { min = 0, max = 100000, fallback = 0 } = {}) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(n)))
}

/** 한글 포함 식별자를 안전한 문서 ID로 (Firestore 문서 ID 제약 회피) */
export function slugify(value, fallbackPrefix = 'id') {
  const base = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  if (base) return base
  return `${fallbackPrefix}-${crypto.randomBytes(4).toString('hex')}`
}

export function randomId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`
}

/** 현장 프로필 카드 공유 코드 — URL에 노출되므로 혼동되는 글자 제외 */
const SHARE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateShareCode(length = 8) {
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i += 1) {
    out += SHARE_CODE_ALPHABET[bytes[i] % SHARE_CODE_ALPHABET.length]
  }
  return out
}

/** 동아리 운영진 코드 — 평문은 저장하지 않고 해시만 보관 */
/**
 * 밖에 보여 줄 사람 표 — 계정 id 를 그대로 내보내지 않습니다.
 *
 * 이메일로 가입한 사람의 계정 id 는 `email:<주소>` 입니다. 방명록처럼
 * 로그인 없이 읽는 목록에 그대로 실으면 주소가 새어 나갑니다. 차단은
 * 「같은 사람인가」 만 알면 되니, 서버만 아는 비밀로 섞은 값이면 됩니다.
 */
/**
 * 카카오가 이름을 안 줄 때 붙는 기본 닉네임인가 — 사람 이름이 아닙니다.
 * 띄어쓰기는 보지 않습니다(「밴디사용자」 도 같은 것).
 */
export function isDefaultName(name) {
  return String(name || '').replace(/\s/g, '') === '밴디사용자'
}

/*
  예매자 이름이 사람 이름처럼 보이는가.

  운영진은 이 이름으로 입금자를 찾고 입구에서 사람을 확인합니다. 「y」
  「이름 없음」 같은 예매가 들어오면 누구인지 알 길이 없습니다. 막는 것:
  - 한 글자 (y, 김)
  - 자리만 채우는 말 (이름 없음, 없음, 익명, 실명, test …)
  - 자음 · 모음만 (ㅇㅇ, ㅋㅋ)
  - 숫자 · 기호가 섞인 것
  한글 · 영문과 띄어쓰기, 가운뎃점 · 하이픈 · 아포스트로피는 됩니다
  (외국인 이름 「Kim Min-ji」 「O'Neil」). 화면(tickets/reservations.ts)과
  같은 규칙입니다.
*/
const NOT_NAMES = new Set(['밴디사용자', '이름없음', '이름미입력', '이름', '실명', '없음', '미입력', '익명', '무명', '모름', '비공개', '닉네임', '테스트', '관객', '예매자', '아무개', 'test', 'name', 'none', 'unknown', 'asdf', 'qwer'])

export function looksLikeRealName(name) {
  const raw = String(name || '').trim()
  if (!raw || raw.length > 30) return false
  const compact = raw.replace(/\s/g, '').toLowerCase()
  if (NOT_NAMES.has(compact)) return false
  if (/^[ㄱ-ㅎㅏ-ㅣ]+$/.test(compact)) return false
  if (!/^[가-힣a-zA-Z][가-힣a-zA-Z .·'-]*$/.test(raw)) return false
  return compact.replace(/[.·'-]/g, '').length >= 2
}

/* 휴대폰 번호처럼 보이는가 — 010-0000-0000 · 010-1111-1111 · 010-1234-5678 같은 자리 채우기는 막습니다 */
export function looksLikeRealPhone(phone) {
  const d = String(phone || '').replace(/\D/g, '')
  if (!/^01[016789]\d{7,8}$/.test(d)) return false
  const rest = d.slice(3)
  return !/^(\d)\1+$/.test(rest) && !['12345678', '1234567', '87654321'].includes(rest)
}

export function publicIdOf(userId) {
  if (!userId) return ''
  return 'u_' + crypto.createHmac('sha256', hashSecret()).update(`public-id:${userId}`).digest('hex').slice(0, 20)
}

function hashSecret() {
  return process.env.ADMIN_TOKEN_SECRET || process.env.ADMIN_LOGIN_CODE || 'bandy-dev'
}

export function hashManageCode(clubId, code) {
  return crypto
    .createHmac('sha256', hashSecret())
    .update(`${clubId}:${String(code).trim().toUpperCase()}`)
    .digest('hex')
}

export function verifyManageCode(clubId, code, storedHash) {
  if (!code || !storedHash) return false
  const candidate = hashManageCode(clubId, code)
  const a = Buffer.from(candidate)
  const b = Buffer.from(String(storedHash))
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export function generateManageCode() {
  return generateShareCode(6)
}

/** Firestore Timestamp · Date · number 를 모두 밀리초로 */
export function toMillis(value) {
  if (!value) return null
  if (typeof value === 'number') return value
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (value instanceof Date) return value.getTime()
  const parsed = Date.parse(String(value))
  return Number.isNaN(parsed) ? null : parsed
}

/** 공개 동아리 프로필 — manageCodeHash 등 비공개 필드 제외 */
export function serializeClub(id, data = {}) {
  return {
    id,
    name: data.name || '',
    university: data.university || '',
    category: normalizeCategory(data.category),
    tagline: data.tagline || '',
    intro: data.intro || '',
    tags: Array.isArray(data.tags) ? data.tags : [],
    memberCount: data.memberCount ?? null,
    foundedYear: data.foundedYear ?? null,
    emblem: data.emblem || '',
    // 대표 영상. 유튜브 id 와 제목만 들고 있습니다 — 썸네일 주소는 화면이 짓습니다
    videos: Array.isArray(data.videos) ? data.videos.slice(0, 6) : [],
    // 올린 사진. 없으면 빈 값이고, 화면은 이름 첫 글자를 그립니다
    logoUrl: data.logoUrl || '',
    coverUrl: data.coverUrl || '',
    accent: data.accent || '',
    instagram: data.instagram || '',
    youtube: data.youtube || '',
    contactEmail: data.contactEmail || '',
    openToExchange: data.openToExchange !== false,
    /**
     * 딱지 — 학교 메일로 인증한 동아리인지.
     *
     * 없다고 못 쓰는 건 아닙니다. 학교가 없는 밴드(직장인·연합·지역)는
     * 인증할 길이 없는데, 그걸로 막으면 그 동아리들은 들어올 자리가
     * 없어집니다. 보는 사람에게 말해 주는 값이지 열쇠가 아닙니다.
     */
    verified: data.verified === true,
    verifiedDomain: data.verifiedDomain || '',
    connectionCount: normalizeCount(data.connectionCount),
    eventCount: normalizeCount(data.eventCount),
    isHostClub: data.isHostClub === true,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  }
}

function coHostsOf(value) {
  if (!Array.isArray(value)) return []
  return value
    .filter((c) => c && typeof c.clubName === 'string' && c.clubName)
    .map((c) => ({ clubId: typeof c.clubId === 'string' ? c.clubId : '', clubName: c.clubName }))
}

export function serializeClubEvent(id, data = {}) {
  const capacity = normalizeCount(data.capacity, { fallback: 0 })
  const reservedCount = normalizeCount(data.reservedCount, { fallback: 0 })
  return {
    id,
    clubId: data.clubId || '',
    clubName: data.clubName || '',
    /**
     * 함께 여는 동아리 — 연합 공연. 밴디에 등록된 동아리면 `clubId` 가 있고,
     * 이름만 적은 곳은 비어 있습니다. 운영 권한과 입금 계좌는 `clubId` 의
     * 동아리 하나에만 있습니다.
     */
    coHosts: coHostsOf(data.coHosts),
    university: data.university || '',
    title: data.title || '',
    category: normalizeCategory(data.category),
    description: data.description || '',
    /** 셋리스트 — 한 줄에 한 곡. 공연 소개(`description`)와 따로 둡니다 */
    setlist: data.setlist || '',
    startsAt: toMillis(data.startsAt),
    doorsAt: data.doorsAt || '',
    venueName: data.venueName || '',
    venueAddress: data.venueAddress || '',
    /** 공연장 좌표. 모르면 `null` 이고, 지도는 그 공연에 핀을 안 꽂습니다 */
    venueLat: coordOrNull(data.venueLat),
    venueLng: coordOrNull(data.venueLng),
    /** 이름과 주소가 함께 맞은 카카오 장소 번호. 없으면 빈 값이고, 길찾기는 좌표나 주소로 갑니다 */
    venuePlaceId: typeof data.venuePlaceId === 'string' ? data.venuePlaceId : '',
    /** 그 장소의 등록된 이름 — 공연장 이름을 줄여 적었을 때 다른 지도 앱이 찾을 말 */
    venuePlaceName: typeof data.venuePlaceName === 'string' ? data.venuePlaceName : '',
    /** 정확한 좌표를 못 구했을 때의 대략 위치. 지도 탭의 핀에만 씁니다 */
    aroundLat: coordOrNull(data.aroundLat),
    aroundLng: coordOrNull(data.aroundLng),
    price: normalizeCount(data.price, { fallback: 0 }),
    capacity,
    reservedCount,
    seatsLeft: capacity > 0 ? Math.max(0, capacity - reservedCount) : null,
    poster: data.poster || '',
    accent: data.accent || '',
    tags: Array.isArray(data.tags) ? data.tags : [],
    /** 당일 허브(티켓·셋리스트·채팅·방명록) 경로 — 연결된 행사만 보유 */
    hubPath: data.hubPath || '',
    status: data.status === 'closed' ? 'closed' : 'upcoming',
    stage: normalizeStage(data.stage),
    /** 공연 당일 타임라인의 재료 — 서는 팀과 조건. 안 짰으면 `null` */
    runPlan: runPlanOrNull(data.runPlan),
    /** 굿즈 · 음료 — 동아리가 공연마다 등록합니다. 없으면 빈 배열 */
    shop: shopOf(data.shop),
    /** 앵콜 곡 투표 — 켜 두면 입장한 티켓에서 고릅니다 */
    encore: encoreOf(data.encore, data.setlist),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  }
}

/** 공연진 한 줄 — 공연 하나 · 사람 하나 */
export function crewDocId(eventId, userId) {
  return `${eventId}__${userId}`
}

export function serializeCrew(id, data = {}) {
  return {
    id,
    eventId: data.eventId || '',
    clubId: data.clubId || '',
    userId: data.userId || '',
    name: data.name || '',
    initial: data.initial || '',
    /** 무엇으로 서는지 — 「보컬」 「드럼」 처럼. 비어 있을 수 있습니다 */
    part: data.part || '',
    createdAt: toMillis(data.createdAt),
  }
}

function coordOrNull(v) {
  const n = typeof v === 'number' ? v : Number.NaN
  return Number.isFinite(n) && n !== 0 ? n : null
}

/**
 * 공연진이 보는 공연 — **보는 것만** 담습니다.
 *
 * `serializeClubEvent` 를 그대로 주면 예매 수(reservedCount)까지 넘어갑니다.
 * 공연진에게 필요한 것은 언제 · 어디서 · 무슨 곡인지입니다. 몇 장 팔렸는지는
 * 운영진이 보는 숫자라 여기서 뺍니다.
 */
export function serializeCrewShow(id, data = {}) {
  return {
    id,
    clubId: data.clubId || '',
    clubName: data.clubName || '',
    title: data.title || '',
    startsAt: toMillis(data.startsAt),
    doorsAt: data.doorsAt || '',
    venueName: data.venueName || '',
    venueAddress: data.venueAddress || '',
    /** 공연장 좌표. 모르면 `null` 이고, 지도는 그 공연에 핀을 안 꽂습니다 */
    venueLat: coordOrNull(data.venueLat),
    venueLng: coordOrNull(data.venueLng),
    /** 이름과 주소가 함께 맞은 카카오 장소 번호. 없으면 빈 값이고, 길찾기는 좌표나 주소로 갑니다 */
    venuePlaceId: typeof data.venuePlaceId === 'string' ? data.venuePlaceId : '',
    /** 그 장소의 등록된 이름 — 공연장 이름을 줄여 적었을 때 다른 지도 앱이 찾을 말 */
    venuePlaceName: typeof data.venuePlaceName === 'string' ? data.venuePlaceName : '',
    /** 정확한 좌표를 못 구했을 때의 대략 위치. 지도 탭의 핀에만 씁니다 */
    aroundLat: coordOrNull(data.aroundLat),
    aroundLng: coordOrNull(data.aroundLng),
    /** 공연 소개 */
    description: data.description || '',
    /** 셋리스트 — 한 줄에 한 곡 */
    setlist: data.setlist || '',
    poster: data.poster || '',
    stage: normalizeStage(data.stage),
  }
}

export function serializeConnection(id, data = {}) {
  return {
    id,
    fromClubId: data.fromClubId || '',
    fromClubName: data.fromClubName || '',
    toClubId: data.toClubId || '',
    toClubName: data.toClubName || '',
    status: data.status === 'accepted' || data.status === 'declined' ? data.status : 'pending',
    message: data.message || '',
    requesterName: data.requesterName || '',
    requesterContact: data.requesterContact || '',
    /** 신청하며 적은 「같이 한 공연」 — 없으면 `null`. 적은 쪽의 말이고, 받는 쪽이 보고 수락합니다 */
    sharedShow: data.sharedShowTitle
      ? { title: String(data.sharedShowTitle), when: String(data.sharedShowWhen || '') }
      : null,
    createdAt: toMillis(data.createdAt),
    respondedAt: toMillis(data.respondedAt),
  }
}

/** 예약 — 전화번호는 관리자/본인 조회에만 쓰이므로 기본 마스킹 */
export function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (digits.length < 7) return digits ? '***' : ''
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`
}

/**
 * 공연이 지금 어디쯤인지. 운영진이 고르는 네 단계만 적습니다.
 *
 * 「당일」 과 「정산」 은 여기 없습니다 — 그 둘은 공연 날짜에서 나오는
 * 것이라 화면이 시계를 보고 정합니다. 시계가 정하는 것을 적어 두면
 * 날짜가 지나도 「예매 중」 인 공연이 생깁니다.
 */
export const EVENT_STAGES = ['draft', 'gathering', 'selling', 'closed']

/**
 * 적힌 적 없는 공연은 「예매 중」 으로 봅니다.
 *
 * 단계를 서버에 두기 전에 올라간 공연들입니다. 그것들을 「초안」 으로
 * 보면 이미 팔고 있던 공연이 어느 날 갑자기 아무에게도 안 보입니다.
 */
export function normalizeStage(value, fallback = 'selling') {
  return EVENT_STAGES.includes(value) ? value : fallback
}

/**
 * 티켓 한 장이 예매부터 입장까지 어디쯤인지.
 *
 * `refunded` 는 **취소한 예매 중에서 돈을 돌려준 것**입니다. 밴디가 돈을
 * 보내지는 않습니다(계좌이체라서) — 운영진이 통장에서 보내고 여기 표시만
 * 합니다. 그래도 적어 두는 까닭은, 예매자 화면이 「운영진이 확인한 뒤
 * 돌려줍니다」 라고 약속해 놓고 돌려받았는지를 볼 자리가 없었기 때문입니다.
 */
export const PAY_STATES = ['waiting', 'reported', 'confirmed', 'entered', 'cancelled', 'refunded']

/**
 * 적힌 적 없는 예매는 옛 status 칸에서 읽어 옵니다.
 *
 * 두 칸이 따로 놀면 한쪽은 「입장함」, 다른 쪽은 「입금 전」 이 됩니다.
 * 적는 쪽에서 늘 같이 적고, 읽는 쪽에서는 payState 를 참으로 봅니다.
 */
export function normalizePayState(value, status) {
  if (PAY_STATES.includes(value)) return value
  if (status === 'attended') return 'entered'
  if (status === 'cancelled') return 'cancelled'
  return 'waiting'
}

/** payState 에서 옛 status 를 뽑습니다 — 두 칸이 어긋나지 않게 */
export function statusForPayState(payState) {
  if (payState === 'entered') return 'attended'
  // 환불은 취소한 예매에서만 갑니다 — 옛 칸에서는 둘이 같은 취소입니다
  if (payState === 'cancelled' || payState === 'refunded') return 'cancelled'
  return 'reserved'
}

const AUTO_PAY_STATES = [
  'pending',
  'paid',
  'conflict',
  'failed',
  'name_unfit',
  'amount_mismatch',
  'wrong_account',
  'paid_after_cancel',
]

/**
 * 예매에 담은 굿즈 · 음료 — 예매할 때 공연의 판매 목록에서 값을 베껴 둡니다.
 * 나중에 운영진이 값을 바꿔도 이미 낸(낼) 금액은 그대로여야 합니다.
 */
export function addonsOf(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((a) => a && typeof a === 'object' && typeof a.name === 'string')
    .map((a) => ({
      id: String(a.id || ''),
      name: String(a.name).slice(0, 40),
      price: normalizeCount(a.price, { max: 1000000, fallback: 0 }),
      qty: normalizeCount(a.qty, { min: 1, max: 10, fallback: 1 }),
    }))
    .slice(0, 30)
}

/**
 * 아직 값을 안 낸 추가 굿즈 · 음료의 합 (`dueAddons`).
 *
 * 입금이 확인된 예매에 나중에 담은 것입니다. 티켓의 입금 상태는 그대로 두고
 * 이 값만 따로 받습니다 — 운영진이 「추가 입금 확인」 을 누르면 비워집니다.
 */
export function addonDueOf(reservation = {}) {
  return addonsOf(reservation.dueAddons).reduce((sum, a) => sum + a.price * a.qty, 0)
}

/**
 * 이 예매로 보낼 돈 — 티켓 값 × 매수 + 담은 굿즈 · 음료.
 *
 * 금액을 세는 자리(입금 안내 문자, 자동 확인, 정산)가 각자 「값 × 매수」 만
 * 하면 굿즈를 담은 예매의 금액이 어긋납니다. 여기 한 군데서 셉니다.
 */
export function amountOf(price, reservation = {}) {
  const unit = normalizeCount(price, { max: 1000000, fallback: 0 })
  const headcount = normalizeCount(reservation.headcount, { min: 1, max: 20, fallback: 1 })
  return unit * headcount + normalizeCount(reservation.addonTotal, { max: 100000000, fallback: 0 })
}

export function serializeReservation(id, data = {}, { includePhone = false, includeRefund = false } = {}) {
  return {
    id,
    /**
     * 입장 코드 — 티켓의 QR 에 들어가는 값.
     *
     * 문서 이름(`id`)에는 연락처가 들어 있어서 QR 에 넣을 수 없습니다.
     * 찍으면 누구든 읽습니다. 이 코드는 뜻이 없고, 입구에서 예매를 찾는
     * 데에만 씁니다.
     *
     * 코드가 생기기 전에 들어온 예매에는 없습니다 — 그런 티켓은 이름으로
     * 찾아 들여보냅니다.
     */
    entryCode: data.entryCode || '',
    eventId: data.eventId || '',
    eventTitle: data.eventTitle || '',
    clubId: data.clubId || '',
    clubName: data.clubName || '',
    name: data.name || '',
    phone: includePhone ? data.phone || '' : maskPhone(data.phone),
    /** 밴디 밖에서 받아 운영진이 넣은 예매 — 전화번호 대신 뒷자리만 있습니다 (운영진 명단에만 나갑니다) */
    external: data.external === true,
    phoneTail: includePhone ? data.phoneTail || '' : '',
    headcount: normalizeCount(data.headcount, { min: 1, max: 20, fallback: 1 }),
    /** 함께 산 굿즈 · 음료와 그 합계 — 티켓 값과 더해 보낼 금액이 됩니다 */
    addons: addonsOf(data.addons),
    addonTotal: normalizeCount(data.addonTotal, { max: 100000000, fallback: 0 }),
    /** 입금 확인 뒤에 더 담아 아직 값을 안 낸 것과 그 합계 (addonTotal 안에 들어 있습니다) */
    dueAddons: addonsOf(data.dueAddons),
    addonDue: addonDueOf(data),
    /** 교류로 발견한 행사인지 — "기존 인맥 밖 관객 유입" 검증 지표 */
    viaConnection: data.viaConnection === true,
    sourceClubId: data.sourceClubId || '',
    status: data.status === 'cancelled' || data.status === 'attended' ? data.status : 'reserved',
    payState: normalizePayState(data.payState, data.status),
    paidAt: toMillis(data.paidAt),
    /** 입금이 맞아서 자동으로 확인됐으면 'auto'. 사람이 눌렀으면 빈 글자 */
    paidBy: data.paidBy === 'auto' ? 'auto' : '',
    /**
     * 입금 자동 확인이 어디까지 왔는지 (autoDeposit.js). 빈 글자면 이 예매는
     * 자동 확인을 쓰지 않습니다 — 운영진이 눌러 확인합니다.
     *
     *   pending   이 이름 · 이 금액으로 들어올 돈을 기다리는 중
     *   paid      들어와서 확인됨
     *   conflict  같은 이름 · 같은 금액의 예매가 또 있어 가릴 수 없음
     *   그 밖     자동으로는 못 함 (운영진이 확인)
     */
    autoPay: AUTO_PAY_STATES.includes(data.autoPayState) ? data.autoPayState : '',
    /** 운영진이 「돌려줬다」 고 표시한 시각 */
    refundedAt: toMillis(data.refundedAt),
    /**
     * 취소하며 적은 환불 계좌. 운영진이 보는 동아리 예매 목록(`club-reservations`)에만 나갑니다 —
     * 이름과 연락처만 알면 부를 수 있는 길로는 내보내지 않습니다. 환불 완료로 표시하면 지워집니다.
     */
    refundAccount: includeRefund ? normalizeBank(data.refundAccount) : null,
    startsAt: toMillis(data.startsAt),
    createdAt: toMillis(data.createdAt),
    attendedAt: toMillis(data.attendedAt),
  }
}

export function serializeProfileCard(id, data = {}, { viewerIsOwner = false } = {}) {
  const shareInstagram = data.shareInstagram !== false
  const sharePhone = data.sharePhone === true
  return {
    /*
      카드 문서 이름은 **전화번호**입니다. 남의 카드에 그대로 실으면
      「연락처 공개」 를 끈 사람의 번호도 카드 링크만으로 보였습니다.
      남이 보는 카드에는 공유 코드를 씁니다.
    */
    id: viewerIsOwner ? id : data.shareCode || '',
    shareCode: data.shareCode || (viewerIsOwner ? id : ''),
    ownerName: data.ownerName || '',
    nickname: data.nickname || '',
    clubId: data.clubId || '',
    clubName: data.clubName || '',
    university: data.university || '',
    bio: data.bio || '',
    interests: Array.isArray(data.interests) ? data.interests : [],
    /** 동의한 항목만 상대에게 노출 */
    instagram: viewerIsOwner || shareInstagram ? data.instagram || '' : '',
    phone: viewerIsOwner || sharePhone ? data.phone || '' : '',
    shareInstagram,
    sharePhone,
    exchangeCount: normalizeCount(data.exchangeCount),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  }
}

/**
 * 생년월일(YYYY-MM-DD)이 받을 만한가 — 실제로 있는 날짜, 미래 아님, 만 14~100세.
 * 약관이 만 14세 미만 가입을 받지 않습니다. 화면(birthDate.ts)과 같은 규칙입니다.
 */
export function birthDateProblem(value, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''))
  if (!m) return 'format'
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return 'format'
  const age = manAge(value, now)
  if (age < 0) return 'future'
  if (age < 14) return 'under14'
  if (age > 100) return 'too_old'
  return ''
}

/** 만 나이 — 생일이 안 지났으면 한 살 뺍니다 (한국 시간 기준 오늘) */
export function manAge(value, now = new Date()) {
  const [y, mo, d] = String(value).split('-').map(Number)
  const today = new Date(now.getTime() + 9 * 3600000)
  const ty = today.getUTCFullYear()
  const passed = today.getUTCMonth() + 1 > mo || (today.getUTCMonth() + 1 === mo && today.getUTCDate() >= d)
  return ty - y - (passed ? 0 : 1)
}
