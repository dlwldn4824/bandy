/**
 * 동아리 가입이 **두 사람 사이에서** 끝까지 도는지 봅니다.
 *
 * 전에는 신청과 승인이 둘 다 기기 안(localStorage)에 있어서, 같은 기기에서만
 * 가입이 끝났습니다. 다른 두 사람이 각자 폰으로 들어오면 신청이 서로에게
 * 보이지 않았습니다. 그래서 여기서 보는 것은 하나입니다 — A 가 신청하고
 * **B 가 승인했을 때 A 쪽에 소속이 생기는가.**
 *
 * 같이 지키는 것들: 남의 신청함은 안 열린다, 자기 신청은 자기가 못 받는다,
 * 까닭 없이는 거절되지 않는다, 운영진은 0명이 될 수 없다, 생성은 동아리가
 * 아니라 밴디가 확인한다 (이름 선점 때문입니다).
 *
 *   node --import ./scripts/club-join/register.mjs scripts/club-join/test.mjs
 *
 * 비밀값은 여기서 직접 정합니다 — `.env` 는 읽지 않고, Firestore 는
 * 메모리 흉내를 씁니다 (stub-firestore.mjs).
 */
process.env.SESSION_TOKEN_SECRET = 'local-test-secret-for-join-flow'
process.env.ADMIN_TOKEN_SECRET = 'local-test-secret-for-join-flow'

/*
  포스터 주소를 거르는 쪽이 연결 주소에서 프로젝트 이름을 읽습니다.
  시험이 진짜 통에 올리지는 않지만, 설정이 없으면 모든 주소를 버리므로
  「우리 주소는 받는다」 를 볼 수 없습니다. 가짜 주소를 하나 둡니다 —
  슈퍼베이스 모드로 돌 때는 진짜 값이 이미 들어 있어 건드리지 않습니다.
*/
if (!process.env.SUPABASE_DB_URL) {
  process.env.SUPABASE_DB_URL =
    'postgresql://postgres.testproject:x@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres'
}

const BASE = new URL('../../server/lib/', import.meta.url).href
const { handleClubJoinsRequest } = await import(`${BASE}clubJoinsApi.js`)
const { bucketNameOrEmpty: storageHost, clubFolder } = await import(`${BASE}posterUpload.js`)
/**
 * 우리 통의 주소를 짓습니다.
 *
 * 통 이름이나 칸 이름을 여기 박아 두면 저장소를 옮길 때 같이 틀어집니다.
 * 특히 칸 이름은 동아리 id 를 그대로 쓰지 않습니다 — 슈퍼베이스가 파일
 * 이름에 한글을 안 받아서 ASCII 로 바꿔 씁니다.
 */
const ourPoster = (folder, clubId, file) =>
  `https://${storageHost()}/storage/v1/object/public/bandy/${folder}/${clubFolder(clubId)}/${file}`
const { handleClubEventsRequest } = await import(`${BASE}clubEventsApi.js`)
const { handleClubRecruitsRequest } = await import(`${BASE}clubRecruitsApi.js`)
const { handleSafetyRequest } = await import(`${BASE}safetyApi.js`)
const { issueSessionToken } = await import(`${BASE}sessionToken.js`)
const { issueAdminToken } = await import(`${BASE}adminToken.js`)

const A = 'kakao_applicant'
const B = 'kakao_manager'
const tokenA = issueSessionToken(A)
const tokenB = issueSessionToken(B)
const admin = issueAdminToken()

async function call(token, action, body = {}) {
  const req = { method: 'POST', headers: { authorization: token ? `Bearer ${token}` : '' }, body: { action, ...body } }
  let out = {}
  const res = {
    status(code) { out.status = code; return res },
    json(data) { out.data = data; return res },
  }
  await handleClubJoinsRequest(req, res)
  return out
}

/** 공연 쪽 길. 같은 신원을 쓰는지 보려고 같은 토큰으로 부릅니다 */
async function callEv(token, action, body = {}) {
  return callAny(handleClubEventsRequest, token, action, body)
}

/** 모집 글 쪽 길 */
async function callRc(token, action, body = {}) {
  return callAny(handleClubRecruitsRequest, token, action, body)
}

/** 신고 쪽 길 */
async function callSf(token, action, body = {}) {
  return callAny(handleSafetyRequest, token, action, body)
}

/**
 * 길 하나를 부릅니다.
 *
 * 길마다 이 열 줄을 베껴 쓰고 있었습니다. 길이 다섯이 되면 베낀 것이
 * 다섯 벌이고, 그 중 하나만 고치게 됩니다.
 */
async function callAny(handler, token, action, body) {
  const req = { method: 'POST', headers: { authorization: token ? `Bearer ${token}` : '' }, body: { action, ...body } }
  let out = {}
  const res = {
    status(code) { out.status = code; return res },
    json(data) { out.data = data; return res },
  }
  await handler(req, res)
  return out
}
let fails = 0
function check(label, r, want) {
  const ok = r.status === want
  if (!ok) fails++
  console.log(`${ok ? '✓' : '✗'} ${label}  →  ${r.status} ${JSON.stringify(r.data)}`)
  return r
}

console.log('\n── 토큰 ──')
check('쪽지 없이 부르기', await call(null, 'mine'), 401)
check('알 수 없는 동작', await call(tokenA, 'nope'), 400)

console.log('\n── 1. B 가 동아리를 등록 — 기다림 없이 운영자 ──')
const made = check('claim(B)', await call(tokenB, 'claim', { clubName: '테스트동아리', school: '테스트대', userName: '받는사람', userInitial: '받' }), 200)
const clubId = made.data.membership.clubId
console.log('  →', JSON.stringify(made.data.membership))
check('membership(B) — 바로 운영자', await call(tokenB, 'membership'), 200)
check('같은 이름을 남이 또 등록', await call(tokenA, 'claim', { clubName: '테스트동아리', school: '테스트대' }), 409)
check('내가 또 등록 — 소속을 돌려줌', await call(tokenB, 'claim', { clubName: '테스트동아리', school: '테스트대' }), 200)

console.log('\n── 2. A 가 참여 신청 (팔로우가 아니라 승인) ──')
const sent = check('create(A)', await call(tokenA, 'create', { kind: 'join', clubId, clubName: '테스트동아리', school: '테스트대', userName: '신청자', userInitial: '신' }), 200)
const joinId = sent.data.request.id
check('mine(A) — 대기 중', await call(tokenA, 'mine'), 200)
check('membership(A) — 아직 없음', await call(tokenA, 'membership'), 200)

console.log('\n── 3. 막아야 하는 길 ──')
check('A 가 남의 신청함 열기', await call(tokenA, 'inbox', { clubId }), 403)
check('A 가 자기 신청을 자기가 승인', await call(tokenA, 'decide', { requestId: joinId, state: 'approved' }), 403)
check('A 가 남의 명단 보기', await call(tokenA, 'members', { clubId }), 403)
check('까닭 없는 거절', await call(tokenB, 'decide', { requestId: joinId, state: 'rejected' }), 400)
check('A 가 남의 역할 바꾸기', await call(tokenA, 'set-role', { clubId, userId: B, role: 'member' }), 403)

