/**
 * 키 없이 앱을 눌러 보는 자리 — 메모리 안 Firestore 위에 띄운 API.
 *
 *   node --import ./scripts/venue-days/register.mjs scripts/venue-days/dev-stub-server.mjs
 *
 * 왜 있는가. 이 작업 가지에는 `.env` 가 없어서 `npm run dev:server` 를 띄워도
 * 서버가 Firestore 에 닿지 못하고 모든 길이 `server_not_configured` 로
 * 떨어집니다. 그러면 「빈 화면」 과 「안 붙은 화면」 을 구별할 수 없고, 올리기
 * 와 수락 같은 **진짜 동작은 하나도 눌러 볼 수 없습니다.** 운영 키를 가져와
 * 쓰면 시험이 운영 데이터를 건드립니다.
 *
 * 그래서 같은 핸들러를 메모리 흉내 위에 올려 띄웁니다. Vite 프록시가
 * `/api` 를 3001 로 보내 주므로(`vite.config.ts`) 앱은 아무것도 모릅니다.
 * 창을 닫으면 데이터도 사라집니다.
 *
 * **운영에는 올라가지 않습니다.** 비밀값은 여기서 가짜로 정하고, 로그인
 * 쪽지를 내주는 `/api/__dev/login` 도 그 가짜 비밀값으로만 서명합니다 —
 * 운영 서버는 그 쪽지를 모릅니다.
 */
process.env.SESSION_TOKEN_SECRET = 'local-dev-stub-secret'
process.env.ADMIN_TOKEN_SECRET = 'local-dev-stub-secret'

import express from 'express'
import cors from 'cors'

const BASE = new URL('../../server/lib/', import.meta.url).href
const { handleClubJoinsRequest, CLUB_MEMBERS_COLLECTION, memberDocId } = await import(
  `${BASE}clubJoinsApi.js`
)
const { handleClubEventsRequest } = await import(`${BASE}clubEventsApi.js`)
const { handleClubsRequest } = await import(`${BASE}clubsApi.js`)
const { handleClubConnectionsRequest } = await import(`${BASE}clubConnectionsApi.js`)
const { handleProfileCardsRequest } = await import(`${BASE}profileCardsApi.js`)
const { handleVenueDaysRequest } = await import(`${BASE}venueDaysApi.js`)
const { issueSessionToken } = await import(`${BASE}sessionToken.js`)
const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
const { CLUB_EVENTS_COLLECTION, CLUBS_COLLECTION } = await import(`${BASE}bandyCore.js`)

const db = getAdminDb()

/** 눌러 볼 사람 둘 — 공연장 운영진 하나, 동아리 운영진 하나 */
const PEOPLE = {
  venue: {
    uid: 'devstub_venue',
    clubId: 'venue-dev-hall',
    clubName: '개발용 공연장',
    kind: 'venue',
    nickname: '공연장 사장',
  },
  club: {
    uid: 'devstub_club',
    clubId: 'dev-club',
    clubName: '개발용 밴드',
    kind: 'club',
    nickname: '밴드 회장',
    school: '광운대학교',
  },
}

async function seed() {
  for (const who of Object.values(PEOPLE)) {
    await db
      .collection(CLUB_MEMBERS_COLLECTION)
      .doc(memberDocId(who.clubId, who.uid))
      .set({
        clubId: who.clubId,
        clubName: who.clubName,
        userId: who.uid,
        name: who.nickname,
        initial: who.clubName.slice(0, 1),
        school: who.school || '',
        kind: who.kind,
        role: 'manager',
        joinedAt: Date.now(),
      })
  }
  await db.collection(CLUBS_COLLECTION).doc(PEOPLE.club.clubId).set({
    name: PEOPLE.club.clubName,
    university: '광운대학교',
    category: 'band',
    status: 'approved',
    kind: 'club',
  })
  await db.collection(CLUB_EVENTS_COLLECTION).doc('dev-show-1').set({
    clubId: PEOPLE.club.clubId,
    clubName: PEOPLE.club.clubName,
    title: '개발용 겨울 공연',
    startsAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
    venueName: '',
    price: 10000,
    capacity: 60,
    stage: 'draft',
    status: 'upcoming',
  })
}

await seed()

const app = express()
app.use(express.json())
app.use(cors())

app.post('/api/club-joins', handleClubJoinsRequest)
app.post('/api/club-events', handleClubEventsRequest)
app.post('/api/clubs', handleClubsRequest)
app.post('/api/club-connections', handleClubConnectionsRequest)
app.post('/api/profile-cards', handleProfileCardsRequest)
app.post('/api/venue-days', handleVenueDaysRequest)

/**
 * 브라우저가 쓸 쪽지와 소속을 한 번에 내줍니다.
 *
 *   /api/__dev/login?as=venue   공연장 운영진
 *   /api/__dev/login?as=club    동아리 운영진
 *
 * 돌려주는 JSON 을 그대로 localStorage 에 넣으면 그 사람으로 앱이 열립니다.
 * 브라우저 콘솔에서 쓰기 쉽게 `apply` 라는 글자도 같이 넣어 둡니다.
 */
app.get('/api/__dev/login', (req, res) => {
  const who = PEOPLE[req.query.as === 'venue' ? 'venue' : 'club']
  const token = issueSessionToken(who.uid)
  const user = {
    id: who.uid,
    provider: 'kakao',
    nickname: who.nickname,
    school: who.school || '',
    department: '',
    onboarded: true,
    initial: who.nickname.slice(0, 1),
    phone: '01000000000',
  }
  const membership = {
    kind: who.kind,
    clubId: who.clubId,
    clubName: who.clubName,
    role: 'manager',
    code: 'DEVCODE',
  }
  res.json({
    ok: true,
    token,
    user,
    membership,
    apply: [
      `localStorage.setItem('bandy.lightui.token', ${JSON.stringify(token)})`,
      `localStorage.setItem('bandy.lightui.user', ${JSON.stringify(JSON.stringify(user))})`,
      `localStorage.setItem('bandy.lightui.membership', ${JSON.stringify(JSON.stringify(membership))})`,
      `localStorage.setItem('bandy.lightui.memberships', ${JSON.stringify(JSON.stringify([membership]))})`,
      `localStorage.setItem('bandy.lightui.activeClub', ${JSON.stringify(who.clubId)})`,
      'location.reload()',
    ].join('; '),
  })
})

const port = Number(process.env.PORT || 3001)
app.listen(port, () => {
  console.log(`[dev-stub] 메모리 API 가 http://localhost:${port} 에서 돕니다`)
  console.log('[dev-stub] 로그인: /api/__dev/login?as=venue 또는 ?as=club')
})
