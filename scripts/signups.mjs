/*
  밴디 가입자 수와 최근 가입자를 이 컴퓨터 터미널에만 보여 줍니다 — 읽기만 합니다.
  사이트에는 이 화면이 없습니다(인터넷 주소가 없어야 남이 못 엽니다).
  실행: npm run signups
  접속 키: .env.local 의 FIREBASE_SERVICE_ACCOUNT, 없으면 프로젝트 폴더의
  *firebase-adminsdk*.json (깃에 안 올라갑니다), 또는 npm run signups -- 키파일경로
*/
import { readFileSync, readdirSync } from 'node:fs'
import process from 'node:process'

if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  const file = process.argv[2] || readdirSync('.').find((f) => /firebase-adminsdk.*\.json$/.test(f))
  try {
    if (file) process.env.FIREBASE_SERVICE_ACCOUNT = readFileSync(file, 'utf8')
  } catch {
    console.error(`키 파일을 찾지 못했습니다: ${file}`)
    console.error('경로를 확인하거나, 키 파일을 bandy 폴더에 두고 npm run signups 만 쳐 주세요.')
    process.exit(1)
  }
}
const { getAdminDb } = await import('../server/lib/firebaseAdmin.js')

const RECENT = 50
const WEEK = 7 * 86400000
const ms = (v) => (typeof v?.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : Number(v) || 0)

let db
try {
  db = getAdminDb()
} catch (e) {
  console.error('파이어베이스에 접속하지 못했습니다. 파이어베이스 콘솔 → 프로젝트 설정 → 서비스 계정 →')
  console.error('「새 비공개 키 생성」 으로 받은 JSON 파일을 이 프로젝트 폴더에 넣고 다시 실행해 주세요.')
  console.error(String(e?.message || e))
  process.exit(1)
}

const users = db.collection('users')
const total =
  typeof users.count === 'function'
    ? Number((await users.count().get()).data()?.count) || 0
    : (await users.get()).size
const recent = (await users.orderBy('createdAt', 'desc').limit(RECENT).get()).docs.map((d) => d.data() || {})
const since = Date.now() - WEEK

console.log(`\n밴디 가입자 ${total}명 · 최근 7일 ${recent.filter((u) => ms(u.createdAt) >= since).length}명${recent.length === RECENT ? ' 이상' : ''}\n`)
console.log(`최근 가입 ${recent.length}명`)
for (const u of recent) {
  const day = ms(u.createdAt) ? new Date(ms(u.createdAt)).toLocaleDateString('ko-KR') : '날짜 없음'
  const name = [u.nickname, u.realName && u.realName !== u.nickname ? `(${u.realName})` : ''].filter(Boolean).join(' ') || '이름 없음'
  console.log(`  ${day}  ${name}${u.school ? ` · ${u.school}` : ''}${u.onboarded ? '' : ' · 가입 정보 미완료'}`)
}
process.exit(0)
