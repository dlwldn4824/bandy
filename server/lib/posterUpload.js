import crypto from 'crypto'
import { getAdminBucket } from './firebaseAdmin.js'

/**
 * 포스터 올리기.
 *
 * 브라우저가 줄여서 보낸 그림을 받아 저장소에 둡니다. 보내는 쪽 말을
 * 믿지 않습니다 — 확장자도, 적어 보낸 타입도 바꿔 쓸 수 있습니다.
 * 파일 **앞머리 바이트**를 보고 그림인지 판단합니다.
 */

/** 서버리스 함수가 받을 수 있는 몸통이 넉넉하지 않습니다. 브라우저에서 줄여 보냅니다. */
export const MAX_BYTES = 1_500_000

/** 앞머리로 알아보는 그림 — 이 셋만 받습니다 */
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

export function sniff(bytes) {
  if (!bytes || bytes.length < 12) return null
  return MAGIC.find((m) => m.test(bytes)) || null
}

/**
 * 저장소에 두고 주소를 돌려줍니다.
 *
 * 파일을 공개로 바꾸는 대신 **내려받기 쪽지**(download token)를 답니다.
 * 버킷이 「균일 접근」 으로 잠겨 있으면 공개 전환이 거부되는데, 쪽지는
 * 그 설정과 무관하게 됩니다. Firebase SDK 가 쓰는 것과 같은 방식입니다.
 */
export async function putPoster(clubId, bytes, kind) {
  const bucket = getAdminBucket()
  const token = crypto.randomUUID()
  const name = `posters/${clubId}/${crypto.randomBytes(12).toString('hex')}.${kind.ext}`

  await bucket.file(name).save(bytes, {
    contentType: kind.type,
    resumable: false,
    metadata: {
      // 1년. 주소에 임의의 이름이 들어 있어 바뀌면 주소도 바뀝니다.
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: { firebaseStorageDownloadTokens: token },
    },
  })

  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(
    name,
  )}?alt=media&token=${token}`
}

/** 공연을 지울 때 포스터도 같이 — 주소에서 파일 이름을 되읽습니다 */
export async function removePoster(url) {
  if (typeof url !== 'string' || !url.includes('/o/')) return
  try {
    const name = decodeURIComponent(url.split('/o/')[1].split('?')[0])
    if (!name.startsWith('posters/')) return
    await getAdminBucket().file(name).delete({ ignoreNotFound: true })
  } catch {
    /* 못 지워도 공연 지우기는 끝나야 합니다 */
  }
}
