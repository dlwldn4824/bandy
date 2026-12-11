import crypto from 'crypto'

/**
 * 포스터 올리기 — 슈퍼베이스 저장소.
 *
 * 브라우저가 줄여서 보낸 그림을 받아 저장소에 둡니다. 확장자도, 적어
 * 보낸 타입도 바꿔 쓸 수 있으니 보내는 쪽 말은 믿지 않습니다. 파일
 * 앞머리 바이트를 보고 그림인지 판단합니다.
 *
 * 전에는 파이어베이스 저장소에 올렸습니다. 그런데 데이터베이스를
 * 슈퍼베이스로 옮기고 나니 글자는 이쪽, 그림은 저쪽으로 갈라졌습니다.
 * 두 군데를 다 챙겨야 하고 요금도 두 군데서 나옵니다. 한곳으로 모읍니다.
 *
 * 필요한 환경 변수:
 *   SUPABASE_URL                저장소가 있는 프로젝트 주소
 *                               (https://<ref>.supabase.co). 비밀이 아닙니다
 *   SUPABASE_SERVICE_ROLE_KEY   올리고 지우는 데 필요합니다. 읽기는 통이
 *                               공개라 키가 없어도 됩니다
 *
 * SUPABASE_URL 이 없으면 SUPABASE_DB_URL 의 사용자 이름(postgres.<ref>)에서
 * 읽습니다. 한 군데만 적어 두면 되게 해 주는 편의지, 둘이 어긋날 때는
 * 적어 둔 쪽(SUPABASE_URL)을 믿습니다 — 연결 주소는 데이터베이스를 옮기면
 * 같이 바뀌는데 저장소는 그대로일 수 있습니다.
 */

/** 서버리스 함수가 받을 수 있는 몸통이 넉넉하지 않습니다. 브라우저에서 줄여 보냅니다. */
export const MAX_BYTES = 1_500_000

/** 통 이름. `supabase/migrations/20261212120000_storage_bucket.sql` 에서 만듭니다 */
const BUCKET = 'bandy'

/** 앞머리로 알아보는 그림. 이 셋만 받습니다 */
const MAGIC = [
  { type: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    type: 'image/png',
    ext: 'png',
    test: (b) =>
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  },
  {
    type: 'image/webp',
    ext: 'webp',
    test: (b) =>
      b.slice(0, 4).toString('ascii') === 'RIFF' && b.slice(8, 12).toString('ascii') === 'WEBP',
  },
]

/** data:image/...;base64,.... 에서 바이트만 꺼냅니다 */
export function bytesFromDataUrl(value) {
  if (typeof value !== 'string') return null
  const comma = value.indexOf(',')
  if (!value.startsWith('data:') || comma === -1) return null
  const head = value.slice(5, comma)
  if (!head.endsWith(';base64')) return null
  // base64 는 4글자가 3바이트입니다. 다 풀기 전에 대략 재서, 큰 건 일찍 자릅니다.
  if ((value.length - comma - 1) * 0.75 > MAX_BYTES * 1.1) return null
  try {
    return Buffer.from(value.slice(comma + 1), 'base64')
  } catch {
    return null
  }
}

/**
 * 연결 주소에서 프로젝트 ref 를 읽습니다.
 *
 * Session pooler 의 사용자 이름이 `postgres.<ref>` 입니다. 여기서 꺼내
 * 쓰면 저장소 주소를 환경 변수로 따로 둘 필요가 없습니다 — 두 값이
 * 어긋나서 엉뚱한 프로젝트에 올리는 일을 아예 없앱니다.
 */
function projectRef() {
  // 적어 둔 것이 먼저입니다
  const given = process.env.SUPABASE_URL
  if (given) {
    try {
      const m = new URL(given).hostname.match(/^([a-z0-9]+)\.supabase\.co$/)
      if (m) return m[1]
    } catch {
      /* 모양이 이상하면 아래로 */
    }
  }

  const raw = process.env.SUPABASE_DB_URL
  if (!raw) return ''
  try {
    const user = decodeURIComponent(new URL(raw).username || '')
    const m = user.match(/^postgres\.([a-z0-9]+)$/)
    return m ? m[1] : ''
  } catch {
    return ''
  }
}

/**
 * 저장소의 바깥 주소. 설정이 없으면 빈 글자입니다.
 *
 * 빈 글자를 돌려주면 주소를 거르는 쪽이 전부 버리므로, 못 알아볼 때는
 * 받지 않는 쪽으로 기울어집니다.
 */
export function bucketNameOrEmpty() {
  const ref = projectRef()
  return ref ? `${ref}.supabase.co` : ''
}

function storageBase() {
  const ref = projectRef()
  if (!ref) {
    const e = new Error('슈퍼베이스 연결 주소가 없습니다')
    e.code = 'not_configured'
    throw e
  }
  return `https://${ref}.supabase.co/storage/v1`
}

function serviceKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) {
    const e = new Error('SUPABASE_SERVICE_ROLE_KEY 가 없습니다')
    e.code = 'not_configured'
    throw e
  }
  return key
}

export function sniff(bytes) {
  if (!bytes || bytes.length < 12) return null
  return MAGIC.find((m) => m.test(bytes)) || null
}