console.log('\n── 4. B 가 신청함에서 받아 줌 ──')
const inbox = check('inbox(B)', await call(tokenB, 'inbox', { clubId }), 200)
console.log('  신청함:', inbox.data.requests.map((r) => `${r.userName}(${r.state})`).join(', '))
check('decide 승인', await call(tokenB, 'decide', { requestId: joinId, state: 'approved' }), 200)
check('두 번 승인', await call(tokenB, 'decide', { requestId: joinId, state: 'approved' }), 409)

console.log('\n── 5. A 의 기기에 소속이 생겼는가 ──')
const mA = check('membership(A)', await call(tokenA, 'membership'), 200)
console.log('  →', JSON.stringify(mA.data.membership))
const list = check('members(B)', await call(tokenB, 'members', { clubId }), 200)
console.log('  명단:', list.data.members.map((m) => `${m.name}/${m.role}`).join(', '))

console.log('\n── 5.5 동아리 소개 ──')
check('부원이 고치려 들면', await call(tokenA, 'profile-save', { clubId, intro: '남이 고침' }), 403)
const saved = check('운영진이 소개·링크·창단', await call(tokenB, 'profile-save', {
  clubId,
  tagline: '노원에서 치는 밴드',
  intro: '2주에 한 번 합주하고, 학기마다 정기공연을 합니다.',
  instagram: '@noeul_band',
  youtube: 'https://www.youtube.com/@noeulband',
  foundedYear: 2019,
}), 200)
console.log('  →', JSON.stringify({ tagline: saved.data.club.tagline, instagram: saved.data.club.instagram, youtube: saved.data.club.youtube, foundedYear: saved.data.club.foundedYear }))
const unknown = check('창단을 모르겠다고 두면', await call(tokenB, 'profile-save', { clubId, foundedYear: null, instagram: '@noeul_band' }), 200)
console.log('  foundedYear:', unknown.data.club.foundedYear)
const bad = check('엉뚱한 주소를 넣으면', await call(tokenB, 'profile-save', { clubId, instagram: 'https://evil.example.com/x', youtube: '아무말', foundedYear: 1800 }), 200)
console.log('  버려짐 →', JSON.stringify({ instagram: bad.data.club.instagram, youtube: bad.data.club.youtube, foundedYear: bad.data.club.foundedYear }))
check('부원이 읽는 건 됨', await call(tokenA, 'profile', { clubId }), 200)

console.log('\n── 6. 학교 딱지 ──')
check('학교 메일이 아니면', await call(tokenB, 'verify-school-send', { clubId, email: 'nuri@gmail.com' }), 400)
check('부원이 인증을 걸면', await call(tokenA, 'verify-school-send', { clubId, email: 'a@kw.ac.kr' }), 403)
const sentMail = check('운영자가 학교 메일로', await call(tokenB, 'verify-school-send', { clubId, email: 'a@kw.ac.kr' }), 200)
console.log('  도메인:', sentMail.data.domain, '· 코드는 메일 설정이 없어 화면으로:', Boolean(sentMail.data.devCode))
check('틀린 코드', await call(tokenB, 'verify-school-check', { clubId, code: '000000' }), 400)
const done = check('맞는 코드', await call(tokenB, 'verify-school-check', { clubId, code: sentMail.data.devCode }), 200)
console.log('  →', JSON.stringify(done.data))
check('두 번 인증', await call(tokenB, 'verify-school-send', { clubId, email: 'a@kw.ac.kr' }), 409)
const adminView = check('밴디가 보는 인증 기록', await call(admin, 'admin-verifications'), 200)
console.log('  기록:', JSON.stringify(adminView.data.verifications))

console.log('\n── 7. 운영진 0명 막기 · 운영진 한도 ──')
check('마지막 운영진 내리기', await call(tokenB, 'set-role', { clubId, userId: B, role: 'member' }), 409)
check('마지막 운영진이 그냥 나가기', await call(tokenB, 'leave', { clubId }), 409)
check('A 를 운영진으로 올리기', await call(tokenB, 'set-role', { clubId, userId: A, role: 'manager' }), 200)
check('이제 B 가 내려감', await call(tokenB, 'set-role', { clubId, userId: B, role: 'member' }), 200)

// 한도까지 채워 봅니다 — 지금 운영진은 A 하나입니다
for (let i = 0; i < 10; i++) {
  const uid = `kakao_extra_${i}`
  await call(issueSessionToken(uid), 'create', { kind: 'join', clubId, clubName: '테스트동아리', school: '테스트대', userName: `부원${i}`, userInitial: '부' })
  const row = await call(tokenA, 'inbox', { clubId })
  const pending = row.data.requests.find((r) => r.state === 'pending')
  await call(tokenA, 'decide', { requestId: pending.id, state: 'approved' })
  const up = await call(tokenA, 'set-role', { clubId, userId: uid, role: 'manager' })
  // A + i + 1 번째 운영진. 열 번째까지는 되고 열한 번째가 막혀야 합니다.
  if (i < 9 && up.status !== 200) { console.log(`✗ ${i + 2}번째 운영진이 막힘`); fails++ }
  if (i === 9) check('11번째 운영진 (한도 10)', up, 409)
}

console.log('\n── 8. 이미 부원인데 또 신청 ──')
const again = check('create(A) 다시', await call(tokenA, 'create', { kind: 'join', clubId, clubName: '테스트동아리', school: '테스트대' }), 200)
console.log('  alreadyMember:', again.data.alreadyMember)

console.log('\n── 9. 팔로우 — 부원과 다른 길 ──')
check('처음엔 아무것도 안 챔', await call(tokenA, 'following', {}), 200)
check('팔로우', await call(tokenA, 'follow', { clubId: 'other-club', clubName: '남의동아리' }), 200)
const f1 = check('목록에 뜸', await call(tokenA, 'following', {}), 200)
if (f1.data.clubs?.length !== 1) { console.log('  ✗ 1곳이어야 하는데', f1.data.clubs?.length); fails++ }
else console.log('  1곳:', f1.data.clubs[0].clubName)
check('두 번 눌러도 하나', await call(tokenA, 'follow', { clubId: 'other-club', clubName: '남의동아리' }), 200)
const f2 = await call(tokenA, 'following', {})
if (f2.data.clubs?.length !== 1) { console.log('  ✗ 두 번 담겼습니다:', f2.data.clubs?.length); fails++ }
else console.log('  두 번 눌러도 1곳')
check('팔로우해도 부원은 아님', await call(tokenA, 'membership', {}), 200)
const m = await call(tokenA, 'membership', {})
if (m.data.memberships?.some((x) => x.clubId === 'other-club')) { console.log('  ✗ 팔로우가 소속이 됐습니다'); fails++ }
else console.log('  소속에는 안 들어감')
check('언팔로우', await call(tokenA, 'unfollow', { clubId: 'other-club' }), 200)
const f3 = await call(tokenA, 'following', {})
if (f3.data.clubs?.length !== 0) { console.log('  ✗ 안 지워짐:', f3.data.clubs?.length); fails++ }
else console.log('  비었음')
check('없는 것을 언팔로우해도 성공', await call(tokenA, 'unfollow', { clubId: 'other-club' }), 200)
check('clubId 없이 팔로우', await call(tokenA, 'follow', {}), 400)

