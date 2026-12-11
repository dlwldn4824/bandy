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
/*
  유튜브는 찌르지 않습니다. 시험은 네트워크 없이도 돌아야 하고, 돌릴
  때마다 남의 서버를 찌르는 시험은 느리고 들쭉날쭉합니다. 주소를 알아보는
  쪽은 네트워크를 안 쓰므로 그대로 보입니다 — 실제 채널로 받아 오는 것은
  `npm run check:youtube` 로 따로 봅니다.
*/
process.env.YOUTUBE_LOOKUP = 'off'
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
const { readYoutubeLink } = await import(`${BASE}youtubeChannel.js`)
const { serializeClub } = await import(`${BASE}bandyCore.js`)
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
  const req = { method: 'POST', headers: { authorization: token ? `Bearer ${token}` : '' }, body: { action, ...body } }
  let out = {}
  const res = {
    status(code) { out.status = code; return res },
    json(data) { out.data = data; return res },
  }
  await handleClubEventsRequest(req, res)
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
const bad = check('못 알아본 인스타 주소는 돌려보냄', await call(tokenB, 'profile-save', { clubId, instagram: 'https://evil.example.com/x' }), 400)
console.log('  까닭:', bad.data.error)
const badYt = check('못 알아본 유튜브 주소도', await call(tokenB, 'profile-save', { clubId, youtube: '아무말' }), 400)
console.log('  까닭:', badYt.data.error)
const oldYear = check('1800년 창단은 버려짐', await call(tokenB, 'profile-save', { clubId, foundedYear: 1800 }), 200)
console.log('  foundedYear:', oldYear.data.club.foundedYear)
check('부원이 읽는 건 됨', await call(tokenA, 'profile', { clubId }), 200)

console.log('\n── 5.6 유튜브 채널 ──')
/*
  적어 둔 주소에서 최근 영상을 받아 오는 길입니다. 여기서 보는 것은
  **주소를 알아보는가** 와 **채널을 안 적은 동아리가 안전한가** 입니다.
  실제로 받아 오는 것은 유튜브에 닿아야 하므로 따로 봅니다.
*/
const shapes = [
  ['youtube.com/@noeulband', 'handle'],
  ['@noeulband', 'handle'],
  ['https://www.youtube.com/channel/UCuvdmRlSWAlwB_rJZgg1cmQ', 'channel'],
  ['youtube.com/c/노을밴드', 'page'],
  ['https://youtu.be/OgvrUz2M94c', 'video'],
  ['https://www.youtube.com/watch?v=OgvrUz2M94c', 'video'],
  ['https://m.youtube.com/shorts/OgvrUz2M94c', 'video'],
  ['https://evil.example.com/x', 'bad'],
  ['instagram.com/noeul', 'bad'],
  ['아무말', 'bad'],
  ['', 'empty'],
]
for (const [raw, want] of shapes) {
  const got = readYoutubeLink(raw)
  check(`주소 모양 「${raw || '(빈 칸)'}」 → ${want}`, { status: got.kind === want ? 200 : 500, data: got }, 200)
}

const ytLink = check('채널 주소를 적으면', await call(tokenB, 'profile-save', {
  clubId,
  youtube: 'https://www.youtube.com/channel/UCuvdmRlSWAlwB_rJZgg1cmQ',
}), 200)
console.log('  →', JSON.stringify({
  youtube: ytLink.data.club.youtube,
  channelId: ytLink.data.club.youtubeChannelId,
  state: ytLink.data.youtube.state,
}))
if (ytLink.data.club.youtubeChannelId !== 'UCuvdmRlSWAlwB_rJZgg1cmQ') {
  throw new Error('채널 id 를 적어 두지 않았습니다')
}
check('부원이 지금 받아 오려 들면', await call(tokenA, 'youtube-refresh', { clubId }), 403)
const pulled = check('운영진이 지금 받아 오면', await call(tokenB, 'youtube-refresh', { clubId }), 200)
console.log('  영상', pulled.data.youtube.videoCount, '개 (유튜브를 끄고 돌므로 0개가 맞습니다)')

// 채널을 지우면 들고 있던 영상도 같이 — 어제 채널의 영상이 남으면 안 됩니다
const cleared = check('채널 주소를 비우면', await call(tokenB, 'profile-save', { clubId, youtube: '' }), 200)
console.log('  →', JSON.stringify({
  youtube: cleared.data.club.youtube,
  channelId: cleared.data.club.youtubeChannelId,
  channelVideos: cleared.data.club.channelVideos.length,
}))
check('채널이 없으면 받아 올 데가 없음', await call(tokenB, 'youtube-refresh', { clubId }), 400)

/*
  적어 둔 아홉 동아리와 `clubs upsert` 는 인스타를 아이디만 넣어 뒀습니다.
  화면은 이 값을 그대로 `href` 에 걸기 때문에, 주소가 아니면
  `hibandy.com/soripul_band` 로 갑니다 — 아무 데도 안 열립니다.
*/
const links = serializeClub('x', { instagram: 'soripul_band', youtube: '@noeulband' })
check(
  `아이디만 적힌 인스타가 주소로 (${links.instagram})`,
  { status: links.instagram === 'https://www.instagram.com/soripul_band' ? 200 : 500, data: links },
  200,
)
check(
  `아이디만 적힌 유튜브도 (${links.youtube})`,
  { status: links.youtube === 'https://www.youtube.com/@noeulband' ? 200 : 500, data: links },
  200,
)
const junk = serializeClub('x', { instagram: 'https://evil.example.com/x' })
check(
  '남의 호스트는 안 걸림',
  { status: junk.instagram === '' ? 200 : 500, data: junk },
  200,
)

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

console.log(fails === 0 ? '\n전부 통과' : `\n✗ ${fails}건 어긋남`)
process.exit(fails === 0 ? 0 : 1)
