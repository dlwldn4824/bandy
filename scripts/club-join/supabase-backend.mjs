/**
 * 같은 시험을 **진짜 포스트그레스**에 돌립니다.
 *
 * `stub-firestore.mjs` 와 같은 자리에 끼워집니다. 다른 점은 메모리 Map
 * 대신 슈퍼베이스에 붙는다는 것뿐이고, 시험 파일은 한 줄도 안 바뀝니다.
 *
 * 왜 이게 필요한가: 어댑터가 「파이어스토어처럼 움직인다」는 말은
 * 돌려 봐야 참입니다. merge 가 얕은지, update 가 없는 문서에 던지는지,
 * 트랜잭션이 정말 되돌아가는지는 읽어서는 모릅니다. 흉내 데이터베이스가
 * merge 를 무시해서 시험 열네 건이 엉뚱하게 틀렸던 적이 있습니다.
 *
 * 쓰는 법:
 *   SUPABASE_DB_URL='postgresql://…' npm run test:club-join:supabase
 *
 * **빈 데이터베이스에만 돌리세요.** 시작할 때 표를 비웁니다.
 */

import dotenv from 'dotenv'
import { getSupabaseDb } from '../../server/lib/supabaseDb.js'

/* 비밀번호가 터미널 기록에 남지 않게 파일에서 읽습니다 */
dotenv.config({ path: '.env.supabase' })
dotenv.config({ path: '.env.local' })
dotenv.config()

const TABLES = [
  'clubs', 'clubEvents', 'clubMembers', 'clubJoins', 'clubFollows',
  'clubConnections', 'clubVerifications', 'eventReservations', 'bookings',
  'profileCards', 'profileExchanges', 'chat', 'meta', 'onlineUsers',
  'rateLimits', 'users',
]

let db = null

/** 시험을 시작하기 전에 비웁니다 — 지난 회차가 남아 있으면 답이 달라집니다 */
async function wipe() {
  const pg = await import('pg')
  const client = new pg.default.Client({
    connectionString: process.env.SUPABASE_DB_URL,
    ssl: { rejectUnauthorized: false },
  })
  await client.connect()
  try {
    /*
      진짜 데이터가 들어 있는 통은 안 비웁니다.

      이 파일은 시작할 때 표를 전부 비웁니다. 이전이 끝난 뒤로는 그 통에
      운영 데이터가 들어 있어서, 아무 생각 없이 시험을 돌리면 동아리와
      공연이 통째로 사라집니다. 파이어스토어에 원본이 있어 되살릴 수는
      있지만, 그 사이 운영은 빈 화면이 됩니다.

      시험용 동아리(테스트대·남의대)가 아닌 동아리가 하나라도 있으면
      멈춥니다. 정말 비우려면 ALLOW_WIPE=1 을 붙이세요.
    */
    if (process.env.ALLOW_WIPE !== '1') {
      const { rows } = await client.query(
        `select count(*)::int n from clubs
          where data ->> 'university' not in ('테스트대', '남의대')`,
      )
      if (rows[0].n > 0) {
        throw new Error(
          `이 통에 진짜 동아리가 ${rows[0].n}개 있습니다. 시험은 표를 전부 비웁니다.\n` +
            '시험용 통을 쓰거나, 정말 비우려면 ALLOW_WIPE=1 을 붙이세요.',
        )
      }
    }

    const list = TABLES.map((t) => `"${t}"`).join(', ')
    await client.query(`truncate ${list}`)
  } finally {
    await client.end()
  }
}

if (!process.env.SUPABASE_DB_URL) {
  throw new Error('SUPABASE_DB_URL 이 없습니다. 빈 시험용 데이터베이스를 가리켜야 합니다')
}
await wipe()

export function getAdminDb() {
  if (!db) db = getSupabaseDb()
  return db
}

/* 사진 저장소는 이 시험의 관심사가 아닙니다 — 메모리로 흉내 냅니다 */
const files = new Map()

export function getAdminBucket() {
  return {
    name: 'test-bucket.firebasestorage.app',
    file(name) {
      return {
        async save(bytes, opts) {
          files.set(name, { bytes, opts })
        },
        async delete() {
          files.delete(name)
        },
      }
    },
  }
}

/** 시험에서는 보내는 자리를 바꿔 끼우므로 파이어베이스는 켜진 것으로 칩니다 */
export function ensureFirebaseApp() {
  return true
}

export function mapFirestoreError(e) {
  return String(e)
}

/** Node 가 `firebaseAdmin.js` 를 찾을 때 이 파일을 내줍니다 */
export async function resolve(specifier, context, next) {
  if (specifier.endsWith('firebaseAdmin.js')) {
    return next(import.meta.url, context)
  }
  return next(specifier, context)
}
