/**
 * 공연장이 올린 날에 동아리가 지원하고, 공연장이 받는 길이 **두 사람 사이에서**
 * 끝까지 도는지 봅니다.
 *
 * 전에는 양쪽이 서로 닿지 않았습니다 — 공연장 쪽 지원 목록은 적어 둔
 * 값이었고, 동아리의 「지원하기」 는 기기 안에만 남았습니다. 그래서 여기서
 * 보는 것은 하나입니다 — **공연장이 올린 날이 동아리에게 보이고, 동아리가
 * 보낸 지원이 공연장 지원함에 서는가.**
 *
 * 같이 지키는 것들: 남의 날은 못 고친다, 동아리가 아닌 사람은 공연장 날을
 * 못 올린다, 지난 날에는 지원할 수 없다, 두 번 눌러도 지원은 하나다,
 * 거둔 지원은 공연장 지원함에서 빠진다, 수락하면 그 공연의 공연장 이름이
 * 채워진다, 남의 공연 id 를 적어 보낼 수 없다.
 *
 *   node --import ./scripts/venue-days/register.mjs scripts/venue-days/test.mjs
 *
 * 비밀값은 여기서 직접 정합니다 — `.env` 는 읽지 않고, Firestore 는
 * 메모리 흉내를 씁니다 (stub-firestore.mjs).
 */
process.env.SESSION_TOKEN_SECRET = 'local-test-secret-for-venue-days'
process.env.ADMIN_TOKEN_SECRET = 'local-test-secret-for-venue-days'

const BASE = new URL('../../server/lib/', import.meta.url).href
const { handleVenueDaysRequest } = await import(`${BASE}venueDaysApi.js`)
const { issueSessionToken } = await import(`${BASE}sessionToken.js`)
const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
const { memberDocId, CLUB_MEMBERS_COLLECTION } = await import(`${BASE}clubJoinsApi.js`)
const { CLUB_EVENTS_COLLECTION } = await import(`${BASE}bandyCore.js`)

const db = getAdminDb()

const VENUE_UID = 'kakao_venue_owner'
const CLUB_UID = 'kakao_club_manager'
const OTHER_UID = 'kakao_someone_else'
const VENUE_ID = 'venue-radiogaga-1'
const OTHER_VENUE_ID = 'venue-mongyang-1'
const CLUB_ID = 'melodic'
const OTHER_CLUB_ID = 'harmonic'

const venueToken = issueSessionToken(VENUE_UID)
const clubToken = issueSessionToken(CLUB_UID)
const otherToken = issueSessionToken(OTHER_UID)

async function call(token, action, body = {}) {
  const req = {
    method: 'POST',
    headers: { authorization: token ? `Bearer ${token}` : '' },
    body: { action, ...body },
  }
  const out = {}
  const res = {
    status(code) {
      out.status = code
      return res
    },
    json(data) {
      out.data = data
      return res
    },
  }
  await handleVenueDaysRequest(req, res)
  return out
}

let failed = 0
let ran = 0

function ok(what, cond, detail) {
  ran += 1
  if (cond) {
    console.log(`  ✓ ${what}`)
  } else {
    failed += 1
    console.log(`  ✗ ${what}`)
    if (detail !== undefined) console.log(`      ${JSON.stringify(detail)}`)
  }
}

/** 날짜 하나 — 오늘부터 며칠 뒤 저녁 7시 */
function inDays(n) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  d.setHours(19, 0, 0, 0)
  return d.getTime()
}

