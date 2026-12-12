/**
 * 파이어스토어 → 슈퍼베이스로 옮깁니다.
 *
 *   FIREBASE_SERVICE_ACCOUNT='…' SUPABASE_DB_URL='…' npm run db:migrate
 *
 * 몇 번을 돌려도 같은 결과입니다 (문서 id 로 덮어씁니다). 그래서 먼저
 * 한 번 옮겨 두고, 옮기는 동안 들어온 것만 나중에 다시 돌리면 됩니다.
 *
 * 파이어스토어는 **아무것도 안 지웁니다.** 옮긴 뒤에도 그대로 있고,
 * `DB_BACKEND` 를 지우면 바로 돌아갑니다. 되돌아갈 길을 없애고 옮기면
 * 뭔가 틀어졌을 때 할 수 있는 게 없습니다.
 *
 * `--dry` 를 붙이면 세어만 보고 아무것도 안 적습니다.
 */

import pg from 'pg'
import dotenv from 'dotenv'

/*
  .env.local 에서 읽습니다.

  연결 주소에는 데이터베이스 비밀번호가 들어 있습니다. 그걸 터미널에
  적거나 대화에 붙여 넣으면 기록에 남습니다. 파일에 두고 여기서 읽으면
  아무 데도 안 남습니다.

  `npx vercel env pull` 로 버셀에 넣어 둔 값을 그대로 받아올 수 있습니다.
*/
dotenv.config({ path: '.env.supabase' })
dotenv.config({ path: '.env.local' })
dotenv.config()

const COLLECTIONS = [
  'clubs', 'clubEvents', 'clubMembers', 'clubJoins', 'clubFollows',
  'clubConnections', 'clubVerifications', 'eventReservations', 'bookings',
  'profileCards', 'profileExchanges', 'chat', 'meta', 'onlineUsers',
  'rateLimits',
  // api 라우터가 쓰는 나머지. 첫 판에서 빠져 있었습니다 —
  // emailAuthCodes·loginTokens 가 없으면 이메일 로그인이 죽습니다
  'analytics_events', 'drinkOrders', 'emailAuthCodes', 'loginTokens',
  'messages', 'songComments', 'userProfiles', 'guests_v2',
  // 사람 프로필. 파이어스토어에는 없던 모음이라 첫 목록에서 빠졌습니다
  'users',
  // 적은 글이 남을 자리 — 모집 글 · 방명록 · 신고
  'clubRecruits', 'eventGuestbook', 'reports',
  // 공연장이 비워 둔 날과 그 날에 들어온 지원, 공연 당일 공지
  'venueOpenDays', 'venueDayApplications', 'showNotices',
]

const dry = process.argv.includes('--dry')

/** 파이어스토어 Timestamp 를 ISO 글자로. 어댑터가 적는 모양과 같아야 합니다 */
function plain(value) {
  if (value === null || value === undefined) return null
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(plain)
  if (typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue
      out[k] = plain(v)
    }
    return out
  }
  return value
}

async function main() {
  const { getAdminDb } = await import('../server/lib/firebaseAdmin.js')
  // 옮기는 쪽은 언제나 파이어스토어를 읽어야 합니다
  if (process.env.DB_BACKEND === 'supabase') {
    throw new Error('DB_BACKEND=supabase 인 채로는 옮길 수 없습니다. 그 변수를 빼고 돌리세요')
  }
  const fs = getAdminDb()

  let client = null
  if (!dry) {
    if (!process.env.SUPABASE_DB_URL) throw new Error('SUPABASE_DB_URL 이 없습니다')
    client = new pg.Client({
      connectionString: process.env.SUPABASE_DB_URL,
      ssl: { rejectUnauthorized: false },
    })
    await client.connect()
  }

  const tally = []
  try {
    for (const name of COLLECTIONS) {
      const snap = await fs.collection(name).get()
      let moved = 0
      let skipped = 0

      for (const doc of snap.docs) {
        const data = plain(doc.data() || {})

        /*
          onlineUsers 는 문서 이름이 전화번호입니다. 그대로 옮기면 새
          데이터베이스에서도 사람 전화번호가 키로 남습니다. 옛 기능의
          찌꺼기라 아예 안 옮깁니다.
        */
        if (name === 'onlineUsers') {
          skipped += 1
          continue
        }

        /*
          지나간 것은 안 옮깁니다.

          loginTokens 24,422건은 한 번 쓰고 버리는 쪽지라 전부 만료됐고,
          analytics_events 13,871건은 옛 앱의 기록입니다. 둘이 전체의
          99% 입니다. 무료 플랜 500MB 를 지나간 것으로 채울 이유가 없습니다.

          표는 만들어 두었으니 앞으로 들어오는 것은 정상으로 쌓입니다.
        */
        if (name === 'loginTokens' || name === 'analytics_events') {
          skipped += 1
          continue
        }

        if (!dry) {
          await client.query(
            `insert into "${name}" (id, data) values ($1, $2::jsonb)
             on conflict (id) do update set data = excluded.data`,
            [doc.id, JSON.stringify(data)],
          )
        }
        moved += 1
      }

      tally.push({ name, moved, skipped })
      const note = skipped ? ` (${skipped}건 건너뜀)` : ''
      console.log(`  ${name.padEnd(20)} ${String(moved).padStart(5)}건${note}`)
    }
  } finally {
    if (client) await client.end()
  }

  const total = tally.reduce((n, t) => n + t.moved, 0)
  console.log(`\n${dry ? '세어만 봤습니다' : '옮겼습니다'} — 모두 ${total}건`)
  if (dry) console.log('실제로 옮기려면 --dry 를 빼고 다시 돌리세요.')
  else console.log('파이어스토어는 그대로 있습니다. 되돌리려면 DB_BACKEND 를 지우세요.')
}

main().catch((e) => {
  console.error('\n못 옮겼습니다:', e.message)
  process.exit(1)
})