/**
 * 올린 그림이 들어가는 칸. 동아리마다 자기 칸이 있고, 그 칸 안에서만
 * 적고 지울 수 있습니다.
 *
 * 쓰임마다 칸을 나눕니다. 다 한 곳에 넣어 두면, 포스터를 지우는 길로
 * 동아리 표지도 지워집니다.
 */
export const FOLDERS = { poster: 'posters', club: 'clubs', user: 'users' }

/**
 * 동아리 칸의 이름.
 *
 * 슈퍼베이스 저장소는 파일 이름에 한글을 받지 않습니다 (`InvalidKey`).
 * 우리 동아리 id 는 `광운대학교-노을` 처럼 한글이라 그대로는 못 씁니다.
 * 파이어베이스는 받아 줬어서 전에는 문제가 없었습니다.
 *
 * 그래서 id 를 그대로 쓰는 대신 늘 같은 값이 나오는 ASCII 로 바꿉니다.
 * 「그 동아리 칸 안의 파일만 받고 지운다」 는 확인은 그대로입니다 —
 * 확인하는 쪽도 같은 함수로 칸 이름을 지어 맞춰 보기 때문입니다.
 *
 * 숨기려는 것이 아닙니다. 통이 공개라 주소를 아는 사람은 어차피 봅니다.
 */
export function clubFolder(clubId) {
  return crypto.createHash('sha256').update(String(clubId)).digest('hex').slice(0, 16)
}

/**
 * 저장소에 두고 주소를 돌려줍니다.
 *
 * 통은 공개입니다 — 포스터는 예매 링크를 받은 사람 누구나 봐야 하는
 * 그림이라, 주소를 숨기는 것이 지키는 일이 되지 않습니다. 대신 파일
 * 이름에 임의의 글자를 넣어 남의 것을 훑지 못하게 합니다.
 */
export async function putPoster(clubId, bytes, kind, folder = FOLDERS.poster) {
  const base = storageBase()
  const key = serviceKey()
  const name = `${folder}/${clubFolder(clubId)}/${crypto.randomBytes(12).toString('hex')}.${kind.ext}`

  const res = await fetch(`${base}/object/${BUCKET}/${name}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': kind.type,
      // 1년. 주소에 임의의 이름이 들어 있어 바뀌면 주소도 바뀝니다.
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
    body: bytes,
  })

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`저장소가 거절했습니다 (${res.status}) ${detail.slice(0, 200)}`)
  }

  return `${base}/object/public/${BUCKET}/${name}`
}

/**
 * 공연을 지울 때 포스터도 같이. 주소에서 파일 이름을 되읽습니다.
 *
 * 그 동아리 칸 안의 파일만 지웁니다. `posters/` 로 시작하는지만 보면,
 * 적어 둔 주소가 남의 동아리 것일 때 남의 포스터가 날아갑니다. 적어 둘
 * 때도 `storageUrlFor` 가 거르지만, 전에 적힌 주소가 이미 들어 있을 수
 * 있으니 지우는 쪽에서 한 번 더 봅니다.
 */
export async function removePoster(url, clubId, folder = FOLDERS.poster) {
  if (typeof url !== 'string' || !clubId) return
  try {
    const name = nameFromUrl(url, clubId, folder)
    if (!name) return
    await fetch(`${storageBase()}/object/${BUCKET}/${name}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${serviceKey()}` },
    })
  } catch {
    /* 못 지워도 공연 지우기는 끝나야 합니다 */
  }
}

/** 우리 통의, 그 동아리 칸에서 나온 주소면 파일 이름을, 아니면 빈 글자를 */
function nameFromUrl(value, clubId, folder) {
  if (typeof value !== 'string') return ''
  const raw = value.trim()
  if (!raw) return ''

  let url
  try {
    url = new URL(raw)
  } catch {
    return ''
  }
  if (url.protocol !== 'https:') return ''

  // 호스트만 보면 남의 슈퍼베이스 프로젝트 주소가 통과합니다. 그러면 관객
  // 화면이 남의 서버에서 그림을 받아 오고, 그 서버는 누가 언제 봤는지
  // 다 알게 됩니다.
  const ours = bucketNameOrEmpty()
  if (!ours || url.hostname !== ours) return ''

  const prefix = `/storage/v1/object/public/${BUCKET}/`
  if (!url.pathname.startsWith(prefix)) return ''

  let name
  try {
    name = decodeURIComponent(url.pathname.slice(prefix.length))
  } catch {
    return ''
  }
  if (!name.startsWith(`${folder}/${clubFolder(clubId)}/`)) return ''
  // 칸을 거슬러 올라가는 이름은 받지 않습니다
  if (name.includes('..')) return ''
  return name
}

/**
 * 우리 통의, 그 동아리 칸에서 나온 주소인가.
 *
 * 아무 주소나 받아 두면 남의 서버 그림이 동아리 페이지에서 열리고,
 * 그 서버는 누가 언제 봤는지 다 알게 됩니다.
 */
export function storageUrlFor(value, clubId, folder = FOLDERS.poster) {
  return nameFromUrl(value, clubId, folder) ? value.trim() : ''
}
