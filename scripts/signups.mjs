/*
  밴디 가입자 수와 최근 가입자를 이 컴퓨터 터미널에만 보여 줍니다 — 읽기만 합니다.
  사이트에는 이 화면이 없습니다(인터넷 주소가 없어야 남이 못 엽니다).
  실행: npm run signups
  접속 키: .env.local 의 FIREBASE_SERVICE_ACCOUNT, 없으면 프로젝트 폴더의
  *firebase-adminsdk*.json (깃에 안 올라갑니다), 또는 npm run signups -- 키파일경로
*/
import process from 'node:process'
import { openDb } from './firebaseKey.mjs'

const db = await openDb()
const RECENT = 50
const WEEK = 7 * 86400000
const ms = (v) => (typeof v?.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : Number(v) || 0)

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