console.log('\n── 10. 공연 올리기: 운영진만, 서버에 ──')
const ev1 = check('운영진(A)이 공연을 올림', await callEv(tokenA, 'club-upsert-event', { clubId, title: '겨울의 소리', startsAt: Date.now() + 7 * 86400000, venueName: '학생회관' }), 200)
const showId = ev1.data.event?.id
console.log('  id:', showId)

// 같은 제목으로 한 번 더. 덮어쓰지 않아야 합니다
const ev2 = await callEv(tokenA, 'club-upsert-event', { clubId, title: '겨울의 소리', startsAt: Date.now() + 14 * 86400000, venueName: '학생회관' })
if (ev2.data.event?.id === showId) { console.log('  ✗ 같은 제목이 앞 공연을 덮어썼습니다'); fails++ }
else console.log('  같은 제목이어도 다른 공연:', ev2.data.event?.id)

const listed = check('목록에 둘', await callEv(tokenA, 'list', { clubId }), 200)
if (listed.data.events?.length !== 2) { console.log('  ✗ 2건이어야 하는데', listed.data.events?.length); fails++ }

// 새 공연은 초안입니다 — 아직 아무에게도 안 보입니다
check('초안은 남에게 안 보임', await callEv(null, 'get', { eventId: showId }), 404)
check('초안이라 예매도 안 받음', await callEv(null, 'reserve', { eventId: showId, name: '관객', phone: '01011112222' }), 409)
check('운영진은 초안을 봄', await callEv(tokenA, 'get', { eventId: showId }), 200)

check('예매 중으로 옮기기', await callEv(tokenA, 'club-set-stage', { clubId, eventId: showId, stage: 'selling' }), 200)
check('이제 누구나 공연을 봄', await callEv(null, 'get', { eventId: showId }), 200)

// 부원 C 를 만듭니다. 승인까지
const C = 'kakao_plain_member'
const tokenC = issueSessionToken(C)
await call(tokenC, 'create', { kind: 'join', clubId, clubName: '테스트동아리', school: '테스트대', userName: '부원', userInitial: '부' })
const inboxC = await call(tokenA, 'inbox', { clubId })
const pendingC = inboxC.data.requests.find((r) => r.userId === C && r.state === 'pending')
await call(tokenA, 'decide', { requestId: pendingC.id, state: 'approved' })

check('부원은 공연을 못 올림', await callEv(tokenC, 'club-upsert-event', { clubId, title: '몰래 올린 공연', startsAt: Date.now() + 86400000 }), 403)
check('부원은 공연을 못 지움', await callEv(tokenC, 'club-delete-event', { clubId, eventId: showId }), 403)
check('남이 우리 공연을 못 지움', await callEv(tokenB, 'club-delete-event', { clubId: 'other-club', eventId: showId }), 404)
check('쪽지 없이 올리기', await callEv(null, 'club-upsert-event', { clubId, title: 'x', startsAt: Date.now() + 86400000 }), 403)

console.log('\n── 11. 포스터 주소 ──')
const badPoster = await callEv(tokenA, 'club-upsert-event', { clubId, eventId: showId, title: '겨울의 소리', startsAt: Date.now() + 7 * 86400000, poster: 'https://evil.example.com/track.gif' })
if (badPoster.data.event?.poster) { console.log('  ✗ 남의 서버 주소가 들어갔습니다:', badPoster.data.event.poster); fails++ }
else console.log('  남의 서버 주소는 버려짐')
const good = ourPoster('posters', clubId, 'b.jpg')
const okPoster = await callEv(tokenA, 'club-upsert-event', { clubId, eventId: showId, title: '겨울의 소리', startsAt: Date.now() + 7 * 86400000, poster: good })
if (okPoster.data.event?.poster !== good) { console.log('  ✗ 우리 주소가 잘렸습니다:', okPoster.data.event?.poster); fails++ }
else console.log('  우리 주소는 통째로 남음 (전에는 8글자로 잘렸습니다)')

check('운영진이 공연을 지움', await callEv(tokenA, 'club-delete-event', { clubId, eventId: showId }), 200)

// 남의 슈퍼베이스 프로젝트도 모양이 똑같습니다 — 호스트만 보면 통과합니다
const otherBucket = `https://attacker.supabase.co/storage/v1/object/public/bandy/posters/${clubFolder(clubId)}/x.jpg`
const ob = await callEv(tokenA, 'club-upsert-event', { clubId, eventId: showId, title: '겨울의 소리', startsAt: Date.now() + 7 * 86400000, poster: otherBucket })
if (ob.data.event?.poster) { console.log('  ✗ 남의 통 주소가 들어갔습니다:', ob.data.event.poster); fails++ }
else console.log('  남의 슈퍼베이스 통 주소는 버려짐')

console.log('\n── 12. 남의 동아리 것에 손대기 ──')
/**
 * 동아리 등록은 누구나, 그 자리에서 운영진입니다. 그러니 「운영진이다」 는
 * 것만으로는 아무것도 보증하지 않습니다. 손대려는 것이 우리 것인지를
 * 봐야 합니다.
 */
const D = 'kakao_outsider'
const tokenD = issueSessionToken(D)
const outside = await call(tokenD, 'claim', { clubName: '남의동아리', school: '남의대', userName: '남', userInitial: '남' })
const otherClub = outside.data.membership.clubId

const victim = await callEv(tokenA, 'club-upsert-event', { clubId, title: '우리 정기공연', startsAt: Date.now() + 30 * 86400000, venueName: '우리 공연장' })
const victimId = victim.data.event.id

check('남이 우리 공연을 덮어쓰기', await callEv(tokenD, 'club-upsert-event', { clubId: otherClub, eventId: victimId, title: '가로챈 공연', startsAt: Date.now() + 86400000 }), 403)
await callEv(tokenA, 'club-set-stage', { clubId, eventId: victimId, stage: 'selling' })
const still = await callEv(null, 'get', { eventId: victimId })
if (still.data.event?.title !== '우리 정기공연') { console.log('  ✗ 제목이 바뀌었습니다:', still.data.event?.title); fails++ }
else console.log('  제목 그대로:', still.data.event.title)
if (still.data.event?.clubId !== clubId) { console.log('  ✗ 주인이 바뀌었습니다:', still.data.event?.clubId); fails++ }
else console.log('  주인 그대로')

