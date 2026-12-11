import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

const { getAdminDb } = await import('../server/lib/firebaseAdmin.js')
const db = getAdminDb()

const UID = 'kakao_5200622902'
const now = new Date()
const ref = db.collection('users').doc(UID)
const snap = await ref.get()

await ref.set(
  {
    id: UID,
    nickname: '이지우',
    who: 'student',
    school: '광운대학교',
    department: '정보융합학부',
    onboarded: true,
    profileImage: '',
    createdAt: snap.exists ? (snap.data().createdAt ?? now) : now,
    updatedAt: now,
  },
  { merge: true },
)

const after = (await ref.get()).data()
console.log(snap.exists ? '있던 줄을 고쳤습니다' : '새 줄을 넣었습니다')
for (const [k, v] of Object.entries(after)) {
  if (k === 'createdAt' || k === 'updatedAt') continue
  console.log('  ' + k.padEnd(13), JSON.stringify(v))
}
process.exit(0)
