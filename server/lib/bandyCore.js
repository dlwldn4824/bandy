/**
 * BANDY 플랫폼 레이어 공통 유틸
 *
 * 단일 공연 운영(guests_v2 · performanceData)과 분리된,
 * 다중 동아리 · 다중 행사 · 교류 · 현장 프로필 도메인을 다룹니다.
 */

import crypto from 'crypto'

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
export function hashManageCode(clubId, code) {
  const secret = process.env.ADMIN_TOKEN_SECRET || process.env.ADMIN_LOGIN_CODE || 'bandy-dev'
  return crypto
    .createHmac('sha256', secret)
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

/**
 * 적어 둔 링크를 열리는 주소로 맞춥니다.
 *
 * 아이디만 적힌 값(`soripul_band`, `@noeul_band`)은 그 서비스 주소를
 * 앞에 붙이고, 이미 주소면 그대로 둡니다. 주소가 아닌 것(남의 호스트,
 * 아무 말)은 빈 값으로 둡니다 — 동아리 페이지에 걸린 링크를 누르는
 * 사람은 그게 그 동아리 계정이라고 믿고 누릅니다.
 */
function socialLink(value, host, handleMark = '') {
  const raw = normalizeText(value, 200)
  if (!raw) return ''

  // 아이디만 적은 경우. 점이나 빗금이 있으면 주소로 봅니다
  if (!raw.includes('/') && !raw.includes('.')) {
    const handle = raw.replace(/^@/, '')
    return /^[A-Za-z0-9._-]{1,40}$/.test(handle) ? `https://www.${host}/${handleMark}${handle}` : ''
  }

  let url
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`)
  } catch {
    return ''
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
  const at = url.hostname.replace(/^www\./, '').toLowerCase()
  // `m.youtube.com`, `youtu.be` 처럼 같은 곳의 다른 이름도 받습니다
  if (at !== host && !at.endsWith(`.${host}`) && !(host === 'youtube.com' && at === 'youtu.be')) {
    return ''
  }
  return `https://${at}${url.pathname}${url.search}`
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
    /*
      적어 둔 유튜브 채널에서 저절로 받아 온 최근 영상.

      운영진이 고른 `videos` 와 따로 둡니다. 섞어 두면 운영진이 고른 것이
      하루 뒤에 덮여 사라지고, 어느 것이 고른 것인지도 알 수 없습니다.
      받아 오는 쪽은 `youtubeChannel.js` 입니다.
    */
    youtubeChannelId: data.youtubeChannelId || '',
    channelTitle: data.channelTitle || '',
    channelVideos: Array.isArray(data.channelVideos) ? data.channelVideos.slice(0, 8) : [],
    channelVideosAt: toMillis(data.channelVideosAt),
    // 올린 사진. 없으면 빈 값이고, 화면은 이름 첫 글자를 그립니다
    logoUrl: data.logoUrl || '',
    coverUrl: data.coverUrl || '',
    accent: data.accent || '',
    /*
      링크는 **주소로** 내줍니다. 화면은 이 값을 그대로 `href` 에 걸고
      글자로는 아이디만 보여 줍니다.

      적어 둔 아홉 동아리와 `clubs upsert` 는 `soripul_band` 처럼 아이디만
      넣어 뒀습니다. 그래서 동아리 페이지의 인스타 링크가
      `hibandy.com/soripul_band` 로 갔습니다 — 아무 데도 안 열립니다.
      적는 자리가 여럿이라 읽는 자리 한 군데에서 맞춥니다.
    */
    instagram: socialLink(data.instagram, 'instagram.com'),
    youtube: socialLink(data.youtube, 'youtube.com', '@'),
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

export function serializeClubEvent(id, data = {}) {
  const capacity = normalizeCount(data.capacity, { fallback: 0 })
  const reservedCount = normalizeCount(data.reservedCount, { fallback: 0 })
  return {
    id,
    clubId: data.clubId || '',
    clubName: data.clubName || '',
    university: data.university || '',
    title: data.title || '',
    category: normalizeCategory(data.category),
    description: data.description || '',
    startsAt: toMillis(data.startsAt),
    doorsAt: data.doorsAt || '',
    venueName: data.venueName || '',
    venueAddress: data.venueAddress || '',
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
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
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

/** 티켓 한 장이 예매부터 입장까지 어디쯤인지 */
export const PAY_STATES = ['waiting', 'reported', 'confirmed', 'entered', 'cancelled']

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
  if (payState === 'cancelled') return 'cancelled'
  return 'reserved'
}

export function serializeReservation(id, data = {}, { includePhone = false } = {}) {
  return {
    id,
    eventId: data.eventId || '',
    eventTitle: data.eventTitle || '',
    clubId: data.clubId || '',
    clubName: data.clubName || '',
    name: data.name || '',
    phone: includePhone ? data.phone || '' : maskPhone(data.phone),
    headcount: normalizeCount(data.headcount, { min: 1, max: 20, fallback: 1 }),
    /** 교류로 발견한 행사인지 — "기존 인맥 밖 관객 유입" 검증 지표 */
    viaConnection: data.viaConnection === true,
    sourceClubId: data.sourceClubId || '',
    status: data.status === 'cancelled' || data.status === 'attended' ? data.status : 'reserved',
    payState: normalizePayState(data.payState, data.status),
    paidAt: toMillis(data.paidAt),
    startsAt: toMillis(data.startsAt),
    createdAt: toMillis(data.createdAt),
    attendedAt: toMillis(data.attendedAt),
  }
}

export function serializeProfileCard(id, data = {}, { viewerIsOwner = false } = {}) {
  const shareInstagram = data.shareInstagram !== false
  const sharePhone = data.sharePhone === true
  return {
    id,
    shareCode: data.shareCode || id,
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