check('남이 우리 공연을 지우기', await callEv(tokenD, 'club-delete-event', { clubId: otherClub, eventId: victimId }), 403)

// 남의 칸에 있는 포스터 주소를 자기 공연에 적어 두고 지우면, 남의 포스터가 같이 날아갔습니다
const stolen = ourPoster('posters', clubId, 'ours.jpg')
const sneaky = await callEv(tokenD, 'club-upsert-event', { clubId: otherClub, title: '내 공연', startsAt: Date.now() + 86400000, poster: stolen })
if (sneaky.data.event?.poster) { console.log('  ✗ 남의 칸 포스터 주소가 들어갔습니다:', sneaky.data.event.poster); fails++ }
else console.log('  남의 칸 포스터 주소는 버려짐')

console.log('\n── 13. 단계와 입금 ──')
/**
 * 전에는 둘 다 폰 안에 있었습니다. 그래서 「마감」 을 눌러도 예매가
 * 계속 들어왔고, 「입금 확인」 을 눌러도 관객 표는 안 살아났습니다.
 */
const liveId = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '단계 시험', startsAt: Date.now() + 20 * 86400000, venueName: '소극장' })).data.event.id

check('부원은 단계를 못 옮김', await callEv(tokenC, 'club-set-stage', { clubId, eventId: liveId, stage: 'selling' }), 403)
check('남의 공연 단계를 못 옮김', await callEv(tokenD, 'club-set-stage', { clubId: otherClub, eventId: liveId, stage: 'closed' }), 403)
check('없는 단계', await callEv(tokenA, 'club-set-stage', { clubId, eventId: liveId, stage: '해킹' }), 400)

await callEv(tokenA, 'club-set-stage', { clubId, eventId: liveId, stage: 'selling' })
const booked = check('관객이 예매', await callEv(null, 'reserve', { eventId: liveId, name: '관객하나', phone: '01033334444' }), 200)
const resId = booked.data.reservation?.id
if (booked.data.reservation?.payState !== 'waiting') { console.log('  ✗ 처음은 입금 전이어야 합니다:', booked.data.reservation?.payState); fails++ }
else console.log('  처음 상태: 입금 전')

check('마감하면 예매를 안 받음', await callEv(tokenA, 'club-set-stage', { clubId, eventId: liveId, stage: 'closed' }), 200)
check('마감 뒤 예매', await callEv(null, 'reserve', { eventId: liveId, name: '늦은관객', phone: '01055556666' }), 409)
check('다시 열기', await callEv(tokenA, 'club-set-stage', { clubId, eventId: liveId, stage: 'selling' }), 200)
check('다시 열면 받음', await callEv(null, 'reserve', { eventId: liveId, name: '늦은관객', phone: '01055556666' }), 200)

console.log('  ── 입금 ──')
check('확인 전에 입장시키기', await callEv(tokenA, 'mark-attended', { clubId, reservationId: resId }), 409)
check('이름이 다르면 「보냈어요」 안 됨', await callEv(null, 'report-paid', { eventId: liveId, name: '남의이름', phone: '01033334444' }), 404)
const rep = check('관객이 「보냈어요」', await callEv(null, 'report-paid', { eventId: liveId, name: '관객하나', phone: '01033334444' }), 200)
if (rep.data.reservation?.payState !== 'reported') { console.log('  ✗ reported 여야 합니다'); fails++ }
check('관객은 스스로 확인 못 함', await callEv(null, 'club-confirm-paid', { clubId, reservationId: resId }), 403)
check('부원도 확인 못 함', await callEv(tokenC, 'club-confirm-paid', { clubId, reservationId: resId }), 403)
const con = check('운영진이 확인', await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: resId }), 200)
if (con.data.reservation?.payState !== 'confirmed') { console.log('  ✗ confirmed 여야 합니다'); fails++ }
check('잘못 누른 확인 물리기', await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: resId, paid: false }), 200)
await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: resId })
const ent = check('이제 입장', await callEv(tokenA, 'mark-attended', { clubId, reservationId: resId }), 200)
if (ent.data.reservation?.payState !== 'entered') { console.log('  ✗ entered 여야 합니다'); fails++ }
if (ent.data.reservation?.status !== 'attended') { console.log('  ✗ 옛 칸도 같이 적혀야 합니다:', ent.data.reservation?.status); fails++ }
else console.log('  두 칸이 같이 적힘')

check('취소', await callEv(null, 'cancel', { eventId: liveId, name: '늦은관객', phone: '01055556666' }), 200)
const after = await callEv(null, 'my-reservations', { name: '늦은관객', phone: '01055556666' })
const one = after.data.reservations?.[0]
if (one && one.payState !== 'cancelled') { console.log('  ✗ 취소가 payState 에 안 적혔습니다:', one.payState); fails++ }
else console.log('  취소도 두 칸에 같이')


console.log('\n── 14. 계정 삭제 ──')
/**
 * 전에는 삭제가 화면에서 로그아웃하는 것뿐이었습니다. 서버에는 소속·
 * 팔로우·예매가 그대로 남았습니다. 여기서 보는 것은 둘입니다 —
 * **혼자 만든 동아리는 같이 지워지는가**, **부원이 있으면 남는가.**
 */

// 혼자 만든 동아리. 부원이 나 하나라 넘겨줄 사람이 없습니다.
const E = 'kakao_solo_owner'
const tokenE = issueSessionToken(E)
const solo = check('E 가 혼자 동아리를 등록', await call(tokenE, 'claim', { clubName: '혼자밴드', school: '혼자대', userName: '혼자', userInitial: '혼' }), 200)
const soloId = solo.data.membership.clubId
await call(tokenE, 'me-save', { nickname: '혼자', school: '혼자대', onboarded: true })
await callEv(tokenE, 'club-upsert-event', { clubId: soloId, title: '혼자 공연', startsAt: Date.now() + 10 * 86400000 })
await callEv(tokenE, 'club-upsert-event', { clubId: soloId, title: '혼자 공연 둘', startsAt: Date.now() + 20 * 86400000 })
await call(tokenE, 'follow', { clubId, clubName: '테스트동아리' })
// 남이 그 동아리를 챔하고, 참여 신청도 보내 뒀습니다
await call(tokenC, 'follow', { clubId: soloId, clubName: '혼자밴드' })
await call(tokenC, 'create', { kind: 'join', clubId: soloId, clubName: '혼자밴드', school: '혼자대', userName: '부원', userInitial: '부' })

const mineBefore = await callEv(tokenE, 'list', { clubId: soloId })
if (mineBefore.data.events?.length !== 2) { console.log('  ✗ 지우기 전 공연이 2건이어야 하는데', mineBefore.data.events?.length); fails++ }

