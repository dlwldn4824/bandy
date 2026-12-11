import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

const { getAdminDb } = await import('../server/lib/firebaseAdmin.js')
const db = getAdminDb()
const UID = 'kakao_5200622902'

const u = await db.collection('users').doc(UID).get()
console.log('── users 에 적힌 내 줄 ──')
if (u.exists) {
  for (const [k, v] of Object.entries(u.data())) {
    if (k === 'createdAt' || k === 'updatedAt') continue
    console.log('  ' + k.padEnd(13), JSON.stringify(v))
  }
} else console.log('  없음')

console.log()
console.log('── 다른 모음에 내 id 가 있는 곳 ──')
for (const name of ['clubMembers', 'clubs', 'clubJoins', 'clubFollows', 'eventReservations', 'bookings', 'chat', 'profileCards']) {
  const snap = await db.collection(name).get()
  const hits = snap.docs.filter((d) => JSON.stringify(d.data()).includes(UID))
  if (hits.length) {
    console.log('  ' + name.padEnd(18), hits.length + '곳')
    hits.slice(0, 3).forEach((h) => {
      const d = h.data()
      const bits = []
      if (d.role) bits.push('권한 ' + d.role)
      if (d.clubId) bits.push(d.clubId)
      if (d.phone) bits.push('전화 ' + d.phone)
      if (d.name) bits.push('이름 ' + d.name)
      if (d.email) bits.push('메일 ' + d.email)
      console.log('     ', bits.join(' | ') || h.id)
    })
  }
}
process.exit(0)
