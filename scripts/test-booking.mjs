import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

const { getAdminDb } = await import('../server/lib/firebaseAdmin.js')
const db = getAdminDb()

const step = process.argv[2]
const EVENT = process.argv[3]

if (step === 'open') {
  await db.collection('clubEvents').doc(EVENT).update({ stage: 'selling', updatedAt: new Date() })
  const e = (await db.collection('clubEvents').doc(EVENT).get()).data()
  console.log('단계:', e.stage, '| 가격:', e.price, '| 정원:', e.capacity)
} else if (step === 'close') {
  await db.collection('clubEvents').doc(EVENT).update({ stage: 'gathering', updatedAt: new Date() })
  const e = (await db.collection('clubEvents').doc(EVENT).get()).data()
  console.log('되돌렸습니다 — 단계:', e.stage)
} else if (step === 'show') {
  const s = await db.collection('eventReservations').get()
  console.log('예매 줄:', s.size + '건')
  s.docs.forEach((d) => {
    const r = d.data()
    console.log('  ', r.name, '|', r.phone, '|', r.headcount + '매', '|', r.payState, '|', r.eventTitle)
  })
} else if (step === 'wipe') {
  const s = await db.collection('eventReservations').get()
  let n = 0
  for (const d of s.docs) {
    if (d.data().name === '시험') {
      await d.ref.delete()
      n += 1
    }
  }
  // 센 수도 되돌립니다 — 안 그러면 다음 예매부터 자리가 모자랍니다
  await db.collection('clubEvents').doc(EVENT).update({ reservedCount: 0, updatedAt: new Date() })
  console.log('시험 예매', n + '건 지웠습니다. 센 수도 0 으로 되돌렸습니다.')
}
process.exit(0)