const pre = check('삭제 전에 미리 보기', await call(tokenE, 'delete-account-preview'), 200)
console.log('  →', JSON.stringify(pre.data.preview))
const going = pre.data.preview.clubsRemoved
if (going?.length !== 1 || going[0].clubId !== soloId) { console.log('  ✗ 같이 지워질 동아리가 안 잡혔습니다'); fails++ }
else if (going[0].eventCount !== 2) { console.log('  ✗ 공연 개수가 2개여야 하는데', going[0].eventCount); fails++ }
else console.log(`  같이 지워짐: ${going[0].clubName} · 공연 ${going[0].eventCount}개`)
if (pre.data.preview.follows !== 1) { console.log('  ✗ 팔로우 1곳이어야 하는데', pre.data.preview.follows); fails++ }

check('E 가 계정을 지움', await call(tokenE, 'delete-account'), 200)

check('지운 뒤 내 줄 (users)', await call(tokenE, 'me'), 200)
const meGone = await call(tokenE, 'me')
if (meGone.data.user !== null) { console.log('  ✗ users 줄이 남았습니다:', JSON.stringify(meGone.data.user)); fails++ }
else console.log('  users 줄 지워짐')
const mGone = await call(tokenE, 'membership')
if (mGone.data.memberships?.length !== 0) { console.log('  ✗ 소속이 남았습니다:', mGone.data.memberships?.length); fails++ }
else console.log('  소속 지워짐')
const fGone = await call(tokenE, 'following')
if (fGone.data.clubs?.length !== 0) { console.log('  ✗ 팔로우가 남았습니다:', fGone.data.clubs?.length); fails++ }
else console.log('  팔로우 지워짐')

// 동아리 문서가 정말 지워졌는지 — 같은 이름을 다시 등록할 수 있어야 합니다
const G = 'kakao_rebuilder'
const tokenG = issueSessionToken(G)
const retaken = check('같은 이름을 다시 등록 (동아리 문서가 지워졌습니다)', await call(tokenG, 'claim', { clubName: '혼자밴드', school: '혼자대', userName: '새주인', userInitial: '새' }), 200)
if (retaken.data.membership?.clubId !== soloId) { console.log('  ✗ 같은 자리가 아닙니다:', retaken.data.membership?.clubId); fails++ }
const evGone = await callEv(tokenG, 'list', { clubId: soloId })
if (evGone.data.events?.length !== 0) { console.log('  ✗ 공연이 남았습니다:', evGone.data.events?.length); fails++ }
else console.log('  그 동아리의 공연도 같이 지워짐')
const inboxGone = await call(tokenG, 'inbox', { clubId: soloId })
if (inboxGone.data.requests?.length !== 0) { console.log('  ✗ 죽은 신청이 남았습니다:', inboxGone.data.requests?.length); fails++ }
else console.log('  갈 곳 없는 신청도 같이 지워짐')
const cFollows = await call(tokenC, 'following')
if (cFollows.data.clubs?.some((x) => x.clubId === soloId)) { console.log('  ✗ 지워진 동아리를 아직 챔하고 있습니다'); fails++ }
else console.log('  그 동아리를 챔한 기록도 같이 지워짐')

console.log('  ── 부원이 있으면 동아리는 남습니다 ──')
// C 는 「테스트동아리」 의 그냥 부원입니다. 운영진이 여럿 남아 있습니다.
await callEv(null, 'reserve', { eventId: liveId, name: '부원', phone: '01077778888' })
const preC = check('부원 C 의 미리 보기', await call(tokenC, 'delete-account-preview', { phone: '010-7777-8888' }), 200)
console.log('  →', JSON.stringify(preC.data.preview))
if (preC.data.preview.clubsRemoved?.length !== 0) { console.log('  ✗ 부원이 있는 동아리가 지워질 목록에 들었습니다'); fails++ }
if (!preC.data.preview.clubsLeft?.some((x) => x.clubId === clubId)) { console.log('  ✗ 소속만 떼는 목록에 없습니다'); fails++ }
if (preC.data.preview.reservationsRemoved !== 1) { console.log('  ✗ 지워질 예매가 1건이어야 하는데', preC.data.preview.reservationsRemoved); fails++ }

check('C 가 계정을 지움', await call(tokenC, 'delete-account', { phone: '010-7777-8888' }), 200)
check('동아리는 그대로 (이름이 아직 잡혀 있습니다)', await call(tokenG, 'claim', { clubName: '테스트동아리', school: '테스트대' }), 409)
const roster = check('명단에서 C 만 빠짐', await call(tokenA, 'members', { clubId }), 200)
if (roster.data.members?.some((x) => x.userId === C)) { console.log('  ✗ C 가 명단에 남았습니다'); fails++ }
else console.log(`  남은 부원 ${roster.data.members?.length}명 — 동아리는 살아 있음`)
const resGone = await callEv(null, 'my-reservations', { name: '부원', phone: '01077778888' })
if (resGone.data.reservations?.length !== 0) { console.log('  ✗ 예매가 남았습니다:', resGone.data.reservations?.length); fails++ }
else console.log('  아직 안 지난 공연의 예매는 지워짐')

console.log('  ── 넘길 사람이 없으면 막지 않고 동아리를 닫습니다 ──')
/**
 * 전에는 여기서 화면이 「동아리를 닫으려면 문의해 주세요」 라고 했습니다.
 * 밴디에는 문의 창구가 없어서 막아 놓고 길이 없었고, 서버는 그냥 나가게
 * 두어서 주인 없는 동아리가 남았습니다. 둘 다 고칩니다.
 */
await callEv(tokenG, 'club-upsert-event', { clubId: soloId, title: '닫기 전 공연', startsAt: Date.now() + 5 * 86400000 })
const lp = check('나가기 미리 보기', await call(tokenG, 'leave-preview', { clubId: soloId }), 200)
console.log('  →', JSON.stringify(lp.data.plan))
if (lp.data.plan?.closesClub !== true) { console.log('  ✗ 동아리가 닫힌다고 알려 주지 않았습니다'); fails++ }
if (lp.data.plan?.eventCount !== 1) { console.log('  ✗ 공연 개수가 1개여야 하는데', lp.data.plan?.eventCount); fails++ }
const closed = check('혼자면 그냥 나가짐', await call(tokenG, 'leave', { clubId: soloId }), 200)
if (!closed.data.closedClub) { console.log('  ✗ 동아리가 같이 닫혔다고 안 돌려줬습니다'); fails++ }
else console.log(`  같이 닫힘: ${closed.data.closedClub.clubName} · 공연 ${closed.data.closedClub.eventCount}개`)
const K = 'kakao_after_close'
const tokenK = issueSessionToken(K)
check('닫힌 뒤 같은 이름을 다시 등록', await call(tokenK, 'claim', { clubName: '혼자밴드', school: '혼자대', userName: '또다른', userInitial: '또' }), 200)
const evClosed = await callEv(tokenK, 'list', { clubId: soloId })
if (evClosed.data.events?.length !== 0) { console.log('  ✗ 닫힌 동아리의 공연이 남았습니다:', evClosed.data.events?.length); fails++ }
else console.log('  닫힌 동아리의 공연도 같이 지워짐')