async function seed() {
  // 공연장 운영진 — claim-venue 가 만드는 모양 그대로
  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(VENUE_ID, VENUE_UID)).set({
    clubId: VENUE_ID,
    clubName: '라디오가가',
    userId: VENUE_UID,
    kind: 'venue',
    role: 'manager',
  })
  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(OTHER_VENUE_ID, OTHER_UID)).set({
    clubId: OTHER_VENUE_ID,
    clubName: '몽향',
    userId: OTHER_UID,
    kind: 'venue',
    role: 'manager',
  })
  // 동아리 운영진
  await db.collection(CLUB_MEMBERS_COLLECTION).doc(memberDocId(CLUB_ID, CLUB_UID)).set({
    clubId: CLUB_ID,
    clubName: '멜로딕',
    userId: CLUB_UID,
    kind: 'club',
    role: 'manager',
    school: '광운대학교',
  })
  // 우리 공연 하나, 남의 공연 하나
  await db.collection(CLUB_EVENTS_COLLECTION).doc('melodic-winter').set({
    clubId: CLUB_ID,
    title: '겨울 정기공연',
    venueName: '',
  })
  await db.collection(CLUB_EVENTS_COLLECTION).doc('harmonic-spring').set({
    clubId: OTHER_CLUB_ID,
    title: '남의 공연',
  })
}

console.log('\n공연장 빈 날 — 올리기')
await seed()

const made = await call(venueToken, 'upsert', {
  venueId: VENUE_ID,
  at: inDays(10),
  cap: 80,
  cut: 20,
  gear: '드럼·앰프 있음 · 음향 1명',
  region: '서울 노원',
})
ok('공연장 운영진이 날을 올립니다', made.status === 200 && made.data?.day?.id, made.data)
const dayId = made.data?.day?.id
ok('이름은 서버가 적습니다', made.data?.day?.venueName === '라디오가가', made.data?.day)

const byOutsider = await call(clubToken, 'upsert', { venueId: VENUE_ID, at: inDays(11) })
ok('동아리 운영진은 공연장 날을 못 올립니다', byOutsider.status === 403, byOutsider.data)

const byStranger = await call(otherToken, 'upsert', { venueId: VENUE_ID, at: inDays(11) })
ok('남의 공연장 자리에는 못 올립니다', byStranger.status === 403, byStranger.data)

const stealEdit = await call(otherToken, 'upsert', {
  venueId: OTHER_VENUE_ID,
  dayId,
  at: inDays(12),
  cut: 90,
})
ok('남의 날 id 를 적어 조건을 덮어쓸 수 없습니다', stealEdit.status === 403, stealEdit.data)

console.log('\n동아리 쪽 목록')
const list = await call(null, 'list')
ok('로그인하지 않아도 목록은 읽힙니다', list.status === 200, list.data)
ok('올린 날이 목록에 섭니다', (list.data?.days || []).some((d) => d.id === dayId), list.data)

const past = await call(venueToken, 'upsert', {
  venueId: VENUE_ID,
  at: inDays(-3),
  cap: 80,
  cut: 20,
})
const pastId = past.data?.day?.id
const list2 = await call(null, 'list')
ok('지난 날은 목록에 안 섭니다', !(list2.data?.days || []).some((d) => d.id === pastId))

await call(venueToken, 'set-open', { venueId: VENUE_ID, dayId, open: false })
const list3 = await call(null, 'list')
ok('공개를 내리면 목록에서 빠집니다', !(list3.data?.days || []).some((d) => d.id === dayId))
await call(venueToken, 'set-open', { venueId: VENUE_ID, dayId, open: true })

console.log('\n지원하기')
const closedApply = await call(clubToken, 'apply', {
  clubId: CLUB_ID,
  dayId: pastId,
  showTitle: '겨울 정기공연',
})
ok('지난 날에는 지원할 수 없습니다', closedApply.data?.error === 'day_passed', closedApply.data)

const notOurs = await call(clubToken, 'apply', {
  clubId: CLUB_ID,
  dayId,
  showId: 'harmonic-spring',
})
ok('남의 공연으로는 지원할 수 없습니다', notOurs.status === 403, notOurs.data)

const applied = await call(clubToken, 'apply', {
  clubId: CLUB_ID,
  dayId,
  showId: 'melodic-winter',
})
ok('동아리 운영진이 지원합니다', applied.status === 200, applied.data)
ok(
  '공연 이름은 서버가 그 공연에서 읽습니다',
  applied.data?.application?.showTitle === '겨울 정기공연',
  applied.data?.application,
)
const applicationId = applied.data?.application?.id

