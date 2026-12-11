import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

const { getAdminDb } = await import('../server/lib/firebaseAdmin.js')
const db = getAdminDb()

const snap = await db.collection('emailAuthCodes').get()
console.log('기다리는 코드:', snap.size + '건')
for (const d of snap.docs) {
  const x = d.data()
  const left = Math.round(((x.expiresAt ?? 0) - Date.now()) / 1000)
  console.log('  만든 때:', new Date(x.createdAt ?? 0).toISOString().slice(11, 19))
  console.log('  남은 시간:', left > 0 ? left + '초' : '만료')
  console.log('  코드 저장 방식:', x.codeHash ? '해시만 (원본 없음)' : '⚠ 확인 필요')
  console.log('  틀린 횟수:', x.attempts ?? 0)
}
process.exit(0)