console.log('  ── 마지막 운영진인데 부원이 남아 있으면 ──')
const H = 'kakao_last_manager'
const I = 'kakao_only_member'
const tokenH = issueSessionToken(H)
const tokenI = issueSessionToken(I)
const twoClub = await call(tokenH, 'claim', { clubName: '둘이밴드', school: '둘이대', userName: '운영', userInitial: '운' })
const twoId = twoClub.data.membership.clubId
await call(tokenI, 'create', { kind: 'join', clubId: twoId, clubName: '둘이밴드', school: '둘이대', userName: '부원', userInitial: '부' })
const twoInbox = await call(tokenH, 'inbox', { clubId: twoId })
await call(tokenH, 'decide', { requestId: twoInbox.data.requests.find((r) => r.state === 'pending').id, state: 'approved' })

const preH = check('미리 보기가 먼저 알려 줌', await call(tokenH, 'delete-account-preview'), 200)
if (preH.data.preview.handOverFirst?.length !== 1) { console.log('  ✗ 넘길 사람을 골라야 하는 동아리가 안 잡혔습니다'); fails++ }
else console.log('  먼저 넘겨야 하는 동아리:', preH.data.preview.handOverFirst[0].clubName)
check('넘기지 않고 지우면 막힘', await call(tokenH, 'delete-account'), 409)
check('운영을 넘기고 나감', await call(tokenH, 'hand-over-and-leave', { clubId: twoId, toUserId: I }), 200)
check('이제 지워짐', await call(tokenH, 'delete-account'), 200)
const twoLeft = await call(tokenI, 'membership')
if (!twoLeft.data.memberships?.some((x) => x.clubId === twoId)) { console.log('  ✗ 넘겨받은 사람의 동아리가 사라졌습니다'); fails++ }
else console.log('  넘겨받은 사람과 동아리는 그대로')

console.log('\n── 15. 적은 글이 정말 남는가 — 모집 글 ──')
/**
 * S5 의 「올리기」 가 임시 저장을 **지우고** 동아리 목록으로 나갔습니다.
 * 글은 아무 데도 안 올라갔습니다. 여기서 보는 것은 하나입니다 —
 * **올린 글이 남의 화면에 보이는가.**
 */
check('쪽지 없이 올리기', await callRc(null, 'upsert', { clubId, title: '몰래 올리기', need: 3 }), 403)
check('부원이 올리기', await callRc(tokenB, 'upsert', { clubId, title: '부원이 올리기', need: 3 }), 403)
check('제목 없이 올리기', await callRc(tokenA, 'upsert', { clubId, need: 3 }), 400)
check('알 수 없는 동작', await callRc(tokenA, '해킹', { clubId }), 400)

const put = check('운영진이 올림', await callRc(tokenA, 'upsert', {
  clubId,
  clubName: '테스트동아리',
  title: '연합 공연 같이 할 팀 3팀 구해요',
  when: '2027. 03 중 (협의 가능)',
  venueKind: 'own',
  venueName: '몽향',
  need: 4,
  joined: 1,
  about: '2주에 한 번 합주합니다. 아무 장르나 환영이에요.',
}), 200)
const recruitId = put.data.post?.id
console.log('  →', JSON.stringify({ id: recruitId, short: put.data.post?.short, fee: put.data.post?.feePerTeam }))
if (put.data.post?.short !== 3) { console.log('  ✗ 3팀 더 필요해야 하는데', put.data.post?.short); fails++ }
if (put.data.post?.feePerTeam !== 50000) { console.log('  ✗ 참가비는 팀당 5만 원 고정입니다:', put.data.post?.feePerTeam); fails++ }

// 올린 글이 남의 화면에 보여야 올린 것입니다
const seen = check('남이 목록에서 봄 (로그인 없이도)', await callRc(null, 'list'), 200)
if (!seen.data.posts?.some((x) => x.id === recruitId)) { console.log('  ✗ 올린 글이 목록에 없습니다'); fails++ }
else console.log('  올린 글이 목록에 있음:', seen.data.posts.find((x) => x.id === recruitId).title)
const onePost = check('한 장만 읽기', await callRc(null, 'get', { recruitId }), 200)
if (onePost.data.post?.venueName !== '몽향') { console.log('  ✗ 공연장이 안 남았습니다:', onePost.data.post?.venueName); fails++ }

check('남이 우리 글을 고치기', await callRc(tokenD, 'upsert', { clubId: otherClub, recruitId, title: '가로챈 모집' }), 403)
check('남이 우리 글을 닫기', await callRc(tokenD, 'close', { clubId: otherClub, recruitId }), 403)
check('남이 우리 글을 지우기', await callRc(tokenD, 'delete', { clubId: otherClub, recruitId }), 403)
const stillOurs = await callRc(null, 'get', { recruitId })
if (stillOurs.data.post?.title !== '연합 공연 같이 할 팀 3팀 구해요') { console.log('  ✗ 제목이 바뀌었습니다:', stillOurs.data.post?.title); fails++ }
else console.log('  제목 그대로')

const fixed = check('우리가 고침', await callRc(tokenA, 'upsert', { clubId, recruitId, title: '연합 공연 같이 할 팀 2팀 구해요', need: 3, joined: 1, venueKind: 'bandy' }), 200)
if (fixed.data.post?.need !== 3) { console.log('  ✗ 팀 수가 안 고쳐졌습니다:', fixed.data.post?.need); fails++ }
// 「밴디 빈 날에서 연결」 로 바꾸면 공연장 이름은 비어야 합니다 — 안 잡힌 자리를 잡힌 것처럼 두지 않습니다
if (fixed.data.post?.venueName) { console.log('  ✗ 밴디 연결인데 공연장 이름이 남았습니다:', fixed.data.post.venueName); fails++ }
else console.log('  밴디 연결로 바꾸니 공연장 이름이 비워짐')

const shut = check('모집 닫기', await callRc(tokenA, 'close', { clubId, recruitId }), 200)
if (shut.data.post?.status !== 'closed') { console.log('  ✗ 안 닫혔습니다:', shut.data.post?.status); fails++ }
const afterShut = await callRc(null, 'list')
if (afterShut.data.posts?.some((x) => x.id === recruitId)) { console.log('  ✗ 닫은 글이 목록에 남았습니다'); fails++ }
else console.log('  닫은 글은 목록에서 빠짐')
const ourList = check('우리 글 목록에는 남음', await callRc(tokenA, 'mine', { clubId }), 200)
if (!ourList.data.posts?.some((x) => x.id === recruitId)) { console.log('  ✗ 우리 글 목록에서도 사라졌습니다'); fails++ }
check('잘못 닫은 것 되돌리기', await callRc(tokenA, 'close', { clubId, recruitId, open: true }), 200)
const reopened = await callRc(null, 'list')
if (!reopened.data.posts?.some((x) => x.id === recruitId)) { console.log('  ✗ 다시 열었는데 목록에 없습니다'); fails++ }
else console.log('  다시 열면 목록에 돌아옴')