const again = await call(clubToken, 'apply', {
  clubId: CLUB_ID,
  dayId,
  showId: 'melodic-winter',
})
ok('두 번 눌러도 지원은 하나입니다', again.data?.application?.id === applicationId)

const byMember = await call(otherToken, 'apply', { clubId: CLUB_ID, dayId, showTitle: '아무거나' })
ok('부원이 아닌 사람은 그 동아리 이름으로 못 보냅니다', byMember.status === 403, byMember.data)

console.log('\n공연장 지원함')
const inbox = await call(venueToken, 'applications', { venueId: VENUE_ID })
ok('지원이 공연장 지원함에 섭니다', (inbox.data?.applications || []).length === 1, inbox.data)
ok(
  '어느 동아리가 어느 공연으로 오는지 적혀 있습니다',
  inbox.data?.applications?.[0]?.clubName === '멜로딕' &&
    inbox.data?.applications?.[0]?.showTitle === '겨울 정기공연',
  inbox.data?.applications?.[0],
)

const peek = await call(otherToken, 'applications', { venueId: VENUE_ID })
ok('남의 지원함은 안 열립니다', peek.status === 403, peek.data)

const mineDays = await call(venueToken, 'mine', { venueId: VENUE_ID })
const mineRow = (mineDays.data?.days || []).find((d) => d.id === dayId)
ok('날마다 지원 수가 셉니다', mineRow?.appliedCount === 1, mineRow)

console.log('\n수락 · 거절')
const stealRespond = await call(otherToken, 'respond', {
  venueId: OTHER_VENUE_ID,
  applicationId,
  accept: true,
})
ok('남의 지원은 못 받습니다', stealRespond.status === 403, stealRespond.data)

const accepted = await call(venueToken, 'respond', { venueId: VENUE_ID, applicationId, accept: true })
ok('공연장이 수락합니다', accepted.data?.application?.status === 'accepted', accepted.data)

const eventSnap = await db.collection(CLUB_EVENTS_COLLECTION).doc('melodic-winter').get()
ok(
  '수락하면 그 공연의 공연장 이름이 채워집니다',
  eventSnap.data()?.venueName === '라디오가가',
  eventSnap.data(),
)

const mine = await call(clubToken, 'my-applications', { clubId: CLUB_ID })
ok(
  '동아리 쪽에서도 수락된 것으로 보입니다',
  mine.data?.applications?.[0]?.status === 'accepted',
  mine.data,
)

const takeBack = await call(clubToken, 'withdraw', { clubId: CLUB_ID, dayId })
ok('수락된 뒤에도 거두는 길은 열려 있습니다', takeBack.status === 200, takeBack.data)
const inbox2 = await call(venueToken, 'applications', { venueId: VENUE_ID })
ok('거둔 지원은 공연장 지원함에서 빠집니다', (inbox2.data?.applications || []).length === 0)

console.log('\n날 지우기')
const reapply = await call(clubToken, 'apply', {
  clubId: CLUB_ID,
  dayId,
  showId: 'melodic-winter',
})
ok('거둔 뒤에 다시 지원할 수 있습니다', reapply.status === 200, reapply.data)

const stealDelete = await call(otherToken, 'delete', { venueId: OTHER_VENUE_ID, dayId })
ok('남의 날은 못 지웁니다', stealDelete.status === 403, stealDelete.data)

await call(venueToken, 'delete', { venueId: VENUE_ID, dayId })
const mineAfter = await call(clubToken, 'my-applications', { clubId: CLUB_ID })
ok(
  '날을 지우면 그 날의 지원도 같이 사라집니다',
  (mineAfter.data?.applications || []).length === 0,
  mineAfter.data,
)

console.log(`\n${ran - failed}/${ran} 통과`)
if (failed > 0) process.exit(1)