// 다 모인 글은 닫지 않아도 목록에서 빠집니다 — 「0팀 더 필요」 가 서 있으면 안 됩니다
await callRc(tokenA, 'upsert', { clubId, recruitId, title: '다 모였음', need: 3, joined: 3 })
const full = await callRc(null, 'list')
if (full.data.posts?.some((x) => x.id === recruitId)) { console.log('  ✗ 다 모인 글이 목록에 서 있습니다'); fails++ }
else console.log('  다 모인 글은 목록에서 빠짐')

check('우리가 지움', await callRc(tokenA, 'delete', { clubId, recruitId }), 200)
check('지운 뒤 읽기', await callRc(null, 'get', { recruitId }), 404)

console.log('\n── 16. 적은 글이 정말 남는가 — 방명록 ──')
/**
 * P6 의 「남기기」 가 `navigate` 뿐이었습니다. 공연장에서 적은 말이 한
 * 글자도 안 남았습니다 — 뒤로 가는 단추에 「남기기」 라고 적어 둔 것과
 * 같았습니다.
 */
// liveId 는 13번에서 「예매 중」 으로 열어 둔 공연입니다
check('쪽지 없이 남기기', await callEv(null, 'guestbook-add', { eventId: liveId, text: '몰래' }), 401)
check('빈 글 남기기', await callEv(tokenB, 'guestbook-add', { eventId: liveId, text: '   ' }), 400)
check('없는 공연에 남기기', await callEv(tokenB, 'guestbook-add', { eventId: '없는공연', text: '안녕' }), 404)

await call(tokenB, 'me-save', { nickname: '세연', school: '테스트대', onboarded: true })
const left = check('이름을 밝히고 남김', await callEv(tokenB, 'guestbook-add', { eventId: liveId, text: '마지막 곡 다 같이 부를 때 소름 돋았어요.' }), 200)
if (left.data.entry?.name !== '세연') { console.log('  ✗ users 줄의 이름을 써야 합니다:', left.data.entry?.name); fails++ }
else console.log('  이름:', left.data.entry.name)
// 적어 보낸 이름은 안 씁니다 — 남의 이름으로 적을 수 있습니다
const faked = await callEv(tokenB, 'guestbook-add', { eventId: liveId, text: '남의 이름으로', name: '유진' })
if (faked.data.entry?.name !== '세연') { console.log('  ✗ 적어 보낸 이름이 들어갔습니다:', faked.data.entry?.name); fails++ }
else console.log('  적어 보낸 이름은 버려짐')

// 밀리초가 겹치면 「새로 적은 것이 위」 를 볼 수 없습니다 — 한 틱 띄웁니다
await new Promise((r) => setTimeout(r, 3))
const anon = check('익명으로 남김', await callEv(tokenB, 'guestbook-add', { eventId: liveId, text: '베이스 소리 좋았습니다', anonymous: true }), 200)
if (anon.data.entry?.name !== '익명') { console.log('  ✗ 익명이어야 합니다:', anon.data.entry?.name); fails++ }
if (anon.data.entry?.authorId) { console.log('  ✗ 익명인데 누가 적었는지 나갔습니다:', anon.data.entry.authorId); fails++ }
else console.log('  익명 줄에는 누가 적었는지 안 나감')

const read = check('누구나 읽음 (로그인 없이)', await callEv(null, 'guestbook-list', { eventId: liveId }), 200)
if (read.data.entries?.length !== 3) { console.log('  ✗ 세 줄이어야 하는데', read.data.entries?.length); fails++ }
else console.log('  남겨진 말:', read.data.entries.map((e) => `${e.name}`).join(', '))
if (read.data.entries?.[0]?.text !== '베이스 소리 좋았습니다') { console.log('  ✗ 새로 적은 것이 맨 위여야 합니다'); fails++ }

// 초안은 우리만 보는 공연입니다. 거기에 남이 적을 일은 없습니다
const draftId = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '초안 공연', startsAt: Date.now() + 40 * 86400000 })).data.event.id
check('초안에 남기기', await callEv(tokenB, 'guestbook-add', { eventId: draftId, text: '아직 안 열림' }), 409)

console.log('\n── 17. 올린 공연을 내리고 고치기 ──')
/**
 * `deleteShow()` 를 **부르는 화면이 하나도 없었습니다.** 올린 공연을
 * 내릴 길이 없어서 잘못 만든 공연이 둘러보기에 영원히 섰습니다.
 *
 * 그런데 표가 팔린 공연을 지우면 관객이 표를 잃습니다. 여기서 보는 것은
 * 둘입니다 — **표가 있으면 막히는가**, **몇 건인지 알려 주는가.**
 */
// liveId 에는 「관객하나」 의 입장 완료 예매가 있습니다 (13번)
const blocked409 = check('예매가 있는 공연 지우기', await callEv(tokenA, 'club-delete-event', { clubId, eventId: liveId }), 409)
if (blocked409.data.error !== 'has_reservations') { console.log('  ✗ 까닭이 has_reservations 여야 합니다:', blocked409.data.error); fails++ }
if (!blocked409.data.detail) { console.log('  ✗ 몇 건인지 알려 줘야 화면이 그 수를 적습니다:', JSON.stringify(blocked409.data)); fails++ }
else console.log(`  막힘 — 예매 ${blocked409.data.detail}건`)
const alive = await callEv(null, 'get', { eventId: liveId })
if (!alive.data.event) { console.log('  ✗ 막혔는데 공연이 지워졌습니다'); fails++ }
else console.log('  공연은 그대로')

// 대신 마감으로 내립니다 — 예매는 더 안 들어오고 이미 산 표는 남습니다
check('대신 마감으로', await callEv(tokenA, 'club-set-stage', { clubId, eventId: liveId, stage: 'closed' }), 200)
check('마감 뒤에는 예매가 안 들어옴', await callEv(null, 'reserve', { eventId: liveId, name: '늦은사람', phone: '01099998888' }), 409)
const ticketLeft = await callEv(null, 'my-reservations', { name: '관객하나', phone: '01033334444' })
if (!ticketLeft.data.reservations?.length) { console.log('  ✗ 마감했더니 이미 산 표가 사라졌습니다'); fails++ }
else console.log('  이미 산 표는 그대로:', ticketLeft.data.reservations[0].payState)

// 예매가 없는 공연은 지워집니다. 방명록도 같이 사라져야 합니다
await callEv(tokenB, 'guestbook-add', { eventId: victimId, text: '여기도 한 줄' })
await callEv(tokenA, 'club-set-stage', { clubId, eventId: victimId, stage: 'selling' })
const gbBefore = await callEv(null, 'guestbook-list', { eventId: victimId })
if (gbBefore.data.entries?.length !== 1) { console.log('  ✗ 지우기 전 방명록이 1줄이어야 하는데', gbBefore.data.entries?.length); fails++ }
check('예매 없는 공연 지우기', await callEv(tokenA, 'club-delete-event', { clubId, eventId: victimId }), 200)
check('지운 뒤 읽기', await callEv(null, 'get', { eventId: victimId }), 404)
const gbAfter = await callEv(null, 'guestbook-list', { eventId: victimId })
if (gbAfter.data.entries?.length !== 0) { console.log('  ✗ 가리킬 공연이 없는 방명록이 남았습니다:', gbAfter.data.entries?.length); fails++ }
else console.log('  공연의 방명록도 같이 지워짐')

// 고치기 — 서버는 처음부터 받고 있었는데 누르는 자리가 없었습니다
const fixId = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '겨울의 소리', startsAt: Date.now() + 50 * 86400000, venueName: '소극장' })).data.event.id
await callEv(tokenA, 'club-set-stage', { clubId, eventId: fixId, stage: 'selling' })
const edited = check('공연명과 공연장 고치기', await callEv(tokenA, 'club-upsert-event', { clubId, eventId: fixId, title: '겨울의 소리 vol.2', startsAt: Date.now() + 51 * 86400000, venueName: '몽향' }), 200)
if (edited.data.event?.title !== '겨울의 소리 vol.2') { console.log('  ✗ 제목이 안 고쳐졌습니다:', edited.data.event?.title); fails++ }
if (edited.data.event?.venueName !== '몽향') { console.log('  ✗ 공연장이 안 고쳐졌습니다:', edited.data.event?.venueName); fails++ }
// 제목만 고쳤는데 마감이 풀리면 안 됩니다
if (edited.data.event?.stage !== 'selling') { console.log('  ✗ 고치면서 단계가 바뀌었습니다:', edited.data.event?.stage); fails++ }
else console.log('  고쳐도 단계는 그대로:', edited.data.event.stage)

console.log('\n── 18. 신고가 운영자에게 닿는가 ──')
/**
 * 화면은 「확인한 뒤 24시간 안에 조치합니다」 라고 적었고, 신고는 신고한
 * 사람 폰에만 쌓였습니다. 받을 사람이 없는 신고 단추는 사람을 달래는
 * 장식입니다.
 */
check('쪽지 없이 신고', await callSf(null, 'report', { kind: 'club', targetId: clubId, reason: '광고 · 도배 · 사기' }), 401)
check('까닭 없는 신고', await callSf(tokenB, 'report', { kind: 'club', targetId: clubId }), 400)
check('운영자 쪽지 없이 신고 목록 보기', await callSf(tokenB, 'admin-reports'), 401)
check('알 수 없는 동작', await callSf(tokenB, '해킹'), 400)

const sentReport = check('신고를 보냄', await callSf(tokenB, 'report', {
  kind: 'guestbook',
  targetId: 'gb-어떤줄',
  targetName: '익명',
  reason: '욕설 · 혐오 표현',
  detail: '읽기 불쾌했습니다.',
}), 200)
const reportId = sentReport.data.report?.id
if (sentReport.data.report?.state !== 'new') { console.log('  ✗ 처음은 안 본 것이어야 합니다:', sentReport.data.report?.state); fails++ }

const adminSees = check('운영자가 봄', await callSf(admin, 'admin-reports'), 200)
const row = adminSees.data.reports?.find((r) => r.id === reportId)
if (!row) { console.log('  ✗ 운영자 목록에 안 보입니다'); fails++ }
else console.log('  →', JSON.stringify({ kind: row.kind, reason: row.reason, by: row.byUserId, state: row.state }))
if (row && row.byUserId !== B) { console.log('  ✗ 누가 신고했는지 안 남았습니다:', row.byUserId); fails++ }
if (adminSees.data.pending !== 1) { console.log('  ✗ 안 본 것이 1건이어야 하는데', adminSees.data.pending); fails++ }

// 같은 사람이 같은 것을 두 번 신고하면 한 줄입니다 — 목록이 같은 신고로 차면 못 씁니다
await callSf(tokenB, 'report', { kind: 'guestbook', targetId: 'gb-어떤줄', reason: '괴롭힘 · 협박' })
const sameTwice = await callSf(admin, 'admin-reports')
if (sameTwice.data.reports?.filter((r) => r.targetId === 'gb-어떤줄').length !== 1) {
  console.log('  ✗ 같은 신고가 두 줄이 됐습니다'); fails++
} else console.log('  같은 사람의 같은 신고는 한 줄')
// 다른 사람이 같은 것을 신고하면 따로 셉니다
await callSf(tokenA, 'report', { kind: 'guestbook', targetId: 'gb-어떤줄', reason: '욕설 · 혐오 표현' })
const twoPeople = await callSf(admin, 'admin-reports')
if (twoPeople.data.reports?.filter((r) => r.targetId === 'gb-어떤줄').length !== 2) {
  console.log('  ✗ 다른 사람의 신고가 묻혔습니다'); fails++
} else console.log('  다른 사람의 신고는 따로 셈')

check('없는 상태로 옮기기', await callSf(admin, 'admin-set-state', { reportId, state: '해킹' }), 400)
check('없는 신고 옮기기', await callSf(admin, 'admin-set-state', { reportId: '없는신고', state: 'done' }), 404)
const handled = check('운영자가 조치함으로', await callSf(admin, 'admin-set-state', { reportId, state: 'done' }), 200)
if (handled.data.report?.state !== 'done') { console.log('  ✗ 상태가 안 옮겨졌습니다:', handled.data.report?.state); fails++ }
// 잘못 넘긴 신고를 못 물리면 그 사람은 아무 답도 못 받습니다
const back = check('되돌리기', await callSf(admin, 'admin-set-state', { reportId, state: 'new' }), 200)
if (back.data.report?.state !== 'new') { console.log('  ✗ 안 되돌아갔습니다:', back.data.report?.state); fails++ }
else console.log('  넘긴 것도 되돌아감')
// 한 번 넘긴 신고가 다시 올라오면 운영자가 봐야 합니다
await callSf(admin, 'admin-set-state', { reportId, state: 'dismissed' })
await callSf(tokenB, 'report', { kind: 'guestbook', targetId: 'gb-어떤줄', reason: '욕설 · 혐오 표현' })
const reRaised = await callSf(admin, 'admin-reports')
if (reRaised.data.reports?.find((r) => r.id === reportId)?.state !== 'new') {
  console.log('  ✗ 다시 신고했는데 넘긴 채로 있습니다'); fails++
} else console.log('  다시 신고하면 안 본 것으로 돌아옴')

console.log(fails === 0 ? '\n전부 통과' : `\n✗ ${fails}건 어긋남`)
process.exit(fails === 0 ? 0 : 1)
