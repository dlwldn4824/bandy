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
// 학교 도메인 등록 기록을 밖에 묻지 않습니다. 시험은 표만 봅니다
process.env.BANDY_WHOIS = 'off'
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
const { handleClubConnectionsRequest } = await import(`${BASE}clubConnectionsApi.js`)
const { handleClubsRequest } = await import(`${BASE}clubsApi.js`)
const { handleClubRecruitsRequest } = await import(`${BASE}clubRecruitsApi.js`)
const { handleSafetyRequest } = await import(`${BASE}safetyApi.js`)
const { handleProfileCardsRequest } = await import(`${BASE}profileCardsApi.js`)
const { handleGuestsRequest } = await import(`${BASE}guestsApi.js`)
const { handleBookingsRequest } = await import(`${BASE}bookingsApi.js`)
// 시험은 밖으로 나가지 않습니다 — 유튜브 채널을 읽는 길은 늘 「없음」 으로
const NO_YOUTUBE = async () => new Response('', { status: 404 })
;(await import(`${BASE}youtubeChannel.js`)).setYoutubeFetch(NO_YOUTUBE)
const { issueSessionToken } = await import(`${BASE}sessionToken.js`)
const { issueAdminToken } = await import(`${BASE}adminToken.js`)

const A = 'kakao_applicant'
const B = 'kakao_manager'
const tokenA = issueSessionToken(A)
const tokenB = issueSessionToken(B)
const admin = issueAdminToken()

/*
  신청(create join)은 이제 프로필에 실명이 있어야 받습니다. 시험의 사람들은
  대부분 실명을 안 적었으니, 신청 직전에 비어 있으면 닉네임으로 채웁니다.
  실명이 없을 때 막히는지는 따로 봅니다(noRealName).
*/
async function call(token, action, body = {}) {
  if (action === 'create' && body.kind === 'join' && !body.noRealName) {
    const me = await rawCall(token, 'me')
    // 실명 규칙(한 글자 · 숫자 안 됨)에 걸리는 시험 이름이면 「시험이름」 으로
    if (!me.data?.user?.realName && (await rawCall(token, 'me-save', { realName: body.userName || '시험이름' })).status !== 200) {
      await rawCall(token, 'me-save', { realName: '시험이름' })
    }
  }
  return rawCall(token, action, body)
}

/** 예매 이름에는 숫자를 못 넣습니다 — 번호 대신 서로 다른 글자를 붙입니다 */
const hn = (i) => String.fromCharCode(0xac00 + Number(i) * 28)

async function rawCall(token, action, body = {}) {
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
  // 예매는 로그인 · 실명 계정만 됩니다 — 쪽지 없이 부르면 적은 이름이 실명인 관객 계정을 만들어 씁니다
  if ((action === 'reserve' || action === 'add-goods') && token === null) token = await bookerToken(body.name, body.phone)
  return callAny(handleClubEventsRequest, token, action, body)
}

async function bookerToken(name, phone) {
  const id = `booker_${phone}_${name}`
  const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
  await getAdminDb().collection('users').doc(id).set({ id, nickname: String(name || ''), realName: String(name || '') })
  return issueSessionToken(id)
}

/** 모집 글 쪽 길 */
async function callRc(token, action, body = {}) {
  return callAny(handleClubRecruitsRequest, token, action, body)
}

/** 명함 쪽 길 */
async function callCard(action, body = {}) {
  return callAny(handleProfileCardsRequest, null, action, body)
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
/**
 * 교류 쪽 길. 동아리끼리 연결을 맺는 자리입니다.
 *
 * 공연과 같은 쪽지를 씁니다 — 전에는 이 길만 옛 운영진 코드를 봤고, 앱으로
 * 등록한 동아리에는 그 코드가 없어서 운영진이 아무것도 할 수 없었습니다.
 */
async function callConn(token, action, body = {}) {
  const req = { method: 'POST', headers: { authorization: token ? `Bearer ${token}` : '' }, body: { action, ...body } }
  let out = {}
  const res = {
    status(code) { out.status = code; return res },
    json(data) { out.data = data; return res },
  }
  await handleClubConnectionsRequest(req, res)
  return out
}

/** 동아리 쪽 길 — 운영진 코드를 새로 내주는 자리에만 씁니다 */
async function callClubs(token, action, body = {}) {
  const req = { method: 'POST', headers: { authorization: token ? `Bearer ${token}` : '' }, body: { action, ...body } }
  let out = {}
  const res = {
    status(code) { out.status = code; return res },
    json(data) { out.data = data; return res },
  }
  await handleClubsRequest(req, res)
  return out
}

let fails = 0

/** 명단에서 한 사람의 역할만 꺼냅니다 — 「정말 그렇게 들어갔는가」 를 볼 때 */
async function readMemberRole(clubId, userId) {
  const token = issueSessionToken(userId)
  const list = await call(token, 'members', { clubId })
  return list.data.members?.find((m) => m.userId === userId)?.role ?? null
}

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
{
  // 다른 학교 학생이 들어와도 명단에는 본인이 적은 학교가 나옵니다 (동아리 학교가 아니라)
  const clubSchool = list.data.members.find((m) => m.userId === A).sub
  check('A 가 다른 학교를 적으면', await call(tokenA, 'me-save', { school: '한국교통대학교' }), 200)
  const again = (await call(tokenB, 'members', { clubId })).data.members.find((m) => m.userId === A)
  if (again.sub !== '한국교통대학교') { fails += 1; console.log('  ✗ 명단의 학교가 본인 것이 아님:', again.sub) }
  else console.log('  ✓ 명단의 학교는 본인이 적은 학교')
  // 학교를 안 적은 사람에게 동아리 학교를 붙이지 않습니다
  check('A 가 학교를 비우면', await call(tokenA, 'me-save', { school: '' }), 200)
  const blank = (await call(tokenB, 'members', { clubId })).data.members.find((m) => m.userId === A)
  if (blank.sub !== '') { fails += 1; console.log('  ✗ 학교를 안 적었는데 명단에 학교가 붙음:', blank.sub) }
  else console.log('  ✓ 학교를 안 적은 사람은 명단에서도 비어 있음')
  check('되돌리기', await call(tokenA, 'me-save', { school: clubSchool }), 200)
}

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
/*
  안 보낸 칸은 그대로 있어야 합니다. 전에는 빈 값으로 덮여서, 영상만
  고치러 부르면 적어 둔 소개와 링크가 같이 지워졌습니다.
*/
const partial = check('영상만 고쳐도', await call(tokenB, 'profile-save', { clubId, videos: [] }), 200)
if (partial.data.club.tagline !== '노원에서 치는 밴드' || !partial.data.club.intro || !partial.data.club.instagram || !partial.data.club.youtube || partial.data.club.foundedYear !== 2019) {
  console.log('  ✗ 안 보낸 칸이 지워졌습니다:', JSON.stringify({ tagline: partial.data.club.tagline, intro: partial.data.club.intro, instagram: partial.data.club.instagram, foundedYear: partial.data.club.foundedYear })); fails++
} else console.log('  소개·링크·창단은 그대로')
const basics = check('갈래 · 규모를 나중에 채움', await call(tokenB, 'profile-save', { clubId, category: 'band', memberCount: 24 }), 200)
const basicsBack = await call(tokenB, 'profile', { clubId })
if (basics.data.club.category !== 'band' || basicsBack.data?.basics?.category !== 'band' || basicsBack.data?.basics?.size !== 24 || !basics.data.club.intro) {
  console.log('  ✗ 갈래 · 규모가 안 남았거나 다른 칸이 지워졌습니다:', JSON.stringify(basicsBack.data?.basics)); fails++
} else console.log('  갈래 · 규모가 남고, 다른 칸은 그대로')
{
  // 유튜브만 적어도 페이지가 차게 — 진짜 유튜브 대신 가짜 응답을 끼웁니다
  const yt = await import(`${BASE}youtubeChannel.js`)
  const opened = []
  yt.setYoutubeFetch(async (url) => {
    opened.push(String(url))
    if (String(url).startsWith('https://www.youtube.com/@noeulband')) {
      return new Response('<link rel="canonical" href="https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv"><meta property="og:description" content="노원 밴드 &amp; 합주 기록"><meta property="og:image" content="https://evil.example.com/a.jpg">', { status: 200 })
    }
    if (String(url).includes('feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv')) {
      return new Response('<feed><entry><yt:videoId>AAAAAAAAAAA</yt:videoId><title>정기공연 1부</title></entry><entry><yt:videoId>BBBBBBBBBBB</yt:videoId><title>합주</title></entry></feed>', { status: 200 })
    }
    return new Response('', { status: 404 })
  })
  await call(tokenB, 'profile-save', { clubId, videos: [], intro: '' })
  const pulled = check('유튜브에서 빈 칸 채우기', await call(tokenB, 'profile-save', { clubId, autofill: true }), 200)
  const pc = pulled.data?.club || {}
  if (pc.videos?.[0]?.id !== 'AAAAAAAAAAA' || pc.intro !== '노원 밴드 & 합주 기록' || pc.logoUrl) {
    console.log('  ✗ 영상 · 소개가 안 채워졌거나 남의 서버 사진을 받았습니다:', JSON.stringify({ v: pc.videos, intro: pc.intro, logo: pc.logoUrl })); fails++
  } else console.log('  영상 · 소개가 채워지고, 유튜브 밖 사진은 안 받음')
  if (opened.some((u) => !u.startsWith('https://www.youtube.com/'))) { console.log('  ✗ 유튜브 밖 주소를 열었습니다:', opened); fails++ }
  const again = await call(tokenB, 'profile-save', { clubId, intro: '직접 쓴 소개', autofill: true })
  if (again.data?.club?.intro !== '직접 쓴 소개') { console.log('  ✗ 운영진이 쓴 소개를 덮었습니다'); fails++ }
  else console.log('  운영진이 쓴 칸은 덮지 않음')
  yt.setYoutubeFetch(NO_YOUTUBE)
}
const blanked = check('빈 글자를 보내면 비워짐', await call(tokenB, 'profile-save', { clubId, tagline: '' }), 200)
if (blanked.data.club.tagline !== '' || !blanked.data.club.intro) { console.log('  ✗ 비운 칸만 비워져야 합니다'); fails++ }
else console.log('  비운 칸만 비워짐')
const unknown = check('창단을 모르겠다고 두면', await call(tokenB, 'profile-save', { clubId, foundedYear: null, instagram: '@noeul_band' }), 200)
console.log('  foundedYear:', unknown.data.club.foundedYear)
const bad = check('엉뚱한 주소를 넣으면', await call(tokenB, 'profile-save', { clubId, instagram: 'https://evil.example.com/x', youtube: '아무말', foundedYear: 1800 }), 200)
console.log('  버려짐 →', JSON.stringify({ instagram: bad.data.club.instagram, youtube: bad.data.club.youtube, foundedYear: bad.data.club.foundedYear }))
check('부원이 읽는 건 됨', await call(tokenA, 'profile', { clubId }), 200)

console.log('\n── 5.6 입금 계좌 ──')
/*
  계좌가 기기에만 있던 자리입니다. 예매자 기기에는 그 동아리 계좌가 없어서
  입금 안내가 늘 「아직 등록 전」 이었고, 운영진이 폰을 바꾸면 사라졌습니다.

  시험에 쓰는 은행은 「시험은행」 입니다 — 진짜와 구분이 되어야 합니다.
*/
check('부원이 계좌를 바꾸려 들면', await call(tokenA, 'bank-save', { clubId, name: '시험은행', account: '110-222-333444', holder: '노을' }), 403)
check('계좌번호에 말이 섞이면', await call(tokenB, 'bank-save', { clubId, name: '시험은행', account: '계좌는 디엠으로', holder: '노을' }), 400)
check('숫자가 너무 적으면', await call(tokenB, 'bank-save', { clubId, name: '시험은행', account: '1-2', holder: '노을' }), 400)
check('예금주를 안 적으면', await call(tokenB, 'bank-save', { clubId, name: '시험은행', account: '110-222-333444', holder: '' }), 400)
const bank = check('운영진이 계좌를 적으면', await call(tokenB, 'bank-save', { clubId, name: '시험은행', account: '110-222-333444', holder: '노을' }), 200)
console.log('  →', JSON.stringify(bank.data.bank))
const readBack = check('읽으면 그대로 있고', await call(tokenA, 'profile', { clubId }), 200)
if (JSON.stringify(readBack.data.bank) !== JSON.stringify(bank.data.bank)) {
  throw new Error('계좌가 서버에 안 남았습니다')
}
/*
  계좌는 action 이 따로입니다. 계좌를 고쳐도 소개가 그대로인지,
  소개를 고쳐도 계좌가 그대로인지 여기서 봅니다.
*/
check('소개를 다시 적고', await call(tokenB, 'profile-save', { clubId, intro: '2주에 한 번 합주합니다.', instagram: '@noeul_band' }), 200)
check('계좌를 또 적어도', await call(tokenB, 'bank-save', { clubId, name: '시험은행', account: '110-222-333444', holder: '노을' }), 200)
const keptIntro = check('소개는 그대로', await call(tokenA, 'profile', { clubId }), 200)
if (!keptIntro.data.club.intro || !keptIntro.data.club.instagram) {
  throw new Error('계좌를 적었더니 소개·링크가 지워졌습니다')
}
const cleared = check('계좌를 내리면', await call(tokenB, 'bank-save', { clubId, clear: true }), 200)
if (cleared.data.bank !== null) throw new Error('내렸는데 남아 있습니다')
check('다시 적어 둡니다', await call(tokenB, 'bank-save', { clubId, name: '시험은행', account: '110-222-333444', holder: '노을' }), 200)

console.log('\n── 6. 학교 딱지 — 그 학교 메일이어야 ──')
check('학교 메일이 아니면', await call(tokenB, 'verify-school-send', { clubId, email: 'nuri@gmail.com' }), 400)
check('부원이 인증을 걸면', await call(tokenA, 'verify-school-send', { clubId, email: 'a@kw.ac.kr' }), 403)
// 테스트대는 표에 없는 학교입니다. 광운대학교 메일로는 인증되지 않습니다
const otherSchool = check('표에 없는 학교가 남의 학교 메일로', await call(tokenB, 'verify-school-send', { clubId, email: 'a@kw.ac.kr' }), 400)
if (otherSchool.data.error !== 'school_mismatch') { console.log('  ✗ 까닭이 다릅니다:', otherSchool.data.error); fails++ }
check('표에 없는 학교 · 등록 기록을 못 읽으면 보내지 않음', await call(tokenB, 'verify-school-send', { clubId, email: 'a@nowhere-school.ac.kr' }), 503)

const V = 'kakao_verify_owner'
const tokenV = issueSessionToken(V)
const kwClub = check('광운대학교 동아리 등록', await call(tokenV, 'claim', { clubName: '인증시험동아리', school: '광운대학교', userName: '인증', userInitial: '인' }), 200)
const kwId = kwClub.data.membership.clubId
const wrongSchool = check('다른 학교 메일로', await call(tokenV, 'verify-school-send', { clubId: kwId, email: 'a@snu.ac.kr' }), 400)
if (wrongSchool.data.error !== 'school_mismatch' || !(wrongSchool.data.detail?.expected || []).includes('kw.ac.kr')) { console.log('  ✗ 어느 메일이어야 하는지 안 알려 줍니다:', JSON.stringify(wrongSchool.data)); fails++ }
else console.log('  맞는 주소를 알려 줌:', wrongSchool.data.detail.expected.join(', '))
const sentMail = check('그 학교 메일로', await call(tokenV, 'verify-school-send', { clubId: kwId, email: 'a@kw.ac.kr' }), 200)
console.log('  도메인:', sentMail.data.domain, '· 코드는 메일 설정이 없어 화면으로:', Boolean(sentMail.data.devCode))
check('틀린 코드', await call(tokenV, 'verify-school-check', { clubId: kwId, code: '000000' }), 400)
const done = check('맞는 코드', await call(tokenV, 'verify-school-check', { clubId: kwId, code: sentMail.data.devCode }), 200)
console.log('  →', JSON.stringify(done.data))
check('두 번 인증', await call(tokenV, 'verify-school-send', { clubId: kwId, email: 'a@kw.ac.kr' }), 409)
const adminView = check('밴디가 보는 인증 기록', await call(admin, 'admin-verifications'), 200)
console.log('  기록:', JSON.stringify(adminView.data.verifications))

// 학교가 내준 하위 주소도 같은 학교입니다
const subClub = await call(issueSessionToken('kakao_verify_sub'), 'claim', { clubName: '하위주소동아리', school: '광운대', userName: '하', userInitial: '하' })
check('줄여 적은 학교 이름 · 하위 주소', await call(issueSessionToken('kakao_verify_sub'), 'verify-school-send', { clubId: subClub.data.membership.clubId, email: 'a@m.kw.ac.kr' }), 200)
const noSchool = await call(issueSessionToken('kakao_verify_none'), 'claim', { clubName: '학교없는밴드', school: '', userName: '무', userInitial: '무' })
check('학교를 안 적은 동아리', await call(issueSessionToken('kakao_verify_none'), 'verify-school-send', { clubId: noSchool.data.membership.clubId, email: 'a@kw.ac.kr' }), 400)

console.log('\n── 7. 운영진 0명 막기 · 운영진 한도 ──')
check('마지막 운영진 내리기', await call(tokenB, 'set-role', { clubId, userId: B, role: 'member' }), 409)
check('마지막 운영진이 그냥 나가기', await call(tokenB, 'leave', { clubId }), 409)
check('A 를 운영진으로 올리기', await call(tokenB, 'set-role', { clubId, userId: A, role: 'manager' }), 200)
check('이제 B 가 내려감', await call(tokenB, 'set-role', { clubId, userId: B, role: 'member' }), 200)

// 운영진 수에는 한도가 없습니다 (열 명까지였습니다) — 지금 운영진은 A 하나입니다
for (let i = 0; i < 10; i++) {
  const uid = `kakao_extra_${i}`
  await call(issueSessionToken(uid), 'create', { kind: 'join', clubId, clubName: '테스트동아리', school: '테스트대', userName: `부원${i}`, userInitial: '부' })
  const row = await call(tokenA, 'inbox', { clubId })
  const pending = row.data.requests.find((r) => r.state === 'pending')
  await call(tokenA, 'decide', { requestId: pending.id, state: 'approved' })
  const up = await call(tokenA, 'set-role', { clubId, userId: uid, role: 'manager' })
  // A + i + 1 번째 운영진. 열한 번째도 됩니다
  if (i < 9 && up.status !== 200) { console.log(`✗ ${i + 2}번째 운영진이 막힘`); fails++ }
  if (i === 9) check('11번째 운영진도 됨 (한도 없음)', up, 200)
}

console.log('  ── 직책 (회장 · 총무) ──')
/**
 * 직책은 명단에 같이 표시되는 말입니다. 운영진만 적고, 권한은 안 바뀝니다.
 * 이 시점에 A 는 운영진, B 는 부원입니다.
 */
{
  check('부원이 직책 적기', await call(tokenB, 'set-title', { clubId, userId: B, title: '회장' }), 403)
  check('쪽지 없이 직책 적기', await call(null, 'set-title', { clubId, userId: B, title: '회장' }), 401)
  check('없는 사람에게 직책', await call(tokenA, 'set-title', { clubId, userId: 'kakao_nobody', title: '회장' }), 404)
  check('운영진이 부원에게 직책', await call(tokenA, 'set-title', { clubId, userId: B, title: '  총무  ' }), 200)
  check('운영진이 자기 직책', await call(tokenA, 'set-title', { clubId, userId: A, title: '회장' }), 200)
  const roster = (await call(tokenA, 'members', { clubId })).data.members
  const a = roster.find((m) => m.userId === A)
  const b = roster.find((m) => m.userId === B)
  if (a?.title !== '회장' || b?.title !== '총무') { console.log('  ✗ 명단에 직책이 안 보입니다:', a?.title, b?.title); fails++ }
  else console.log('  명단에 직책이 보임 (앞뒤 빈칸은 뗌)')
  if (a?.role !== 'manager' || b?.role !== 'member') { console.log('  ✗ 직책을 적었더니 권한이 바뀌었습니다:', a?.role, b?.role); fails++ }
  else console.log('  권한은 그대로')
  const long = await call(tokenA, 'set-title', { clubId, userId: B, title: '아주아주아주아주아주아주긴직책이름' })
  if ((long.data.title || '').length > 12) { console.log('  ✗ 열두 자를 넘겼습니다:', long.data.title); fails++ }
  else console.log('  열두 자까지만')
  check('비워 보내면 지워짐', await call(tokenA, 'set-title', { clubId, userId: B, title: '' }), 200)
  const after = (await call(tokenA, 'members', { clubId })).data.members.find((m) => m.userId === B)
  if (after?.title !== '') { console.log('  ✗ 직책이 안 지워졌습니다:', after?.title); fails++ }
  else console.log('  지워짐')
}

console.log('\n── 명단의 이름은 지금의 프로필에서, 실명은 옆에 ──')
{
  // 들어온 뒤에 닉네임을 바꿔도 명단이 따라와야 합니다
  check('A 가 닉네임 · 실명 저장', await call(tokenA, 'me-save', { nickname: '새닉네임', realName: '  홍길동  ' }), 200)
  let roster = (await call(tokenA, 'members', { clubId })).data.members
  let a = roster.find((m) => m.userId === A)
  if (a?.name !== '새닉네임') { console.log('  ✗ 명단이 옛 닉네임을 보입니다:', a?.name); fails++ }
  else console.log('  명단이 바꾼 닉네임을 보임')
  // 명단의 실명은 운영진이 보고 받은 때의 것입니다 — 들어온 뒤 프로필에서 바꾼 것은 안 따라옵니다
  if (a?.realName !== '신청자') { console.log('  ✗ 받은 때의 실명이 아닙니다:', a?.realName); fails++ }
  else console.log('  실명은 받은 때의 것')
  if ((await call(tokenA, 'me')).data.user?.realName !== '홍길동') { console.log('  ✗ 프로필 실명이 안 저장됐습니다'); fails++ }
  else console.log('  프로필 실명은 저장됨 (앞뒤 빈칸은 뗌)')

  // 본인이 안 적은 부원은 운영진이 명단에서 채웁니다
  check('부원이 남의 실명 적기', await call(tokenB, 'set-title', { clubId, userId: A, title: '', realName: '김철수' }), 403)
  check('운영진이 부원 실명 적기', await call(tokenA, 'set-title', { clubId, userId: B, title: '', realName: '김부원' }), 200)
  roster = (await call(tokenA, 'members', { clubId })).data.members
  const b = roster.find((m) => m.userId === B)
  if (b?.realName !== '김부원') { console.log('  ✗ 운영진이 적은 실명이 안 보입니다:', b?.realName); fails++ }
  else console.log('  운영진이 적은 실명이 보임')

  // 직책만 고치면 적어 둔 실명은 그대로
  check('직책만 고치기', await call(tokenA, 'set-title', { clubId, userId: B, title: '총무' }), 200)
  roster = (await call(tokenA, 'members', { clubId })).data.members
  if (roster.find((m) => m.userId === B)?.realName !== '김부원') { console.log('  ✗ 직책을 고쳤더니 실명이 지워졌습니다'); fails++ }
  else console.log('  직책만 고치면 실명은 그대로')

  // 들어온 뒤 본인이 프로필에서 실명을 바꿔도, 운영진이 고친 실명이 그대로입니다
  check('B 가 실명 바꾸기', await call(tokenB, 'me-save', { realName: '김가짜' }), 200)
  roster = (await call(tokenA, 'members', { clubId })).data.members
  if (roster.find((m) => m.userId === B)?.realName !== '김부원') { console.log('  ✗ 본인이 바꾼 실명이 운영진이 고친 것을 덮었습니다'); fails++ }
  else console.log('  운영진이 고친 실명이 먼저')
  check('직책 되돌리기', await call(tokenA, 'set-title', { clubId, userId: B, title: '' }), 200)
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
{
  // 동아리 페이지의 팔로워 · 부원 명단 — 로그인 없이 보되 실명 · 연락처는 안 나감
  const says = (ok, good, bad) => { if (ok) console.log('  ' + good); else { console.log('  ✗ ' + bad); fails++ } }
  const fol = check('팔로워 명단 (로그인 없이)', await callClubs(null, 'people', { clubId: 'other-club', kind: 'followers' }), 200)
  says(fol.data.people?.length === 1, '팔로워 1명', '팔로워 수: ' + fol.data.people?.length)
  const mem = check('부원 명단 (로그인 없이)', await callClubs(null, 'people', { clubId, kind: 'members' }), 200)
  const raw = JSON.stringify(mem.data)
  says(mem.data.people?.length > 0 && mem.data.people[0].manager === true, '부원 명단 · 운영진이 맨 위', '부원 명단: ' + raw)
  says(!/realName|phone|school|userId|birth/.test(raw), '명단에 실명 · 연락처 · 학교 · 계정 id 가 없음', '새 나감: ' + raw)
  // 생년월일은 본인과 대시보드만 — 동아리 명단 · 부원 명단 · 신청 목록에 안 나감
  check('생년월일 이상하면 거름', await call(tokenA, 'me-save', { birthDate: '2001-02-30' }), 400)
  check('부원 생년월일 저장', await call(tokenA, 'me-save', { birthDate: '2001-03-04' }), 200)
  const seen = JSON.stringify([
    (await callClubs(null, 'people', { clubId, kind: 'members' })).data,
    (await call(tokenB, 'members', { clubId })).data,
  ])
  says(!/2001-03-04|birth/.test(seen), '생년월일은 동아리 명단 · 부원 명단에 안 나감', '생년월일이 새 나감: ' + seen)
}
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
const ev1 = check('운영진(A)이 공연을 올림', await callEv(tokenA, 'club-upsert-event', { clubId, title: '겨울의 소리', startsAt: Date.now() + 7 * 86400000, venueName: '학생회관', capacity: 100 }), 200)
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
check('초안이라 예매도 안 받음', await callEv(null, 'reserve', { eventId: showId, name: '관객님', phone: '01011112222' }), 409)
check('운영진은 초안을 봄', await callEv(tokenA, 'get', { eventId: showId }), 200)

check('예매 중으로 옮기기', await callEv(tokenA, 'club-set-stage', { clubId, eventId: showId, stage: 'selling' }), 200)
const open = check('이제 누구나 공연을 봄', await callEv(null, 'get', { eventId: showId }), 200)
/*
  예매자가 **돈을 보낼 곳**을 아는 길입니다.

  예매자는 그 동아리 부원이 아니라 동아리 쪽 길(`profile`)을 부를 수
  없습니다. 전에는 계좌가 운영진 기기에만 있어서, 예매자 화면의 입금
  안내는 늘 「아직 등록 전」 이었습니다 — 돈 보낼 곳 없는 티켓을 팔던
  셈입니다. 그래서 공연에 주최 동아리 계좌를 붙여 보냅니다.

  쪽지 없이(`null`) 부르는 것이 요점입니다.
*/
if (!open.data.club || !open.data.club.bank || open.data.club.bank.account !== '110-222-333444') {
  throw new Error('예매자가 주최 동아리 계좌를 못 봅니다: ' + JSON.stringify(open.data.club))
}
console.log('  예매자가 보는 계좌:', open.data.club.name, JSON.stringify(open.data.club.bank))

console.log('  ── 폰 알림 (참여 신청 → 운영진 기기) ──')
/**
 * 알림을 켠 기기의 토큰을 서버가 받아 두고, 참여 신청이 오면 그 동아리
 * 운영진의 기기로 보냅니다. 실제로 내보내는 자리만 바꿔 끼워, 누구에게 무엇이
 * 가는지를 봅니다.
 */
const { setPushSender } = await import(`${BASE}push.js`)
const pushed = []
setPushSender(async (tokens, message) => {
  pushed.push({ tokens, message })
  return { failed: tokens.filter((t) => t.startsWith('dead-')) }
})
const deviceA = 'device-token-of-manager-A-0001'
check('쪽지 없이 토큰 올리기', await call(null, 'push-token', { token: deviceA }), 401)
check('너무 짧은 토큰', await call(tokenA, 'push-token', { token: 'short' }), 400)
check('운영진이 토큰 올리기', await call(tokenA, 'push-token', { token: deviceA }), 200)
check('죽은 기기 토큰도 올라감', await call(tokenA, 'push-token', { token: 'dead-device-token-0000002' }), 200)

// 부원 C 를 만듭니다. 승인까지
const C = 'kakao_plain_member'
const tokenC = issueSessionToken(C)
await call(tokenC, 'create', { kind: 'join', clubId, clubName: '테스트동아리', school: '테스트대', userName: '부원', userInitial: '부' })
{
  const last = pushed[pushed.length - 1]
  if (!last || !last.tokens.includes(deviceA)) throw new Error('참여 신청이 운영진 기기로 안 갔습니다: ' + JSON.stringify(pushed))
  if (!last.message.body.includes('부원님이 참여를 신청')) throw new Error('알림 글이 다릅니다: ' + JSON.stringify(last.message))
  if (last.message.link !== '/ui/console/joins') throw new Error('알림을 누르면 가는 곳이 다릅니다: ' + last.message.link)
  console.log('  ✓ 참여 신청 → 운영진 기기', last.tokens.length, '대 ·', last.message.title)
  // 못 받는 기기는 지워져서 다음에는 안 갑니다
  const before = pushed.length
  await call(tokenC, 'create', { kind: 'join', clubId, clubName: '테스트동아리', school: '테스트대', userName: '부원', userInitial: '부' })
  const again = pushed[before]
  if (!again || again.tokens.some((t) => t.startsWith('dead-'))) throw new Error('죽은 기기 토큰이 안 지워졌습니다: ' + JSON.stringify(again))
  console.log('  ✓ 못 받는 기기는 다음부터 빠짐')
  // 끄면 안 갑니다
  check('운영진이 알림 끄기', await call(tokenA, 'push-token', { token: deviceA, off: true }), 200)
  const off = pushed.length
  await call(tokenC, 'create', { kind: 'join', clubId, clubName: '테스트동아리', school: '테스트대', userName: '부원', userInitial: '부' })
  if (pushed.length !== off) throw new Error('알림을 끈 기기로 갔습니다: ' + JSON.stringify(pushed[off]))
  console.log('  ✓ 끈 기기로는 안 감')
  // 신청한 사람이 알림을 켰으면, 받아들여졌을 때 그 사람에게 갑니다
  check('신청한 사람이 토큰 올리기', await call(tokenC, 'push-token', { token: 'device-token-of-applicant-C-01' }), 200)
}
const inboxC = await call(tokenA, 'inbox', { clubId })
const pendingC = inboxC.data.requests.find((r) => r.userId === C && r.state === 'pending')
await call(tokenA, 'decide', { requestId: pendingC.id, state: 'approved' })
{
  const last = pushed[pushed.length - 1]
  if (!last || !last.tokens.includes('device-token-of-applicant-C-01') || !last.message.body.includes('이제 부원입니다')) {
    throw new Error('받아들여진 것이 신청한 사람 기기로 안 갔습니다: ' + JSON.stringify(last))
  }
  console.log('  ✓ 받아 주면 신청한 사람 기기로 감')
}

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
// 그 동아리를 팔로우한 사람에게도 예매 열림 알림이 갑니다 (부원이 아니어도)
const fanDevice = 'device-token-of-follower-D-0009'
await call(tokenD, 'push-token', { token: fanDevice })
await call(tokenD, 'follow', { clubId, clubName: '테스트동아리' })
const beforeOpen = pushed.length
await callEv(tokenA, 'club-set-stage', { clubId, eventId: victimId, stage: 'selling' })
{
  const told = pushed.slice(beforeOpen).find((x) => x.tokens.includes(fanDevice) && x.message.title.includes('예매가 열렸습니다'))
  if (!told) { console.log('  ✗ 팔로우한 사람에게 예매 열림 알림이 안 갔습니다:', JSON.stringify(pushed.slice(beforeOpen))); fails++ }
  else console.log('  팔로우한 사람에게 예매 열림 알림:', told.message.title, '/', told.message.body)
  await call(tokenD, 'unfollow', { clubId })
}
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

console.log('\n── 12.5 공연장 좌표 ──')
{
  const base = { clubId, title: '지도에 찍을 공연', startsAt: Date.now() + 40 * 86400000, venueName: '어느 공연장' }
  const says = (ok, good, bad) => { if (ok) console.log('  ' + good); else { console.log('  ✗ ' + bad); fails++ } }

  const pinned = check('좌표를 같이 보내면 남음', await callEv(tokenA, 'club-upsert-event', { ...base, venueAddress: '서울 어느구 어느로 1', venueLat: 37.5525, venueLng: 126.919 }), 200)
  const pinId = pinned.data.event.id
  says(pinned.data.event.venueLat === 37.5525 && pinned.data.event.venueLng === 126.919, '좌표가 그대로 내려옴', '좌표가 다릅니다: ' + pinned.data.event.venueLat + ',' + pinned.data.event.venueLng)

  // 제목만 고칠 때는 좌표를 안 보냅니다. 주소가 그대로면 핀도 그대로여야 합니다
  const renamed = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pinId, title: '이름 고친 공연', venueAddress: '서울 어느구 어느로 1' })
  says(renamed.data.event?.venueLat === 37.5525, '주소가 그대로면 좌표도 그대로', '제목만 고쳤는데 좌표가 사라졌습니다')

  // 주소가 바뀌면 옛 핀은 틀린 핀입니다. 시험에는 주소 검색 키가 없어 새 좌표를 못 찾습니다
  const moved = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pinId, venueAddress: '부산 다른구 다른로 9' })
  says(moved.data.event?.venueLat === null && moved.data.event?.venueLng === null, '주소가 바뀌고 못 찾으면 옛 좌표를 버림', '옛 주소의 좌표가 새 주소에 남았습니다')

  const abroad = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pinId, venueAddress: '부산 다른구 다른로 9', venueLat: 0, venueLng: 0 })
  says(abroad.data.event?.venueLat === null, '0,0 은 좌표로 안 받음', '0,0 이 좌표로 들어갔습니다')
  const swapped = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pinId, venueAddress: '부산 다른구 다른로 9', venueLat: 126.919, venueLng: 37.5525 })
  says(swapped.data.event?.venueLat === null, '위도·경도를 바꿔 적은 값은 안 받음', '나라 밖 좌표가 들어갔습니다')

  await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pinId, venueAddress: '서울 어느구 어느로 1', venueLat: 37.5525, venueLng: 126.919 })
  const cleared = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pinId, venueAddress: '' })
  says(cleared.data.event?.venueLat === null, '주소를 지우면 좌표도 지워짐', '주소를 지웠는데 핀이 남았습니다')

  // 저장할 때 못 찾은 좌표는 목록을 읽을 때 다시 찾습니다. 주소 검색은 가짜로 세웁니다
  const lost = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pinId, venueAddress: '서울 어느구 어느로 1' })
  says(lost.data.event?.venueLat === null, '주소 검색이 안 되면 좌표가 빔', '시험 준비가 틀렸습니다 — 좌표가 이미 있습니다')
  const realFetch = globalThis.fetch
  let asked = 0
  process.env.KAKAO_REST_API_KEY = 'test'
  globalThis.fetch = async () => { asked++; return { ok: true, json: async () => ({ documents: [{ y: '37.6', x: '127.08' }] }) } }
  try {
    const healed = await callEv(tokenA, 'list', { clubId })
    const row = healed.data.events?.find((e) => e.id === pinId)
    says(row?.venueLat === 37.6 && row?.venueLng === 127.08, '목록을 읽으면 빈 좌표를 다시 찾아 채움', '빈 좌표가 그대로입니다: ' + row?.venueLat + ',' + row?.venueLng)
    const before = asked
    await callEv(tokenA, 'list', { clubId })
    says(asked === before, '채운 뒤에는 다시 묻지 않음', '좌표가 있는데 주소 검색을 또 불렀습니다')
  } finally {
    globalThis.fetch = realFetch
    delete process.env.KAKAO_REST_API_KEY
  }

  // 정확한 자리를 못 찾으면 길 · 구까지만 물어 대략 위치를 따로 둡니다. 지도 탭만 쓰는 값입니다
  const { roughCandidates } = await import('../../server/lib/geocode.js')
  says(JSON.stringify(roughCandidates('서울 중랑구 동일로 711 지하1층')) === JSON.stringify(['서울 중랑구 동일로', '서울 중랑구']), '대략 위치는 길과 구까지만 물음', '대략 위치를 물을 말이 다릅니다: ' + JSON.stringify(roughCandidates('서울 중랑구 동일로 711 지하1층')))
  says(roughCandidates('학생회관 3층').length === 0, '주소가 아니면 대략 위치를 묻지 않음', '주소가 아닌 말로 위치를 물었습니다')
  let osm = 0
  process.env.KAKAO_REST_API_KEY = 'test'
  globalThis.fetch = async (url) => {
    if (String(url).includes('kakao')) return { ok: false, status: 403 }
    osm++
    return { ok: true, json: async () => [{ lat: '37.59', lon: '127.08' }] }
  }
  try {
    const near = await callEv(tokenA, 'club-upsert-event', { ...base, title: '대략 위치 공연', venueAddress: '서울 중랑구 동일로 711' })
    const nearId = near.data.event?.id
    says(near.data.event?.venueLat === null && near.data.event?.aroundLat === 37.59 && near.data.event?.aroundLng === 127.08, '정확한 자리를 못 찾으면 대략 위치를 따로 적음', '대략 위치가 없습니다: ' + near.data.event?.venueLat + ' / ' + near.data.event?.aroundLat)
    const asked2 = osm
    const again = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: nearId, title: '대략 위치 공연 둘', venueAddress: '서울 중랑구 동일로 711' })
    says(osm === asked2 && again.data.event?.aroundLat === 37.59, '주소가 그대로면 대략 위치를 다시 묻지 않음', '주소가 그대로인데 대략 위치를 또 물었습니다')
    const exact = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: nearId, venueAddress: '서울 중랑구 동일로 711', venueLat: 37.5525, venueLng: 126.919 })
    says(exact.data.event?.venueLat === 37.5525 && exact.data.event?.aroundLat === null, '정확한 좌표가 생기면 대략 위치를 지움', '정확한 좌표와 대략 위치가 같이 남았습니다')
    await callEv(tokenA, 'club-delete-event', { clubId, eventId: nearId })
  } finally {
    globalThis.fetch = realFetch
    delete process.env.KAKAO_REST_API_KEY
  }

  // 이름과 주소가 함께 맞는 장소 — 주소만으로는 건물이나 길 위에 찍혀서, 이름까지 맞는 곳의 자리와 장소 번호를 씁니다
  const { addressCandidates, roadKey, pickPlace } = await import('../../server/lib/geocode.js')
  const gig = '서울 서대문구 연세로5길 26-17 지하'
  says(addressCandidates(gig).at(-1) === '서울 서대문구 연세로5길 26-17', '층 없이 적은 「지하」 도 떼고 물음', '「지하」 가 남았습니다: ' + addressCandidates(gig).at(-1))
  says(addressCandidates('서울 어느구 지하철로 12').length === 1, '길 이름 속의 「지하」 는 그대로 둠', '길 이름을 잘랐습니다')
  says(roadKey(gig) === '연세로5길 26-17', '주소에서 길 이름과 건물 번호만 견줌', '견줄 말이 다릅니다: ' + roadKey(gig))
  const places = [
    { id: '1', place_name: '긱하우스', road_address_name: '부산 해운대구 다른로 3', address_name: '부산 해운대구 우동 1', x: '129.1', y: '35.1' },
    { id: '2', place_name: '다른가게', road_address_name: '서울 서대문구 연세로5길 26-17', address_name: '서울 서대문구 창천동 1', x: '126.93', y: '37.55' },
    { id: '77', place_name: '긱 하우스 신촌', road_address_name: '서울 서대문구 연세로5길 26-17', address_name: '서울 서대문구 창천동 2-3', x: '126.9371', y: '37.5571' },
  ]
  says(pickPlace(places, '긱하우스', gig)?.id === '77', '이름과 주소가 함께 맞는 장소를 고름', '고른 장소가 다릅니다: ' + pickPlace(places, '긱하우스', gig)?.id)
  says(pickPlace(places.slice(0, 2), '긱하우스', gig) === null, '이름만 같거나 주소만 같은 곳은 받지 않음', '맞지 않는 장소를 받았습니다')
  // 실제 카카오에는 「긱라이브하우스」 로 등록돼 있었습니다 — 줄여 적은 이름도 같은 주소면 맞춥니다
  const live = [{ id: '12729676', place_name: '긱라이브하우스', road_address_name: '서울 서대문구 연세로5길 26-17', address_name: '서울 서대문구 창천동 62-15', x: '126.93', y: '37.55' }]
  says(pickPlace(live, '긱하우스', gig)?.id === '12729676', '줄여 적은 이름도 주소가 같으면 맞춤', '줄여 적은 이름을 못 맞췄습니다')
  says(pickPlace(live, '라하우스', gig) === null && pickPlace(live, '라이브클럽', gig) === null, '첫 글자가 다르거나 글자가 안 맞는 이름은 받지 않음', '다른 이름을 받았습니다')
  process.env.KAKAO_REST_API_KEY = 'test'
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => (String(url).includes('keyword') ? { documents: places } : { documents: [{ y: '37.5569', x: '126.9370' }] }),
  })
  try {
    const placed = await callEv(tokenA, 'club-upsert-event', { ...base, title: '장소를 찾는 공연', venueName: '긱하우스', venueAddress: gig })
    const ev = placed.data.event
    says(ev?.venueLat === 37.5571 && ev?.venuePlaceId === '77' && ev?.venuePlaceName === '긱 하우스 신촌', '공연장을 이름과 주소로 찾아 그 장소의 자리와 번호를 적음', '장소를 못 맞췄습니다: ' + ev?.venueLat + ' / ' + ev?.venuePlaceId)
    const renamed2 = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: ev?.id, title: '장소를 찾는 공연', venueName: '없는 이름의 가게', venueAddress: gig })
    says(renamed2.data.event?.venueLat === 37.5569 && renamed2.data.event?.venuePlaceId === '', '이름이 안 맞으면 주소의 자리만 쓰고 장소 번호는 비움', '이름이 다른데 장소가 남았습니다: ' + renamed2.data.event?.venueLat + ' / ' + renamed2.data.event?.venuePlaceId)
    await callEv(tokenA, 'club-delete-event', { clubId, eventId: ev?.id })
  } finally {
    globalThis.fetch = realFetch
    delete process.env.KAKAO_REST_API_KEY
  }

  await callEv(tokenA, 'club-delete-event', { clubId, eventId: pinId })
}

console.log('\n── 12.6 공연 당일 타임라인의 재료 ──')
/**
 * 공연 당일 화면은 적어 둔 견본 라인업으로 계산하고 있었습니다. 어느
 * 공연을 열어도 같은 네 팀이 섰습니다. 서는 팀과 조건을 공연에 남깁니다.
 */
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  const base = { clubId, title: '타임라인 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 100 }
  const runId = (await callEv(tokenA, 'club-upsert-event', base)).data.event.id
  const options = { startAt: '18:30', minutesPerSong: 5, talkMinutes: 5, changeMinutes: 10, rehearsalMinutes: 20, doorsBefore: 30, breakEvery: 2, breakMinutes: 10, bufferPerTeam: 3 }
  const plan = { teams: [{ name: '테스트동아리', songs: 4, ours: true }, { name: '  ', songs: 3 }, { name: '옆 동아리', songs: 3 }], options }

  const fresh = await callEv(tokenA, 'get', { eventId: runId })
  says(fresh.data.event?.runPlan === null, '안 짠 공연은 runPlan 이 null', '안 짠 공연에 타임라인이 있습니다: ' + JSON.stringify(fresh.data.event?.runPlan))

  const kept = check('운영진이 타임라인 재료를 남김', await callEv(tokenA, 'club-set-run-plan', { clubId, eventId: runId, plan }), 200)
  says(kept.data.event?.runPlan?.teams?.length === 2, '이름이 빈 팀은 버림', '빈 팀이 남았습니다: ' + JSON.stringify(kept.data.event?.runPlan?.teams))
  says(kept.data.event?.runPlan?.teams?.[0]?.ours === true && kept.data.event?.runPlan?.teams?.[1]?.ours === false, '우리 팀 표시가 남음', '우리 팀 표시가 틀렸습니다')
  says(kept.data.event?.runPlan?.options?.startAt === '18:30', '시작 시각이 남음', '시작 시각이 틀렸습니다')

  check('부원은 못 고침', await callEv(tokenC, 'club-set-run-plan', { clubId, eventId: runId, plan }), 403)
  check('다른 동아리 운영진은 못 고침', await callEv(tokenD, 'club-set-run-plan', { clubId: otherClub, eventId: runId, plan }), 403)
  // 쪽지가 없으면 운영진인지 볼 사람이 없습니다 — 다른 운영진 동작과 같이 403 입니다
  check('쪽지 없이는 못 고침', await callEv(null, 'club-set-run-plan', { clubId, eventId: runId, plan }), 403)
  check('팀이 13팀이면 거부', await callEv(tokenA, 'club-set-run-plan', { clubId, eventId: runId, plan: { teams: Array.from({ length: 13 }, (_, i) => ({ name: `팀${i}`, songs: 3 })), options } }), 400)
  check('시작 시각이 글자가 아니면 거부', await callEv(tokenA, 'club-set-run-plan', { clubId, eventId: runId, plan: { teams: plan.teams, options: { ...options, startAt: '25:00' } } }), 400)
  check('곡 수가 숫자가 아니면 거부', await callEv(tokenA, 'club-set-run-plan', { clubId, eventId: runId, plan: { teams: [{ name: '팀', songs: '많이' }], options } }), 400)

  // 직접 적은 시간표 — 곡 수로는 안 나오는, 대관 시간에 맞춘 시각들
  says(Array.isArray(kept.data.event?.runPlan?.schedule) && kept.data.event.runPlan.schedule.length === 0, '시간표를 안 보내면 빈 시간표', '시간표 칸이 없습니다: ' + JSON.stringify(kept.data.event?.runPlan))
  const schedule = [{ at: '14:00', until: '17:30', label: '리허설', note: '25곡' }, { at: '18:00', label: '  ' }, { at: '18:00', label: '관객 입장' }]
  const timed = check('운영진이 시간표를 직접 적음', await callEv(tokenA, 'club-set-run-plan', { clubId, eventId: runId, plan: { ...plan, schedule } }), 200)
  says(timed.data.event?.runPlan?.schedule?.length === 2, '내용이 빈 줄은 버림', '빈 줄이 남았습니다: ' + JSON.stringify(timed.data.event?.runPlan?.schedule))
  says(timed.data.event?.runPlan?.schedule?.[0]?.until === '17:30' && timed.data.event?.runPlan?.schedule?.[0]?.note === '25곡' && timed.data.event?.runPlan?.schedule?.[1]?.until === '', '끝나는 시각과 덧붙인 말이 남음', '시간표 줄이 틀렸습니다: ' + JSON.stringify(timed.data.event?.runPlan?.schedule))
  check('시각이 틀린 줄이 있으면 거부', await callEv(tokenA, 'club-set-run-plan', { clubId, eventId: runId, plan: { ...plan, schedule: [{ at: '25:00', label: '리허설' }] } }), 400)
  check('끝나는 시각이 틀려도 거부', await callEv(tokenA, 'club-set-run-plan', { clubId, eventId: runId, plan: { ...plan, schedule: [{ at: '14:00', until: '오후', label: '리허설' }] } }), 400)
  check('시간표가 21줄이면 거부', await callEv(tokenA, 'club-set-run-plan', { clubId, eventId: runId, plan: { ...plan, schedule: Array.from({ length: 21 }, (_, i) => ({ at: '10:00', label: '줄' + i })) } }), 400)

  // 공연 정보를 고쳐도 타임라인은 남아야 합니다 — 고치는 화면은 이 값을 모릅니다
  await callEv(tokenA, 'club-upsert-event', { ...base, eventId: runId, title: '타임라인 시험 (고침)' })
  const after = await callEv(tokenA, 'get', { eventId: runId })
  says(after.data.event?.title === '타임라인 시험 (고침)' && after.data.event?.runPlan?.teams?.length === 2, '공연을 고쳐도 타임라인이 남음', '공연을 고치니 타임라인이 사라졌습니다: ' + JSON.stringify(after.data.event?.runPlan))

  await callEv(tokenA, 'club-delete-event', { clubId, eventId: runId })
}

console.log('\n── 12.65 셋리스트는 공연 소개와 다른 칸 ──')
/**
 * 한 칸에 같이 적게 했더니 소개 글이 1번 곡으로 세어졌습니다. 따로 두고,
 * 이 칸을 모르는 화면이 공연을 고쳐도 셋리스트가 지워지지 않아야 합니다.
 */
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  const base = { clubId, title: '셋리스트 시험', startsAt: Date.now() + 7 * 86400000, venueName: '소극장', description: '연말 공연에 초대합니다.' }
  const made = await callEv(tokenA, 'club-upsert-event', { ...base, setlist: '1부\n첫 곡\n둘째 곡' })
  const setId = made.data.event.id
  says(made.data.event.setlist === '1부\n첫 곡\n둘째 곡' && made.data.event.description === '연말 공연에 초대합니다.', '소개와 셋리스트가 따로 남음', '칸이 섞였습니다: ' + JSON.stringify([made.data.event.description, made.data.event.setlist]))
  const edited = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: setId, title: '셋리스트 시험 (고침)' })
  says(edited.data.event.setlist === '1부\n첫 곡\n둘째 곡', '셋리스트를 안 보내고 고쳐도 셋리스트가 남음', '셋리스트가 지워졌습니다: ' + JSON.stringify(edited.data.event.setlist))
  const cleared = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: setId, setlist: '' })
  says(cleared.data.event.setlist === '', '빈 글자를 보내면 지워짐', '안 지워졌습니다')
  await callEv(tokenA, 'club-delete-event', { clubId, eventId: setId })
}

console.log('\n── 12.7 어느 동아리에서 온 관객인지 ──')
/**
 * 예매할 때 그 사람이 든 동아리를 적어 두는데 운영진 화면에는 안 나왔습니다.
 * 명단에 동아리 이름을 붙여 줍니다. 우리 부원은 「온 동아리」 가 아닙니다.
 */
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  const made = await callEv(tokenA, 'club-upsert-event', { clubId, title: '온 동아리 시험', startsAt: Date.now() + 8 * 86400000, venueName: '소극장', capacity: 100 })
  const fromId = made.data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: fromId, stage: 'selling' })
  check('다른 동아리 부원이 예매', await callEv(null, 'reserve', { eventId: fromId, name: '옆동아리', phone: '01077770001', headcount: 2, sourceClubId: otherClub }), 200)
  check('우리 부원이 예매', await callEv(null, 'reserve', { eventId: fromId, name: '우리부원', phone: '01077770002', headcount: 1, sourceClubId: clubId }), 200)
  check('동아리 없는 사람이 예매', await callEv(null, 'reserve', { eventId: fromId, name: '그냥관객', phone: '01077770003', headcount: 1 }), 200)
  const list = await callEv(tokenA, 'club-reservations', { clubId })
  const rows = (list.data.reservations ?? []).filter((r) => r.eventId === fromId)
  const named = rows.filter((r) => r.sourceClubName)
  says(named.length === 1 && named[0].name === '옆동아리' && named[0].sourceClubName.length > 0, '다른 동아리 부원에게만 동아리 이름이 붙음: ' + (named[0]?.sourceClubName ?? ''), '온 동아리 이름이 틀렸습니다: ' + JSON.stringify(rows.map((r) => [r.name, r.sourceClubName])))
  for (const [name, phone] of [['옆동아리', '01077770001'], ['우리부원', '01077770002'], ['그냥관객', '01077770003']]) {
    await callEv(null, 'cancel', { eventId: fromId, name, phone })
  }
  await callEv(tokenA, 'club-delete-event', { clubId, eventId: fromId })
}

console.log('\n── 13. 단계와 입금 ──')
/**
 * 전에는 둘 다 폰 안에 있었습니다. 그래서 「마감」 을 눌러도 예매가
 * 계속 들어왔고, 「입금 확인」 을 눌러도 관객 표는 안 살아났습니다.
 */
const liveId = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '단계 시험', startsAt: Date.now() + 20 * 86400000, venueName: '소극장', price: 5000 })).data.event.id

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

console.log('  ── 밴디 밖에서 받은 예매자 넣기 ──')
{
  const formGuests = [{ name: '폼관객', headcount: 2, phoneTail: '1234' }, { name: '폼둘' }, { name: '' }]
  check('부원은 못 넣음', await callEv(tokenC, 'club-add-guests', { clubId, eventId: liveId, guests: formGuests }), 403)
  check('남의 공연에는 못 넣음', await callEv(tokenD, 'club-add-guests', { clubId: otherClub, eventId: liveId, guests: formGuests }), 403)
  const put = check('운영진이 넣음', await callEv(tokenA, 'club-add-guests', { clubId, eventId: liveId, guests: formGuests }), 200)
  if (put.data.added !== 2) { console.log('  ✗ 이름 있는 두 명만 들어가야 합니다:', put.data); fails++ }
  const again = check('같은 명단을 다시 붙임', await callEv(tokenA, 'club-add-guests', { clubId, eventId: liveId, guests: formGuests }), 200)
  if (again.data.added !== 0 || again.data.already !== 2) { console.log('  ✗ 늘면 안 됩니다:', again.data); fails++ }
  const rows = (await callEv(tokenA, 'club-reservations', { clubId })).data.reservations || []
  const form = rows.find((r) => r.name === '폼관객')
  if (!form || !form.external || form.payState !== 'confirmed' || form.phoneTail !== '1234' || form.phone !== '' || form.headcount !== 2) {
    console.log('  ✗ 넣은 줄이 다릅니다:', form); fails++
  } else console.log('  입금 확인됨 · 뒷자리만 있는 줄로 들어감')
  const formIn = check('이름으로 찾아 입장', await callEv(tokenA, 'mark-attended', { clubId, reservationId: form?.id }), 200)
  if (formIn.data.reservation?.payState !== 'entered') { console.log('  ✗ entered 여야 합니다'); fails++ }
  const kept = check('입장한 뒤 다시 붙여도 그대로', await callEv(tokenA, 'club-add-guests', { clubId, eventId: liveId, guests: formGuests }), 200)
  const still = ((await callEv(tokenA, 'club-reservations', { clubId })).data.reservations || []).find((r) => r.id === form?.id)
  if (kept.data.added !== 0 || still?.payState !== 'entered') { console.log('  ✗ 입장이 되돌아갔습니다:', still?.payState); fails++ }
  check('관객이 직접 한 예매는 못 지움', await callEv(tokenA, 'club-remove-guest', { clubId, reservationId: resId }), 409)
  check('부원은 못 지움', await callEv(tokenC, 'club-remove-guest', { clubId, reservationId: form?.id }), 403)
  check('운영진이 지움', await callEv(tokenA, 'club-remove-guest', { clubId, reservationId: form?.id }), 200)
  const left = ((await callEv(tokenA, 'club-reservations', { clubId })).data.reservations || []).filter((r) => r.external)
  if (left.length !== 1 || left[0].name !== '폼둘') { console.log('  ✗ 한 명만 남아야 합니다:', left.map((r) => r.name)); fails++ }
  else console.log('  지운 줄만 사라짐')
}

check('취소', await callEv(null, 'cancel', { eventId: liveId, name: '늦은관객', phone: '01055556666' }), 200)
const after = await callEv(null, 'my-reservations', { name: '늦은관객', phone: '01055556666' })
const one = after.data.reservations?.[0]
if (one && one.payState !== 'cancelled') { console.log('  ✗ 취소가 payState 에 안 적혔습니다:', one.payState); fails++ }
else console.log('  취소도 두 칸에 같이')

console.log('  ── 되돌리는 길 ──')
/**
 * 되돌릴 수 없는 단추에는 되돌리는 길이 같이 있어야 합니다. 공연 당일
 * 입구에서 남을 먼저 들여보내는 일은 실제로 일어납니다.
 */
const undone = check('입장 물리기', await callEv(tokenA, 'mark-attended', { clubId, reservationId: resId, attended: false }), 200)
if (undone.data.reservation?.payState !== 'confirmed') { console.log('  ✗ 입금 확인된 자리로 돌아와야 합니다:', undone.data.reservation?.payState); fails++ }
else console.log('  입장만 풀리고 입금 확인은 남음')
if (undone.data.reservation?.status !== 'reserved') { console.log('  ✗ 옛 칸도 같이 풀려야 합니다:', undone.data.reservation?.status); fails++ }
check('다시 입장', await callEv(tokenA, 'mark-attended', { clubId, reservationId: resId }), 200)

console.log('  ── 입장 코드 (QR) ──')
/**
 * 티켓의 QR 은 그림 한 장이었습니다. 이제 예매마다 코드가 나오고 그게
 * QR 에 들어갑니다. 예매 번호는 넣을 수 없습니다. 연락처가 들어 있어서
 * 남의 폰 화면을 찍으면 그대로 읽힙니다.
 */
const qrShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '큐알 시험', startsAt: Date.now() + 21 * 86400000, venueName: '소극장', price: 5000 })).data.event.id
await callEv(tokenA, 'club-set-stage', { clubId, eventId: qrShow, stage: 'selling' })
const qrBooked = check('예매하면 입장 코드가 나옴', await callEv(null, 'reserve', { eventId: qrShow, name: '큐알관객', phone: '01022229999' }), 200)
const qrCode = qrBooked.data.reservation?.entryCode || ''
const qrResId = qrBooked.data.reservation?.id
if (!/^[2-9A-HJ-NP-Z]{12}$/.test(qrCode)) { console.log('  ✗ 입장 코드 모양이 아닙니다:', qrCode); fails++ }
else if (qrCode.includes('2222') || qrCode.includes('9999')) { console.log('  ✗ 코드에 연락처가 비칩니다'); fails++ }
else console.log('  코드에는 연락처가 없음')

const qrAgain = await callEv(null, 'reserve', { eventId: qrShow, name: '큐알관객', phone: '01022229999', headcount: 2 })
if (qrAgain.data.reservation?.entryCode !== qrCode) { console.log('  ✗ 매수만 고쳤는데 코드가 바뀌었습니다'); fails++ }
else console.log('  매수를 고쳐도 코드는 그대로')

const qrMine = await callEv(null, 'my-reservations', { name: '큐알관객', phone: '01022229999' })
if (qrMine.data.reservations?.find((r) => r.eventId === qrShow)?.entryCode !== qrCode) { console.log('  ✗ 내 예매 목록의 코드가 다릅니다'); fails++ }
else console.log('  내 예매 목록에서도 같은 코드')

check('코드로 입장 — 입금 확인 전', await callEv(tokenA, 'mark-attended', { clubId, entryCode: qrCode }), 409)
await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: qrResId })
check('남이 우리 코드로 입장 처리', await callEv(tokenD, 'mark-attended', { clubId: otherClub, entryCode: qrCode }), 403)
check('쪽지 없이 코드로 입장 처리', await callEv(null, 'mark-attended', { clubId, entryCode: qrCode }), 403)
check('없는 코드', await callEv(tokenA, 'mark-attended', { clubId, entryCode: 'ZZZZZZZZZZZZ' }), 404)
const qrIn = check('코드로 입장', await callEv(tokenA, 'mark-attended', { clubId, entryCode: qrCode.toLowerCase() }), 200)
if (qrIn.data.reservation?.id !== qrResId || qrIn.data.reservation?.payState !== 'entered') { console.log('  ✗ 그 예매가 입장으로 안 바뀌었습니다'); fails++ }
else console.log('  코드로 찾은 예매가 입장 처리됨')

// 입구 기기에서 찍은 입장을 운영진의 다른 기기가 받아 봅니다
check('남은 우리 최근 입장을 못 봄', await callEv(tokenD, 'club-entry-feed', { clubId }), 403)
check('쪽지 없이 최근 입장 보기', await callEv(null, 'club-entry-feed', { clubId }), 403)
const feed1 = check('최근 입장 읽기', await callEv(tokenA, 'club-entry-feed', { clubId }), 200).data.feed
const lastIn = feed1[feed1.length - 1]
if (lastIn?.code !== qrCode || lastIn?.attended !== true || typeof lastIn?.at !== 'number' || 'name' in lastIn || 'phone' in lastIn) { console.log('  ✗ 최근 입장이 다릅니다: ' + JSON.stringify(lastIn)); fails++ }
else console.log('  방금 찍은 입장이 코드로만 적힘 — 이름 · 연락처 없음')
await callEv(tokenA, 'mark-attended', { clubId, entryCode: qrCode, attended: false })
const feed2 = (await callEv(tokenA, 'club-entry-feed', { clubId })).data.feed
if (feed2[feed2.length - 1]?.attended !== false || feed2.length > 12) { console.log('  ✗ 입장 취소가 안 적혔습니다: ' + JSON.stringify(feed2.slice(-1))); fails++ }
else console.log('  입장 취소도 적힘')
await callEv(tokenA, 'mark-attended', { clubId, entryCode: qrCode })

// 코드가 생기기 전에 들어온 예매도 명단을 열면 채워집니다
const qrList = await callEv(tokenA, 'club-reservations', { clubId })
const noCode = (qrList.data.reservations || []).filter((r) => !r.entryCode)
if (noCode.length > 0) { console.log('  ✗ 코드 없는 예매가 남았습니다:', noCode.length); fails++ }
else console.log('  명단의 예매에는 전부 코드가 있음')
const codes = (qrList.data.reservations || []).map((r) => r.entryCode)
if (new Set(codes).size !== codes.length) { console.log('  ✗ 코드가 겹칩니다'); fails++ }

console.log('  ── 남의 동아리 예매에 손대기 ──')
/**
 * 「운영진이다」 만으로는 아무것도 보증하지 않습니다 — 동아리 등록은
 * 누구나, 그 자리에서 운영진입니다. 손대려는 예매가 우리 것인지를 봅니다.
 */
check('남이 우리 예매를 입장 처리', await callEv(tokenD, 'mark-attended', { clubId: otherClub, reservationId: resId }), 403)
check('남이 우리 예매를 입금 확인', await callEv(tokenD, 'club-confirm-paid', { clubId: otherClub, reservationId: resId }), 403)
check('남이 우리 예매를 환불 표시', await callEv(tokenD, 'club-mark-refunded', { clubId: otherClub, reservationId: resId }), 403)
check('쪽지 없이 입장 처리', await callEv(null, 'mark-attended', { clubId, reservationId: resId }), 403)

console.log('  ── 환불 표시 ──')
/**
 * 밴디가 돈을 보내지는 않습니다(계좌이체). 운영진이 통장에서 보내고
 * 여기 표시만 합니다. 그래도 적을 자리가 있어야 예매자 화면의 「운영진이
 * 확인한 뒤 돌려줍니다」 가 빈말이 아닙니다.
 */
const back = await callEv(null, 'reserve', { eventId: liveId, name: '환불이', phone: '01099990000' })
const backId = back.data.reservation?.id
await callEv(null, 'report-paid', { eventId: liveId, name: '환불이', phone: '01099990000' })
await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: backId })
check('취소하지 않은 예매를 환불 표시', await callEv(tokenA, 'club-mark-refunded', { clubId, reservationId: backId }), 409)
check('부원은 환불 표시 못 함', await callEv(tokenC, 'club-mark-refunded', { clubId, reservationId: backId }), 403)
check('예매자가 취소', await callEv(null, 'cancel', { eventId: liveId, name: '환불이', phone: '01099990000' }), 200)
const paidBack = check('운영진이 「돌려줬다」', await callEv(tokenA, 'club-mark-refunded', { clubId, reservationId: backId }), 200)
if (paidBack.data.reservation?.payState !== 'refunded') { console.log('  ✗ refunded 여야 합니다:', paidBack.data.reservation?.payState); fails++ }
if (!paidBack.data.reservation?.refundedAt) { console.log('  ✗ 돌려준 시각이 안 적혔습니다'); fails++ }
else console.log('  돌려준 시각까지 적힘')
const seen = await callEv(null, 'my-reservations', { name: '환불이', phone: '01099990000' })
if (seen.data.reservations?.[0]?.payState !== 'refunded') { console.log('  ✗ 예매자 쪽에 안 보입니다:', seen.data.reservations?.[0]?.payState); fails++ }
else console.log('  예매자 화면에도 보임')
const back2 = check('잘못 누른 표시 물리기', await callEv(tokenA, 'club-mark-refunded', { clubId, reservationId: backId, refunded: false }), 200)
if (back2.data.reservation?.payState !== 'cancelled') { console.log('  ✗ 취소로 돌아와야 합니다:', back2.data.reservation?.payState); fails++ }
if (back2.data.reservation?.refundedAt) { console.log('  ✗ 돌려준 시각이 남았습니다'); fails++ }
else console.log('  표시만 풀리고 취소는 그대로')

// 돈을 받은 적 없는 취소 — 돌려줄 것이 없습니다
const neverPaid = (await callEv(null, 'my-reservations', { name: '늦은관객', phone: '01055556666' })).data.reservations?.[0]?.id
check('받은 적 없는 돈을 돌려줬다고 표시', await callEv(tokenA, 'club-mark-refunded', { clubId, reservationId: neverPaid }), 409)

// 취소하며 적은 환불 계좌 — 운영진 목록에만 나가고, 환불 완료로 표시하면 지워집니다
{
  const says = (ok, good, bad) => { if (ok) console.log('  ✓ ' + good); else { fails += 1; console.log('  ✗ ' + bad) } }
  const who = { eventId: liveId, name: '계좌이', phone: '01033337777' }
  const acct = { name: '시험은행', account: '000-0000-0000', holder: '계좌이' }
  const made = await callEv(null, 'reserve', who)
  if (!made.data.reservation) console.log('  예매 실패:', JSON.stringify(made.data))
  const rid = made.data.reservation?.id
  await callEv(null, 'report-paid', who)
  await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: rid })
  check('틀린 계좌로는 취소되지 않음', await callEv(null, 'cancel', { ...who, refundAccount: { ...acct, account: '계좌' } }), 400)
  check('환불 계좌와 함께 취소', await callEv(null, 'cancel', { ...who, refundAccount: acct }), 200)
  const forClub = (await callEv(tokenA, 'club-reservations', { clubId })).data.reservations.find((r) => r.id === rid)
  const forAnyone = (await callEv(null, 'my-reservations', { name: who.name, phone: who.phone })).data.reservations?.[0]
  const ok1 = forClub?.refundAccount?.account === acct.account && forClub.refundAccount.name === acct.name && !forAnyone?.refundAccount
  says(ok1, '환불 계좌는 운영진 목록에만 나감', '환불 계좌가 어긋납니다: ' + JSON.stringify([forClub?.refundAccount, forAnyone?.refundAccount]))
  check('부원은 목록을 못 봄', await callEv(tokenC, 'club-reservations', { clubId }), 403)
  check('환불 완료로 표시', await callEv(tokenA, 'club-mark-refunded', { clubId, reservationId: rid }), 200)
  const after = (await callEv(tokenA, 'club-reservations', { clubId })).data.reservations.find((r) => r.id === rid)
  says(after?.payState === 'refunded' && !after.refundAccount, '환불 완료 뒤 계좌가 지워짐', '계좌가 남았습니다: ' + JSON.stringify(after?.refundAccount))

  // 입금 전 취소에는 계좌를 남기지 않습니다 — 돌려줄 돈이 없습니다
  const who2 = { eventId: liveId, name: '안낸이', phone: '01033335555' }
  const rid2 = (await callEv(null, 'reserve', who2)).data.reservation?.id
  await callEv(null, 'cancel', { ...who2, refundAccount: acct })
  const unpaid = (await callEv(tokenA, 'club-reservations', { clubId })).data.reservations.find((r) => r.id === rid2)
  says(unpaid?.payState === 'cancelled' && !unpaid.refundAccount, '입금 전 취소에는 계좌를 남기지 않음', '계좌가 남았습니다')

  // 입금했다고 알리기만 하고 취소 — 계좌가 남고, 운영진이 환불 완료로 표시할 수 있습니다
  const who3 = { eventId: liveId, name: '알린이', phone: '01033336666' }
  const rid3 = (await callEv(null, 'reserve', who3)).data.reservation?.id
  await callEv(null, 'report-paid', who3)
  await callEv(null, 'cancel', { ...who3, refundAccount: acct })
  const told = (await callEv(tokenA, 'club-reservations', { clubId })).data.reservations.find((r) => r.id === rid3)
  says(told?.refundAccount?.holder === '계좌이', '입금을 알린 취소에는 계좌가 남음', '계좌가 없습니다')
  check('그 예매를 환불 완료로 표시', await callEv(tokenA, 'club-mark-refunded', { clubId, reservationId: rid3 }), 200)
}

// 환불까지 끝난 자리에 다시 예매하면 입금은 처음부터입니다
await callEv(tokenA, 'club-mark-refunded', { clubId, reservationId: backId })
const again2 = check('환불받은 사람이 다시 예매', await callEv(null, 'reserve', { eventId: liveId, name: '환불이', phone: '01099990000' }), 200)
if (again2.data.reservation?.payState !== 'waiting') { console.log('  ✗ 새 예매는 입금 전이어야 합니다:', again2.data.reservation?.payState); fails++ }
else console.log('  새 예매는 입금 전 — 환불 표시가 안 따라옴')
check('새 예매는 바로 입장도 안 됨', await callEv(tokenA, 'mark-attended', { clubId, reservationId: backId }), 409)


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
const inboxHadC = (await call(tokenA, 'inbox', { clubId })).data.requests?.some((r) => r.userId === C)
if (!inboxHadC) { console.log('  ✗ 지우기 전에 C 의 신청이 신청함에 있어야 합니다'); fails++ }

/*
  끝난 공연의 예매는 남아야 합니다 — 전자상거래법상 보관하는 거래 기록이고,
  화면의 약관 문단이 그렇게 약속합니다. 같은 사람이 지난 공연과 다가올
  공연을 하나씩 예매해 두고, 지운 뒤에 **하나만** 사라지는지 봅니다.
*/
const pastId = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '이미 끝난 공연', startsAt: Date.now() - 30 * 86400000, venueName: '소극장', capacity: 100 })).data.event.id
await callEv(tokenA, 'club-set-stage', { clubId, eventId: pastId, stage: 'selling' })
{
  // 달력은 지난 달도 그립니다 — 로그인 없이도 includePast 로 지난 공연을 받고, 안 주면 빠집니다
  const withPast = (await callEv(null, 'list', { limit: 200, includePast: true })).data.events || []
  const noPast = (await callEv(null, 'list', { limit: 200 })).data.events || []
  const ok = withPast.some((e) => e.id === pastId) && !noPast.some((e) => e.id === pastId) && !withPast.some((e) => e.stage === 'draft')
  if (!ok) { fails += 1; console.log('  ✗ 지난 공연 목록이 다릅니다', withPast.some((e) => e.id === pastId), noPast.some((e) => e.id === pastId)) }
  else console.log('  ✓ 지난 공연은 includePast 일 때만 목록에 나옴 (초안 제외)')
}
// C 가 로그인한 채 예매합니다 — 계정 삭제는 그 계정이 한 예매만 지웁니다
await callEv(tokenC, 'reserve', { eventId: pastId, name: '부원', phone: '01077778888' })

await callEv(tokenC, 'reserve', { eventId: liveId, name: '부원', phone: '01077778888' })
/*
  지우기 전 자리 수를 적어 둡니다.

  처음에는 「지우고 나면 1이어야 한다」 로 못 박았는데, 다른 시험이 같은
  공연에 예매를 더 넣자 그 숫자가 낡았습니다. 시험이 제품이 아니라 다른
  시험 때문에 깨진 것입니다. 보고 싶은 것은 **지운 만큼 줄었는가** 이니
  그것만 봅니다.
*/
const seatsBefore = (await callEv(null, 'get', { eventId: liveId })).data.event?.reservedCount ?? 0
const preC = check('부원 C 의 미리 보기', await call(tokenC, 'delete-account-preview', { phone: '010-7777-8888' }), 200)
console.log('  →', JSON.stringify(preC.data.preview))
if (preC.data.preview.clubsRemoved?.length !== 0) { console.log('  ✗ 부원이 있는 동아리가 지워질 목록에 들었습니다'); fails++ }
if (!preC.data.preview.clubsLeft?.some((x) => x.clubId === clubId)) { console.log('  ✗ 소속만 떼는 목록에 없습니다'); fails++ }
if (preC.data.preview.reservationsRemoved !== 1) { console.log('  ✗ 지워질 예매가 1건이어야 하는데', preC.data.preview.reservationsRemoved); fails++ }
if (preC.data.preview.reservationsKept !== 1) { console.log('  ✗ 남을 예매가 1건이어야 하는데', preC.data.preview.reservationsKept); fails++ }
else console.log('  미리 보기: 1건은 지워지고, 끝난 공연 1건은 남는다고 알려 줌')

// 남의 번호를 보내도 그 사람 예매는 안 지워집니다 — 버릴 계정 E2 가 C 의 번호를 보냄
{
  const victimRes = await callEv(null, 'reserve', { eventId: liveId, name: '남의관객', phone: '01077770000' })
  const pre = await call(tokenG, 'delete-account-preview', { phone: '010-7777-0000' })
  if (pre.data?.preview?.reservationsRemoved !== 0) { console.log('  ✗ 남의 예매가 지워질 목록에 들었습니다', JSON.stringify(pre.data?.preview)); fails++ }
  else console.log('  계정 삭제에 남의 번호를 넣어도 남의 예매는 0건')
  await callEv(null, 'cancel', { eventId: liveId, name: '남의관객', phone: '01077770000' })
  void victimRes
}
check('C 가 계정을 지움', await call(tokenC, 'delete-account', { phone: '010-7777-8888' }), 200)
check('동아리는 그대로 (이름이 아직 잡혀 있습니다)', await call(tokenG, 'claim', { clubName: '테스트동아리', school: '테스트대' }), 409)
const roster = check('명단에서 C 만 빠짐', await call(tokenA, 'members', { clubId }), 200)
if (roster.data.members?.some((x) => x.userId === C)) { console.log('  ✗ C 가 명단에 남았습니다'); fails++ }
else console.log(`  남은 부원 ${roster.data.members?.length}명 — 동아리는 살아 있음`)
// 신청함 전체를 찍으면 가려지니 C 의 줄만 봅니다
const inboxAfter = await call(tokenA, 'inbox', { clubId })
if (inboxAfter.data.requests?.some((r) => r.userId === C)) { console.log('  ✗ 지운 사람의 이름이 남의 신청함에 남았습니다'); fails++ }
else console.log('  처리된 신청까지 같이 지워져 신청함에서 이름이 사라짐')

const resLeft = await callEv(null, 'my-reservations', { name: '부원', phone: '01077778888' })
const rows = resLeft.data.reservations ?? []
if (rows.length !== 1) { console.log('  ✗ 끝난 공연 것 1건만 남아야 하는데', rows.length); fails++ }
else if (rows[0].eventId !== pastId) { console.log('  ✗ 남은 것이 끝난 공연의 예매가 아닙니다:', rows[0].eventTitle); fails++ }
else console.log(`  안 지난 공연 예매는 지워지고, 끝난 공연 것(${rows[0].eventTitle})은 남음`)

// 지운 예매만큼 자리가 돌아왔는가 — 안 줄이면 없는 관객이 자리를 잡습니다
const liveNow = await callEv(null, 'get', { eventId: liveId })
if (liveNow.data.event?.reservedCount !== seatsBefore - 1) { console.log(`  ✗ 자리 수가 ${seatsBefore} 에서 1 줄어 ${seatsBefore - 1} 이어야 하는데`, liveNow.data.event?.reservedCount); fails++ }
else console.log('  지운 예매만큼 자리도 돌아옴')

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

console.log('\n── 15. 초대 — 부원 코드는 여러 번, 운영진 코드는 한 번 ──')
/**
 * 코드가 둘입니다.
 *
 *   부원 코드    동아리에 하나. 여러 사람이 같은 코드로 들어옵니다
 *   운영진 코드  부를 때 만들고, 한 사람이 쓰면 버려집니다
 *
 * 전에는 코드를 하나로 두고 「다음 사람은 운영진으로」 를 동아리에 걸어
 * 뒀습니다. 그 표시가 켜진 동안에는 부원 코드를 보고 온 신입도 운영진이
 * 골라진 채로 승인 화면에 떴습니다.
 *
 * 여기서 보는 것 — 남은 못 만든다, 코드로 동아리를 찾는다, 운영진 코드로
 * 신청한 사람에게만 표시가 붙는다, **쓴 코드는 다음 사람에게 안 통한다**,
 * 날짜가 지나면 못 쓴다, 코드로 오면 승인 없이 그 자리에서 운영진이다.
 */
const lead = 'kakao_invite_lead'
const called = 'kakao_invited'
const tokenLead = issueSessionToken(lead)
const tokenCalled = issueSessionToken(called)
const inviteClub = (await call(tokenLead, 'claim', { clubName: '초대시험동아리', school: '초대대', userName: '부른사람', userInitial: '부' })).data.membership.clubId
const joinAs = (token, name, code) => call(token, 'create', { kind: 'join', clubId: inviteClub, clubName: '초대시험동아리', school: '초대대', userName: name, userInitial: name.slice(0, 1), ...(code ? { code } : {}) })
const pendingOf = async (userId) => (await call(tokenLead, 'inbox', { clubId: inviteClub })).data.requests.find((r) => r.userId === userId && r.state === 'pending')
const approveByLead = async (userId) => {
  const p = await pendingOf(userId)
  return p ? call(tokenLead, 'decide', { requestId: p.id, state: 'approved' }) : { status: 0 }
}

check('clubId 없이 초대', await call(tokenLead, 'invite', {}), 400)
check('남이 남의 동아리 운영진 코드 만들기', await call(tokenA, 'invite', { clubId: inviteClub, role: 'manager' }), 403)
const seat0 = check('운영진이 읽으면 운영진 코드는 아직 없음', await call(tokenLead, 'invite', { clubId: inviteClub }), 200)
const memberCode = seat0.data.code
if (seat0.data.managerCode !== '' || !memberCode) { console.log('  ✗ 만들기 전인데 운영진 코드가 있습니다:', seat0.data.managerCode); fails++ }
else console.log('  부원 코드:', memberCode, '· 운영진 코드: 없음')

console.log('  ── 코드로 동아리 찾기 ──')
check('너무 짧은 코드', await call(tokenCalled, 'find-code', { code: 'AB' }), 400)
check('없는 코드', await call(tokenCalled, 'find-code', { code: 'ZZZZ9999' }), 404)
check('로그인 없이 찾기', await call('', 'find-code', { code: memberCode }), 401)
const foundMember = check('부원 코드로 찾기', await call(tokenCalled, 'find-code', { code: memberCode.toLowerCase() }), 200)
if (foundMember.data.club?.id !== inviteClub || foundMember.data.role !== 'member') { console.log('  ✗ 다른 동아리가 나왔습니다'); fails++ }
else console.log('  소문자로 적어도 찾고, 부원 코드라고 알려 줌')

console.log('  ── 운영진 코드 ──')
const madeCode = check('운영진 코드 만들기', await call(tokenLead, 'invite', { clubId: inviteClub, role: 'manager' }), 200)
const managerCode = madeCode.data.managerCode
if (!/^[2-9A-Z]{10}$/.test(managerCode) || managerCode === memberCode) { console.log('  ✗ 운영진 코드가 이상합니다:', managerCode); fails++ }
else console.log('  열 글자, 부원 코드와 다름')
const madeAgain = await call(tokenLead, 'invite', { clubId: inviteClub, role: 'manager' })
if (madeAgain.data.managerCode !== managerCode) { console.log('  ✗ 시트를 다시 열었더니 코드가 바뀌었습니다 — 보낸 코드가 죽습니다'); fails++ }
else console.log('  다시 열어도 같은 코드')
const foundManager = check('운영진 코드로 찾기', await call(tokenCalled, 'find-code', { code: managerCode }), 200)
if (foundManager.data.role !== 'manager' || foundManager.data.club?.id !== inviteClub) { console.log('  ✗ 운영진 코드라고 안 알려 줍니다'); fails++ }
if ((await call(tokenLead, 'invite', { clubId: inviteClub })).data.managerCode !== managerCode) { console.log('  ✗ 찾기만 했는데 코드가 버려졌습니다'); fails++ }
else console.log('  찾는 것만으로는 안 버려짐')

const joinedCalled = check('운영진 코드로 신청', await joinAs(tokenCalled, '불려온사람', managerCode), 200)
// 운영진 코드로 오면 승인 없이 그 자리에서 운영진입니다 (2027-01-01)
if (joinedCalled.data.joined !== true || joinedCalled.data.membership?.role !== 'manager' || (await readMemberRole(inviteClub, called)) !== 'manager') { console.log('  ✗ 운영진 코드로 왔는데 바로 운영진이 안 됐습니다:', JSON.stringify(joinedCalled.data)); fails++ }
else console.log('  코드로 오면 그 자리에서 운영진')
if (joinedCalled.data.request?.state !== 'approved' || joinedCalled.data.request?.invitedRole !== 'manager' || (await pendingOf(called))) { console.log('  ✗ 받은 줄로 안 남았거나 기다리는 신청이 남았습니다:', JSON.stringify(joinedCalled.data.request)); fails++ }
else console.log('  신청은 받은 줄로 남고, 기다리는 신청은 없음')
if ((await call(tokenLead, 'invite', { clubId: inviteClub })).data.managerCode !== '') { console.log('  ✗ 쓴 코드가 남아 있습니다'); fails++ }
else console.log('  쓴 코드는 버려짐')
check('쓴 코드로 다시 찾으면', await call(tokenA, 'find-code', { code: managerCode }), 404)

// 같은 코드를 본 두 번째 사람 — 단톡에 잘못 올라간 경우입니다
const secondIn = 'kakao_invited_second'
check('쓴 코드로 두 번째 사람이 신청', await joinAs(issueSessionToken(secondIn), '두번째', managerCode), 200)
if ((await pendingOf(secondIn))?.invitedRole !== 'member') { console.log('  ✗ 한 번 쓴 코드로 두 번째 사람까지 운영진 표시가 붙었습니다'); fails++ }
else console.log('  두 번째 사람은 그냥 신청')

// 부원 코드는 여러 번
const plain = 'kakao_invite_plain'
const tokenPlain = issueSessionToken(plain)
const third = 'kakao_invite_third'
const leadDevice = 'device-token-of-invite-lead-0001'
await call(tokenLead, 'push-token', { token: leadDevice })
for (const [who, name] of [[plain, '그냥부원'], [third, '세번째']]) {
  const r = await joinAs(issueSessionToken(who), name, memberCode)
  // 초대 링크(부원 코드)로 오면 승인 없이 그 자리에서 부원입니다 (2026-12-14)
  if (r.data.joined !== true || r.data.membership?.role !== 'member' || (await readMemberRole(inviteClub, who)) !== 'member') { console.log('  ✗ 초대 링크로 왔는데 바로 부원이 안 됐습니다:', who, JSON.stringify(r.data)); fails++ }
  if (r.data.request?.code !== memberCode || r.data.request?.realName !== name || r.data.request?.state !== 'approved') { console.log('  ✗ 받은 줄에 링크 표시나 실명이 없습니다:', JSON.stringify(r.data.request)); fails++ }
}
console.log('  부원 코드는 두 사람이 써도 그대로, 둘 다 승인 없이 바로 부원')
{
  // 받은 뒤 본인이 실명을 바꿔도 명단은 운영진이 보고 받은 실명입니다
  await call(tokenPlain, 'me-save', { realName: '바꾼이름' })
  const row = (await call(tokenLead, 'members', { clubId: inviteClub })).data.members.find((m) => m.userId === plain)
  if (row?.realName !== '그냥부원') { console.log('  ✗ 들어온 뒤 바꾼 실명이 명단에 보입니다:', row?.realName); fails++ }
  else console.log('  들어온 뒤 실명을 바꿔도 명단은 받은 때의 실명')
  // 실명이 없으면 신청을 안 받습니다
  const nameless = issueSessionToken('kakao_invite_nameless')
  // 신청함의 이름은 지금의 프로필에서 — 보낼 때 기기에 「밴디 사용자」 가 있었어도
  {
    const late = 'kakao_invite_lateNick'
    const tk = issueSessionToken(late)
    await joinAs(tk, '밴디 사용자', memberCode)
    await call(tk, 'me-save', { nickname: '진짜닉' })
    const seenRow = (await call(tokenLead, 'inbox', { clubId: inviteClub })).data.requests.find((r) => r.userId === late)
    if (seenRow?.userName !== '진짜닉' || seenRow?.userInitial !== '진') { console.log('  ✗ 신청함이 보낼 때의 닉네임을 보입니다:', seenRow?.userName); fails++ }
    else console.log('  신청함의 이름은 지금의 프로필 닉네임')
  }
  check('실명 없이 신청', await call(nameless, 'create', { kind: 'join', clubId: inviteClub, clubName: '초대시험동아리', school: '초대대', userName: '익명', userInitial: '익', code: memberCode, noRealName: true }), 400)
}
{
  // 운영진 화면의 「새로 들어온 부원」 은 받은 신청 줄을 읽습니다 — 코드로 온 사람도 거기에 있어야 합니다
  const seen = (await call(tokenLead, 'inbox', { clubId: inviteClub })).data.requests.find((r) => r.userId === plain)
  if (seen?.state !== 'approved' || !seen?.decidedAt || seen?.code !== memberCode) { console.log('  ✗ 코드로 온 사람이 받은 줄로 안 남았습니다:', JSON.stringify(seen)); fails++ }
  else console.log('  코드로 온 사람도 받은 줄로 남음')
  // 운영진 기기로 알립니다
  const told = pushed.filter((x) => x.tokens.includes(leadDevice) && x.message.body.includes('초대 링크로 가입했습니다') && !x.message.body.includes('밴디 사용자'))
  if (told.length !== 2 || told[0].message.link !== '/ui/console/members' || !told[0].message.body.startsWith('그냥부원')) { console.log('  ✗ 운영진 기기로 간 알림이 다릅니다:', JSON.stringify(told)); fails++ }
  else console.log('  들어올 때마다 운영진 기기로 알림')
}

if ((await call(tokenCalled, 'membership')).data.membership?.role !== 'manager') { console.log('  ✗ 운영진으로 안 들어갔습니다'); fails++ }
else console.log('  called 는 운영진으로 들어감')
{
  // 다른 운영진 기기로 알립니다 — 모르는 사람이면 바로 내보낼 수 있어야 합니다
  const more = 'kakao_invite_more'
  const codeMore = (await call(tokenLead, 'invite', { clubId: inviteClub, role: 'manager' })).data.managerCode
  await joinAs(issueSessionToken(more), '또온사람', codeMore)
  const told = pushed.filter((x) => x.tokens.includes(leadDevice) && x.message.body.includes('운영진 코드로 운영진이 됐습니다'))
  if ((await readMemberRole(inviteClub, more)) !== 'manager' || told.length !== 1 || !told[0].message.body.startsWith('또온사람') || told[0].message.link !== '/ui/console/members') { console.log('  ✗ 운영진 코드로 들어온 알림이 다릅니다:', JSON.stringify(told)); fails++ }
  else console.log('  운영진 코드로 들어오면 운영진 기기로 알림')
}
{
  // 내보낸 사람은 운영진 코드를 받아도 승인을 거칩니다
  const back = 'kakao_invite_back'
  const tkBack = issueSessionToken(back)
  await joinAs(tkBack, '돌아온사람', memberCode)
  await call(tokenLead, 'remove-member', { clubId: inviteClub, userId: back })
  const codeBack = (await call(tokenLead, 'invite', { clubId: inviteClub, role: 'manager' })).data.managerCode
  const r = await joinAs(tkBack, '돌아온사람', codeBack)
  if (r.data.joined === true || (await readMemberRole(inviteClub, back)) !== null || (await pendingOf(back))?.invitedRole !== 'manager') { console.log('  ✗ 내보낸 사람이 운영진 코드로 바로 들어왔습니다:', JSON.stringify(r.data)); fails++ }
  else console.log('  내보낸 사람은 운영진 코드로 와도 승인을 거침')
}
await call(tokenLead, 'decide', { requestId: (await pendingOf(secondIn)).id, state: 'approved' })
if ((await readMemberRole(inviteClub, secondIn)) !== 'member') { console.log('  ✗ 두 번째 사람이 운영진이 됐습니다'); fails++ }
else console.log('  두 번째 사람은 부원')

check('부원은 코드를 못 읽음', await call(tokenPlain, 'invite', { clubId: inviteClub }), 403)
check('부원은 운영진 코드를 못 만듦', await call(tokenPlain, 'invite', { clubId: inviteClub, role: 'manager' }), 403)

console.log('  ── 바꾸기 · 없애기 · 날짜 ──')
const codeA = (await call(tokenLead, 'invite', { clubId: inviteClub, role: 'manager' })).data.managerCode
const codeB = check('새 코드로 바꾸기', await call(tokenLead, 'invite', { clubId: inviteClub, renew: true }), 200).data.managerCode
if (!codeB || codeB === codeA) { console.log('  ✗ 코드가 안 바뀌었습니다'); fails++ }
check('바꾸기 전 코드는 못 씀', await call(tokenA, 'find-code', { code: codeA }), 404)
const invGone = check('없애기', await call(tokenLead, 'invite', { clubId: inviteClub, revoke: true }), 200)
if (invGone.data.managerCode !== '') { console.log('  ✗ 없앴는데 남아 있습니다'); fails++ }
check('없앤 코드는 못 씀', await call(tokenA, 'find-code', { code: codeB }), 404)

// 날짜가 지난 코드 — 문서를 직접 고쳐 이레가 지난 것처럼 만듭니다
const { getAdminDb: stubDb } = await import('./stub-firestore.mjs')
const codeOld = (await call(tokenLead, 'invite', { clubId: inviteClub, role: 'manager' })).data.managerCode
await stubDb().collection('clubs').doc(inviteClub).update({ managerInviteExpiresAt: Date.now() - 1000 })
check('날짜가 지난 코드로 찾으면', await call(tokenA, 'find-code', { code: codeOld }), 410)
const late = 'kakao_invite_late'
await joinAs(issueSessionToken(late), '늦은사람', codeOld)
if ((await pendingOf(late))?.invitedRole !== 'member') { console.log('  ✗ 지난 코드로 운영진 표시가 붙었습니다'); fails++ }
else console.log('  지난 코드로 신청하면 그냥 신청')
if ((await call(tokenLead, 'invite', { clubId: inviteClub })).data.managerCode !== '') { console.log('  ✗ 지난 코드가 살아 있는 것으로 읽힙니다'); fails++ }

console.log('  ── 코드로 신청 · 내보내기 · 부원 코드 바꾸기 ──')
{
  const says = (ok, good, bad) => { if (ok) console.log('  ' + good); else { console.log('  ✗ ' + bad); fails++ } }
  // 틀린 코드는 그냥 신청입니다
  const wrong = 'kakao_invite_wrong'
  const w = await joinAs(issueSessionToken(wrong), '틀린코드', 'ZZZZ9999')
  says(w.data.joined !== true && (await readMemberRole(inviteClub, wrong)) === null && Boolean(await pendingOf(wrong)), '틀린 코드로는 신청만 남음', '틀린 코드로 들어왔습니다')
  // 남의 동아리 코드로는 못 들어옵니다
  const otherCode = (await call(tokenA, 'invite', { clubId })).data.code
  const cross = 'kakao_invite_cross'
  const c = await joinAs(issueSessionToken(cross), '남의코드', otherCode)
  says(c.data.joined !== true && (await readMemberRole(inviteClub, cross)) === null, '다른 동아리 코드로는 못 들어옴', '다른 동아리 코드로 들어왔습니다')

  // 거절한 사람은 코드가 있어도 다시 신청으로 남습니다
  check('틀린 코드로 온 사람을 거절', await call(tokenLead, 'decide', { requestId: (await pendingOf(wrong)).id, state: 'rejected', reason: '모르는 분입니다' }), 200)
  const back = await joinAs(issueSessionToken(wrong), '틀린코드', memberCode)
  says(back.data.joined !== true && (await readMemberRole(inviteClub, wrong)) === null && Boolean(await pendingOf(wrong)), '거절한 사람은 맞는 코드로 와도 신청으로 남음', '거절한 사람이 코드로 들어왔습니다')
  // 신청을 거두고 다시 와도 마찬가지입니다
  await call(issueSessionToken(wrong), 'cancel', { requestId: (await pendingOf(wrong)).id })
  says(!(await pendingOf(wrong)), '거둔 신청은 신청함에서 사라짐', '거둔 신청이 남아 있습니다')
  says((await call(issueSessionToken(wrong), 'mine')).data.request === null, '거둔 사람의 화면에도 안 남음', '거둔 신청이 본인에게 보입니다')
  const again = await joinAs(issueSessionToken(wrong), '틀린코드', memberCode)
  says(again.data.joined !== true && (await readMemberRole(inviteClub, wrong)) === null, '거두고 다시 와도 바로는 못 들어옴', '신청을 거둔 뒤 코드로 들어왔습니다')
  // 운영진이 받아 주면 그때 들어옵니다
  check('다시 온 사람을 받기', await call(tokenLead, 'decide', { requestId: (await pendingOf(wrong)).id, state: 'approved' }), 200)
  says((await readMemberRole(inviteClub, wrong)) === 'member', '받아 주면 부원', '받았는데 부원이 아닙니다')

  // 내보내기
  check('쪽지 없이 내보내기', await call(null, 'remove-member', { clubId: inviteClub, userId: third }), 401)
  check('부원이 부원을 내보내기', await call(tokenPlain, 'remove-member', { clubId: inviteClub, userId: third }), 403)
  check('남의 동아리 운영진이 내보내기', await call(tokenA, 'remove-member', { clubId: inviteClub, userId: third }), 403)
  check('운영진은 못 내보냄', await call(tokenLead, 'remove-member', { clubId: inviteClub, userId: called }), 409)
  check('자기 자신은 못 내보냄', await call(tokenLead, 'remove-member', { clubId: inviteClub, userId: lead }), 409)
  check('없는 사람 내보내기', await call(tokenLead, 'remove-member', { clubId: inviteClub, userId: 'kakao_nobody' }), 404)
  check('운영진이 부원을 내보내기', await call(tokenLead, 'remove-member', { clubId: inviteClub, userId: third }), 200)
  says((await readMemberRole(inviteClub, third)) === null, '내보낸 사람은 명단에서 빠짐', '내보냈는데 명단에 있습니다')
  says((await call(issueSessionToken(third), 'membership')).data.memberships.every((m) => m.clubId !== inviteClub), '내보낸 사람의 소속에서도 빠짐', '소속에 남아 있습니다')
  says(!(await call(tokenLead, 'inbox', { clubId: inviteClub })).data.requests.some((r) => r.userId === third), '내보낸 표시는 신청함에 안 나감', '내보낸 줄이 신청함에 보입니다')
  says((await call(issueSessionToken(third), 'mine')).data.request === null, '내보낸 사람 화면에 신청으로 안 보임', '내보낸 줄이 본인에게 보입니다')
  const ret = await joinAs(issueSessionToken(third), '세번째', memberCode)
  says(ret.data.joined !== true && (await readMemberRole(inviteClub, third)) === null && Boolean(await pendingOf(third)), '내보낸 사람은 같은 코드로 와도 신청으로 남음', '내보낸 사람이 코드로 돌아왔습니다')

  // 부원 코드 바꾸기
  check('부원은 부원 코드를 못 바꿈', await call(tokenPlain, 'invite', { clubId: inviteClub, renewMember: true }), 403)
  const renewed = check('운영진이 부원 코드 바꾸기', await call(tokenLead, 'invite', { clubId: inviteClub, renewMember: true }), 200).data.code
  says(Boolean(renewed) && renewed !== memberCode && /^[A-Z]{0,4}[2-9A-Z]{6}$/.test(renewed), '새 코드는 옛 코드와 다름', `코드가 이상합니다: ${renewed}`)
  says((await call(tokenLead, 'invite', { clubId: inviteClub })).data.code === renewed, '다시 열어도 새 코드 그대로', '다시 열었더니 코드가 바뀌었습니다')
  says((await call(tokenPlain, 'membership')).data.memberships.find((m) => m.clubId === inviteClub)?.code === renewed, '부원의 소속에도 새 코드', '소속의 코드가 옛것입니다')
  check('옛 코드로는 못 찾음', await call(tokenA, 'find-code', { code: memberCode }), 404)
  check('새 코드로 찾기', await call(tokenA, 'find-code', { code: renewed }), 200)
  const oldLink = 'kakao_invite_oldlink'
  const o = await joinAs(issueSessionToken(oldLink), '옛링크', memberCode)
  says(o.data.joined !== true && (await readMemberRole(inviteClub, oldLink)) === null, '옛 코드로는 바로 못 들어옴', '바꾼 뒤에도 옛 코드로 들어왔습니다')
  const newLink = 'kakao_invite_newlink'
  const n = await joinAs(issueSessionToken(newLink), '새링크', renewed)
  says(n.data.joined === true && n.data.request?.code === renewed, '새 코드로 오면 바로 부원', '새 코드로 왔는데 바로 안 들어갔습니다')
  says((await readMemberRole(inviteClub, newLink)) === 'member', '부원 문서가 생김', '부원 문서가 없습니다')
  // 이미 부원이면 다시 눌러도 소속만 돌아옵니다
  const twice = await joinAs(issueSessionToken(newLink), '새링크', renewed)
  says(twice.data.alreadyMember === true && twice.data.membership?.code === renewed, '이미 부원이면 소속을 돌려줌', '이미 부원인데 다르게 답합니다')
}

// 부원 코드 칸이 생기기 전에 만든 동아리 — 칸을 비워 옛 문서처럼 만듭니다
await stubDb().collection('clubs').doc(inviteClub).update({ joinCode: '' })
// 칸이 비면 예전 계산값으로 읽습니다 — 초대 시트를 열면 그 값이 나오고 칸도 채워집니다
const legacyCode = (await call(tokenLead, 'invite', { clubId: inviteClub })).data.code
if (!/^[A-Z]{0,4}[2-9A-Z]{4}$/.test(legacyCode)) { console.log('  ✗ 옛 동아리의 코드가 이상합니다:', legacyCode); fails++ }
await stubDb().collection('clubs').doc(inviteClub).update({ joinCode: '' })
const legacy = check('코드 칸이 없는 옛 동아리도 찾음', await call(tokenA, 'find-code', { code: legacyCode }), 200)
if (legacy.data.club?.id !== inviteClub) { console.log('  ✗ 옛 동아리를 못 찾았습니다'); fails++ }
const filled = (await stubDb().collection('clubs').doc(inviteClub).get()).data().joinCode
if (filled !== legacyCode) { console.log('  ✗ 찾으면서 칸을 안 채웠습니다:', filled); fails++ }
else console.log('  찾는 김에 칸을 채움')
{
  // 옛 코드(계산값)로도 바로 부원이 됩니다 — 단톡에 이미 올라간 링크가 이 값입니다
  await stubDb().collection('clubs').doc(inviteClub).update({ joinCode: '' })
  const old = 'kakao_invite_legacy'
  const r = await joinAs(issueSessionToken(old), '옛동아리', legacyCode)
  if (r.data.joined !== true || r.data.request?.code !== legacyCode) { console.log('  ✗ 코드 칸이 빈 동아리에서 옛 코드가 안 맞습니다:', JSON.stringify(r.data)); fails++ }
  else console.log('  코드 칸이 빈 동아리도 옛 코드로 바로 부원')
}

console.log('\n── 16. 운영진 자리 넘기기 ──')
/**
 * 「내 운영진 자리 넘겨주는 건 어떻게 하나」.
 *
 * 화면(S26)은 한 번 누르면 **올리고 나서 내려갑니다**. 순서가 중요합니다 —
 * 내가 먼저 내려가면 가운데에 운영진이 0명인 때가 생겨 서버가 막습니다.
 * 넘긴 사람은 동아리에 **부원으로 남습니다** (나가는 것은 마이에 따로).
 */
const handOverClub = (await call(issueSessionToken('kakao_senior'), 'claim', { clubName: '넘기기시험동아리', school: '넘기기대', userName: '졸업생', userInitial: '졸' })).data.membership.clubId
const senior = issueSessionToken('kakao_senior')
const junior = 'kakao_junior'
await call(issueSessionToken(junior), 'create', { kind: 'join', clubId: handOverClub, clubName: '넘기기시험동아리', school: '넘기기대', userName: '후배', userInitial: '후' })
const inboxJr = await call(senior, 'inbox', { clubId: handOverClub })
await call(senior, 'decide', { requestId: inboxJr.data.requests.find((r) => r.state === 'pending').id, state: 'approved' })

check('내가 먼저 내려가는 것은 막힘', await call(senior, 'set-role', { clubId: handOverClub, userId: 'kakao_senior', role: 'member' }), 409)
check('후배를 올리고', await call(senior, 'set-role', { clubId: handOverClub, userId: junior, role: 'manager' }), 200)
check('내가 내려갑니다', await call(senior, 'set-role', { clubId: handOverClub, userId: 'kakao_senior', role: 'member' }), 200)
if ((await readMemberRole(handOverClub, 'kakao_senior')) !== 'member') { console.log('  ✗ 넘긴 사람이 아직 운영진입니다'); fails++ }
else console.log('  넘긴 사람은 부원으로 남음 (나간 것이 아닙니다)')
if ((await readMemberRole(handOverClub, junior)) !== 'manager') { console.log('  ✗ 받은 사람이 운영진이 아닙니다'); fails++ }
else console.log('  받은 사람이 운영진')
check('내려온 사람은 이제 명단만 봅니다', await call(senior, 'invite', { clubId: handOverClub, role: 'manager' }), 403)

console.log('\n── 17. 예매 — 화면이 부르는 길 ──')
/**
 * 서버에는 예매가 다 만들어져 있었는데 **화면이 하나도 부르지 않았습니다.**
 * 그래서 관객이 예매해도 그 사람 폰에만 남고, 운영진은 누가 오는지 영영
 * 몰랐습니다. 화면이 부르기 시작했으니 여기서 세 가지를 봅니다.
 *
 *   남의 예매를 못 보는가 · 남의 예매를 못 취소하는가 ·
 *   로그인 안 한 사람이 예매할 수 있는가 (지금 규칙은 **된다** 입니다 —
 *   포스터에 「NO SIGN-UP」 이라고 적어 두었고, PUBLIC_ACTIONS 에 있습니다)
 */
// 속도 제한은 IP 하나로 셉니다. 앞 절에서 이미 여러 번 불렀으니 이 절은 0부터
const { resetRateLimit } = await import(`${BASE}rateLimit.js`)
await resetRateLimit('club-event-reserve', 'unknown')
await resetRateLimit('club-event-lookup', 'unknown')

const bookId = (
  await callEv(tokenA, 'club-upsert-event', {
    clubId,
    title: '예매 시험',
    startsAt: Date.now() + 15 * 86400000,
    venueName: '소극장',
    capacity: 4,
    price: 5000,
  })
).data.event.id
await callEv(tokenA, 'club-set-stage', { clubId, eventId: bookId, stage: 'selling' })

check('실명 없는 계정으로 예매', await callEv(null, 'reserve', { eventId: bookId, phone: '01020001000' }), 403)
check('연락처가 짧으면', await callEv(null, 'reserve', { eventId: bookId, name: '관객님', phone: '0102' }), 400)
const r1 = check('로그인 없이 예매 (지금 규칙: 됩니다)', await callEv(null, 'reserve', { eventId: bookId, name: '한관객', phone: '01020001000', headcount: 2 }), 200)
if (r1.data.reservation?.headcount !== 2) { console.log('  ✗ 매수가 2매여야 하는데', r1.data.reservation?.headcount); fails++ }
if (r1.data.seatsLeft !== 2) { console.log('  ✗ 남은 자리가 2석이어야 하는데', r1.data.seatsLeft); fails++ }
else console.log('  남은 자리:', r1.data.seatsLeft)

// 두 번 눌러도 두 건이 되지 않아야 합니다 — 돈이 걸린 자리입니다
const r2 = check('같은 사람이 또 예매', await callEv(null, 'reserve', { eventId: bookId, name: '한관객', phone: '01020001000', headcount: 2 }), 200)
if (r2.data.updated !== true) { console.log('  ✗ 새 건이 아니라 같은 건을 고쳐야 합니다'); fails++ }
const mine1 = check('내 예매 조회', await callEv(null, 'my-reservations', { name: '한관객', phone: '01020001000' }), 200)
if (mine1.data.reservations?.length !== 1) { console.log('  ✗ 1건이어야 하는데', mine1.data.reservations?.length); fails++ }
else console.log('  두 번 눌러도 1건')

check('정원을 넘으면', await callEv(null, 'reserve', { eventId: bookId, name: '늦은사람', phone: '01020002000', headcount: 3 }), 409)
const r3 = check('남은 자리만큼은 받음', await callEv(null, 'reserve', { eventId: bookId, name: '늦은사람', phone: '01020002000', headcount: 2 }), 200)
if (r3.data.seatsLeft !== 0) { console.log('  ✗ 다 찼으면 0석이어야 하는데', r3.data.seatsLeft); fails++ }

console.log('  ── 남의 예매는 안 보입니다 ──')
const other = check('이름이 다르면 (전화는 같게)', await callEv(null, 'my-reservations', { name: '아무개', phone: '01020001000' }), 200)
if (other.data.reservations?.length !== 0) { console.log('  ✗ 남의 예매가 보였습니다:', JSON.stringify(other.data.reservations)); fails++ }
else console.log('  이름이 다르면 빈 목록')
const other2 = check('전화가 다르면', await callEv(null, 'my-reservations', { name: '한관객', phone: '01099998888' }), 200)
if (other2.data.reservations?.length !== 0) { console.log('  ✗ 남의 예매가 보였습니다'); fails++ }
else console.log('  전화가 다르면 빈 목록')

console.log('  ── 남의 예매는 못 취소합니다 ──')
check('이름이 다른 취소', await callEv(null, 'cancel', { eventId: bookId, name: '아무개', phone: '01020001000' }), 404)
const stillThere = await callEv(null, 'my-reservations', { name: '한관객', phone: '01020001000' })
if (stillThere.data.reservations?.[0]?.payState !== 'waiting') { console.log('  ✗ 남이 눌러서 상태가 바뀌었습니다:', stillThere.data.reservations?.[0]?.payState); fails++ }
else console.log('  예매는 그대로')
check('없는 예매 취소', await callEv(null, 'cancel', { eventId: bookId, name: '한관객', phone: '01077770000' }), 404)

console.log('  ── 운영진이 예매자를 봅니다 ──')
check('쪽지 없이 예매자 보기', await callEv(null, 'club-reservations', { clubId }), 403)
check('남이 우리 예매자 보기', await callEv(tokenD, 'club-reservations', { clubId }), 403)
check('자기 동아리 예매자는 봄 (아직 없음)', await callEv(tokenD, 'club-reservations', { clubId: otherClub }), 200)
const guestList = check('운영진이 예매자 보기', await callEv(tokenA, 'club-reservations', { clubId }), 200)
const forShow = (guestList.data.reservations ?? []).filter((r) => r.eventId === bookId)
if (forShow.length !== 2) { console.log('  ✗ 이 공연 예매가 2건이어야 하는데', forShow.length); fails++ }
else console.log('  이 공연 예매자:', forShow.map((r) => `${r.name} ${r.headcount}매(${r.payState})`).join(', '))
if (!forShow.every((r) => r.phone && r.phone.length >= 10)) { console.log('  ✗ 운영진에게는 연락처가 와야 합니다 (입금 확인에 씁니다)'); fails++ }
const headcount = forShow.reduce((sum, r) => sum + r.headcount, 0)
if (headcount !== 4) { console.log('  ✗ 관객 수가 4명이어야 하는데', headcount); fails++ }
else console.log('  관객 수:', headcount)

console.log('  ── 본인 취소 ──')
check('본인이 취소', await callEv(null, 'cancel', { eventId: bookId, name: '한관객', phone: '01020001000' }), 200)
const afterCancel = await callEv(null, 'my-reservations', { name: '한관객', phone: '01020001000' })
if (afterCancel.data.reservations?.[0]?.payState !== 'cancelled') { console.log('  ✗ 취소가 안 적혔습니다:', afterCancel.data.reservations?.[0]?.payState); fails++ }
else console.log('  내 목록에 취소로 적힘')
check('두 번 취소해도 같은 답', await callEv(null, 'cancel', { eventId: bookId, name: '한관객', phone: '01020001000' }), 200)
// 취소하면 자리가 풀립니다 — 화면에 그렇게 적어 두었습니다
const reopened = check('풀린 자리에 새 예매', await callEv(null, 'reserve', { eventId: bookId, name: '다음사람', phone: '01020003000', headcount: 2 }), 200)
if (reopened.data.seatsLeft !== 0) { console.log('  ✗ 자리가 안 풀렸습니다:', reopened.data.seatsLeft); fails++ }
else console.log('  취소한 2석이 다시 팔림')
const sum2 = await callEv(tokenA, 'club-reservations', { clubId })
const cancelledSeen = (sum2.data.reservations ?? []).filter((r) => r.eventId === bookId && r.payState === 'cancelled')
if (cancelledSeen.length !== 1) { console.log('  ✗ 취소한 건이 운영진 목록에 1건 남아야 합니다:', cancelledSeen.length); fails++ }
else console.log('  운영진 목록에도 취소로 남음')

console.log('  ── 마감한 공연 ──')
await callEv(tokenA, 'club-set-stage', { clubId, eventId: bookId, stage: 'closed' })
check('마감 뒤에는 안 받음', await callEv(null, 'reserve', { eventId: bookId, name: '늦둥이', phone: '01020004000' }), 409)
check('마감 뒤에도 내 티켓은 보임', await callEv(null, 'my-reservations', { name: '다음사람', phone: '01020003000' }), 200)
check('마감 뒤에도 취소는 됨', await callEv(null, 'cancel', { eventId: bookId, name: '다음사람', phone: '01020003000' }), 200)

console.log('\n── 18. 적은 글이 정말 남는가 — 모집 글 ──')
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
const seenPost = check('남이 목록에서 봄 (로그인 없이도)', await callRc(null, 'list'), 200)
if (!seenPost.data.posts?.some((x) => x.id === recruitId)) { console.log('  ✗ 올린 글이 목록에 없습니다'); fails++ }
else console.log('  올린 글이 목록에 있음:', seenPost.data.posts.find((x) => x.id === recruitId).title)
const onePost = check('한 장만 읽기', await callRc(null, 'get', { recruitId }), 200)
if (onePost.data.post?.venueName !== '몽향') { console.log('  ✗ 공연장이 안 남았습니다:', onePost.data.post?.venueName); fails++ }

check('남이 우리 글을 고치기', await callRc(tokenD, 'upsert', { clubId: otherClub, recruitId, title: '가로챈 모집' }), 403)
check('남이 우리 글을 닫기', await callRc(tokenD, 'close', { clubId: otherClub, recruitId }), 403)
check('남이 우리 글을 지우기', await callRc(tokenD, 'delete', { clubId: otherClub, recruitId }), 403)
/*
  몸통에 관리자 표시를 적어 보내는 길. 쪽지가 없어도, 남의 쪽지여도
  운영진 확인을 건너뛰었습니다 (이 파일의 다른 길들은 전부터 막혀 있었고
  모집 글만 빠져 있었습니다).
*/
check('쪽지 없이 관리자 표시만 적어 글 올리기', await callRc(null, 'upsert', { clubId, __adminOverride: true, title: '몰래 올린 모집', startsAt: Date.now() + 30 * 86400000, venueName: '어딘가', teamsWanted: 2 }), 403)
check('쪽지 없이 관리자 표시만 적어 우리 글 닫기', await callRc(null, 'close', { clubId, recruitId, __adminOverride: true }), 403)
check('쪽지 없이 관리자 표시만 적어 우리 글 지우기', await callRc(null, 'delete', { clubId, recruitId, __adminOverride: true }), 403)
check('남이 관리자 표시를 적어 우리 글 지우기', await callRc(tokenD, 'delete', { clubId, recruitId, __adminOverride: true }), 403)
check('쪽지 없이 관리자 표시만 적어 우리 글 목록 읽기', await callRc(null, 'mine', { clubId, __adminOverride: true }), 403)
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
const reopenedPost = await callRc(null, 'list')
if (!reopenedPost.data.posts?.some((x) => x.id === recruitId)) { console.log('  ✗ 다시 열었는데 목록에 없습니다'); fails++ }
else console.log('  다시 열면 목록에 돌아옴')

// 다 모인 글은 닫지 않아도 목록에서 빠집니다 — 「0팀 더 필요」 가 서 있으면 안 됩니다
await callRc(tokenA, 'upsert', { clubId, recruitId, title: '다 모였음', need: 3, joined: 3 })
const full = await callRc(null, 'list')
if (full.data.posts?.some((x) => x.id === recruitId)) { console.log('  ✗ 다 모인 글이 목록에 서 있습니다'); fails++ }
else console.log('  다 모인 글은 목록에서 빠짐')

check('우리가 지움', await callRc(tokenA, 'delete', { clubId, recruitId }), 200)
check('지운 뒤 읽기', await callRc(null, 'get', { recruitId }), 404)

console.log('\n── 19. 적은 글이 정말 남는가 — 방명록 ──')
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
// 계정 id 를 그대로 내보내지 않습니다 — 이메일 계정은 id 에 주소가 들어 있습니다
if (!left.data.entry?.authorId || left.data.entry.authorId === B || left.data.entry.authorId.includes(B)) { console.log('  ✗ 방명록에 계정 id 가 그대로 나갔습니다:', left.data.entry?.authorId); fails++ }
else console.log('  방명록의 작성자 표는 섞은 값 (계정 id 아님)')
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

console.log('\n── 20. 올린 공연을 내리고 고치기 ──')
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

console.log('\n── 21. 신고가 운영자에게 닿는가 ──')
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
const backToNew = check('되돌리기', await callSf(admin, 'admin-set-state', { reportId, state: 'new' }), 200)
if (backToNew.data.report?.state !== 'new') { console.log('  ✗ 안 되돌아갔습니다:', backToNew.data.report?.state); fails++ }
else console.log('  넘긴 것도 되돌아감')
// 한 번 넘긴 신고가 다시 올라오면 운영자가 봐야 합니다
await callSf(admin, 'admin-set-state', { reportId, state: 'dismissed' })
await callSf(tokenB, 'report', { kind: 'guestbook', targetId: 'gb-어떤줄', reason: '욕설 · 혐오 표현' })
const reRaised = await callSf(admin, 'admin-reports')
if (reRaised.data.reports?.find((r) => r.id === reportId)?.state !== 'new') {
  console.log('  ✗ 다시 신고했는데 넘긴 채로 있습니다'); fails++
} else console.log('  다시 신고하면 안 본 것으로 돌아옴')

console.log('\n── 22. 교류 — 동아리끼리 잇기 ──')
/**
 * 서버에는 신청·받은함·응답·물리기가 다 있었는데, 신원을 **옛 운영진
 * 코드**로만 봤습니다. 앱으로 등록한 동아리에는 그 코드가 아예 없어서,
 * 받은 적 없는 코드를 내라는 말이 됐습니다 — 운영진이 자기 동아리 교류를
 * 걸 수가 없었습니다. 공연 쪽과 같은 쪽지를 보게 맞췄습니다.
 *
 * 여기서 보는 것: 운영진만 걸고 받는다, 자기 동아리에는 못 건다, 두 번
 * 걸리지 않는다, 수락하면 양쪽이 서로를 교류 동아리로 센다, 그리고 **옛
 * 코드 길도 그대로 된다**.
 */
const hello = '겨울 연합공연 같이 하실래요? 저희가 공연장을 잡아 뒀습니다.'

check('쪽지 없이 신청', await callConn(null, 'request', { fromClubId: clubId, toClubId: otherClub, message: hello }), 403)
check('부원이 신청', await callConn(tokenC, 'request', { fromClubId: clubId, toClubId: otherClub, message: hello }), 403)
check('남의 동아리 이름으로 신청', await callConn(tokenC, 'request', { fromClubId: otherClub, toClubId: clubId, message: hello }), 403)
check('우리 동아리에 신청', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: clubId, message: hello }), 400)
check('없는 동아리에 신청', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: 'no-such-club', message: hello }), 404)
check('한마디가 너무 짧으면', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: otherClub, message: '하이' }), 400)

const asked = check('운영진이 신청', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: otherClub, message: hello }), 200)
const connId = asked.data.connection?.id
console.log('  연결 id:', connId, '· 상태:', asked.data.connection?.status)
check('같은 곳에 또 신청', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: otherClub, message: hello }), 409)
check('받은 쪽이 거꾸로 신청해도 막힘', await callConn(tokenD, 'request', { fromClubId: otherClub, toClubId: clubId, message: hello }), 409)

check('남이 우리 받은함을 열기', await callConn(tokenA, 'inbox', { clubId: otherClub }), 403)
const inboxD = check('받은함(D)', await callConn(tokenD, 'inbox', { clubId: otherClub }), 200)
if (inboxD.data.received?.length !== 1) { console.log('  ✗ 받은 신청이 1건이어야 하는데', inboxD.data.received?.length); fails++ }
else console.log('  받은 신청:', inboxD.data.received[0].fromClubName, '·', inboxD.data.received[0].message.slice(0, 12) + '…')
const sentA = check('보낸함(A)', await callConn(tokenA, 'inbox', { clubId }), 200)
if (sentA.data.sent?.length !== 1) { console.log('  ✗ 보낸 신청이 1건이어야 하는데', sentA.data.sent?.length); fails++ }
else console.log('  보낸 신청 상태:', sentA.data.sent[0].status)

check('신청한 쪽이 자기 신청을 수락', await callConn(tokenA, 'respond', { connectionId: connId, decision: 'accept' }), 403)
check('없는 결정', await callConn(tokenD, 'respond', { connectionId: connId, decision: '해킹' }), 400)
check('받은 쪽이 수락', await callConn(tokenD, 'respond', { connectionId: connId, decision: 'accept' }), 200)
check('이미 맺었는데 또 신청', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: otherClub, message: hello }), 409)

// 수락하면 양쪽의 교류 수가 다시 집계됩니다 — 화면의 「교류 동아리」 숫자입니다
const counted = await callClubs(null, 'list', { limit: 200 })
const countOf = (id) => counted.data.clubs?.find((x) => x.id === id)?.connectionCount
if (countOf(clubId) !== 1 || countOf(otherClub) !== 1) {
  console.log('  ✗ 양쪽이 1곳이어야 하는데', countOf(clubId), countOf(otherClub)); fails++
} else console.log('  양쪽 교류 동아리 수: 1 · 1')

{
  // 두 동아리를 다 운영하는 사람이 보내면 수락을 기다리지 않습니다
  const mine2 = (await call(tokenA, 'claim', { clubName: '내두번째동아리', school: '두번째대', userName: '에이', userInitial: '에' })).data.membership.clubId
  const own = check('내가 운영하는 두 동아리 사이의 신청', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: mine2, message: hello }), 200)
  const seenFrom = (await callConn(tokenA, 'inbox', { clubId })).data.sent?.find((x) => x.toClubId === mine2)
  const seenTo = (await callConn(tokenA, 'inbox', { clubId: mine2 })).data.received?.find((x) => x.fromClubId === clubId)
  if (own.data.connection?.status !== 'accepted' || seenFrom?.status !== 'accepted' || seenTo?.status !== 'accepted') { console.log('  ✗ 양쪽 다 운영하는데 바로 안 맺어졌습니다:', own.data.connection?.status, seenFrom?.status, seenTo?.status); fails++ }
  else console.log('  양쪽 다 운영하면 바로 맺어짐 — 두 동아리 목록에 모두 있음')
  // 바로 맺기 전에 보낸 신청은 「대기」 로 남아 있었습니다 — 목록을 열면 맺어져야 합니다
  await stubDb().collection('clubConnections').doc(own.data.connection.id).update({ status: 'pending', respondedAt: null })
  const healedTo = (await callConn(tokenA, 'inbox', { clubId: mine2 })).data.received?.find((x) => x.fromClubId === clubId)
  const healedFrom = (await callConn(tokenA, 'inbox', { clubId })).data.sent?.find((x) => x.toClubId === mine2)
  if (healedTo?.status !== 'accepted' || healedFrom?.status !== 'accepted') { console.log('  ✗ 남아 있던 내 신청이 안 맺어졌습니다:', healedTo?.status, healedFrom?.status); fails++ }
  else console.log('  대기로 남아 있던 내 두 동아리 사이의 신청 — 목록을 열면 맺어짐')
  // 다음 집계 시험이 숫자를 세므로 끊어 둡니다
  await callConn(tokenA, 'withdraw', { clubId, connectionId: own.data.connection.id })
}

console.log('  ── 거절과 재신청 ──')
const thirdClub = (await call(issueSessionToken('kakao_third'), 'claim', { clubName: '세번째동아리', school: '세번째대', userName: '셋', userInitial: '셋' })).data.membership.clubId
const tokenT = issueSessionToken('kakao_third')
const refused = check('세번째 동아리에 신청', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: thirdClub, message: hello }), 200)
check('거절', await callConn(tokenT, 'respond', { connectionId: refused.data.connection.id, decision: 'decline' }), 200)
const afterNo = await callConn(tokenA, 'inbox', { clubId })
const declined = afterNo.data.sent?.find((x) => x.toClubId === thirdClub)
if (declined?.status !== 'declined') { console.log('  ✗ 거절이 보낸함에 안 적혔습니다:', declined?.status); fails++ }
else console.log('  보낸함에 「거절됨」 으로 남음')
check('거절된 뒤 다시 신청은 됩니다', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: thirdClub, message: hello }), 200)

console.log('  ── 물리기 ──')
const toWithdraw = (await callConn(tokenA, 'inbox', { clubId })).data.sent.find((x) => x.toClubId === thirdClub)
check('받은 쪽이 남의 신청을 물리기', await callConn(tokenT, 'withdraw', { connectionId: toWithdraw.id }), 403)
check('신청한 쪽이 물리기', await callConn(tokenA, 'withdraw', { connectionId: toWithdraw.id }), 200)
const gone = await callConn(tokenT, 'inbox', { clubId: thirdClub })
if (gone.data.received?.length !== 0) { console.log('  ✗ 물린 신청이 받은함에 남았습니다:', gone.data.received?.length); fails++ }
else console.log('  받은함에서 사라짐')

console.log('  ── 같이 한 공연 ──')
/**
 * 교류 화면에서 동아리를 찾아 신청할 때 「전에 같이 한 공연」 을 적을 수 있습니다.
 * 받는 쪽이 이것을 보고 수락합니다. 거절된 뒤 다시 보낸 신청에 옛 공연이
 * 남으면 안 됩니다.
 */
{
  const withShow = check('같이 한 공연을 적어 신청', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: thirdClub, message: hello, sharedShow: { title: '  겨울 연합 공연  ', when: '2025.12' } }), 200)
  const sent = withShow.data.connection?.sharedShow
  if (sent?.title !== '겨울 연합 공연' || sent?.when !== '2025.12') { console.log('  ✗ 적은 공연이 안 남았습니다:', JSON.stringify(sent)); fails++ }
  else console.log('  공연 이름과 때가 남음 (앞뒤 빈칸은 뗌)')
  const seenT = await callConn(tokenT, 'inbox', { clubId: thirdClub })
  const got = seenT.data.received?.find((x) => x.fromClubId === clubId)?.sharedShow
  if (got?.title !== '겨울 연합 공연') { console.log('  ✗ 받은 쪽에 공연이 안 보입니다:', JSON.stringify(got)); fails++ }
  else console.log('  받은 쪽에 같이 한 공연이 보임')
  await callConn(tokenT, 'respond', { connectionId: withShow.data.connection.id, decision: 'decline' })
  const plain = check('거절된 뒤 공연 없이 다시 신청', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: thirdClub, message: hello }), 200)
  if (plain.data.connection?.sharedShow !== null) { console.log('  ✗ 옛 공연이 새 신청에 남았습니다:', JSON.stringify(plain.data.connection?.sharedShow)); fails++ }
  else console.log('  새 신청에는 옛 공연이 안 남음')
  const again = (await callConn(tokenT, 'inbox', { clubId: thirdClub })).data.received?.find((x) => x.fromClubId === clubId)
  if (again?.sharedShow !== null) { console.log('  ✗ 받은 쪽에 옛 공연이 남았습니다:', JSON.stringify(again?.sharedShow)); fails++ }
  else console.log('  받은 쪽에도 안 남음')
  const noTitle = await callConn(tokenA, 'withdraw', { connectionId: plain.data.connection.id })
  check('시험한 신청 물리기', noTitle, 200)
  const whenOnly = check('공연 이름 없이 때만 적으면', await callConn(tokenA, 'request', { fromClubId: clubId, toClubId: thirdClub, message: hello, sharedShow: { when: '2025.12' } }), 200)
  if (whenOnly.data.connection?.sharedShow !== null) { console.log('  ✗ 이름 없는 공연이 남았습니다'); fails++ }
  else console.log('  이름이 없으면 공연으로 안 침')
  check('시험한 신청 물리기', await callConn(tokenA, 'withdraw', { connectionId: whenOnly.data.connection.id }), 200)
}

console.log('  ── 옛 운영진 코드 길 ──')
/**
 * 앱이 생기기 전에 등록한 동아리는 쪽지가 아니라 코드로 들어옵니다.
 * 새 길을 더하면서 이 길이 끊기면, 그 동아리들은 교류를 못 겁니다.
 */
const issued = check('밴디가 코드를 새로 내줌', await callClubs(admin, 'reset-manage-code', { clubId: thirdClub }), 200)
check('코드로 신청 (쪽지 없이)', await callConn(null, 'request', { fromClubId: thirdClub, toClubId: otherClub, message: hello, manageCode: issued.data.manageCode }), 200)
check('틀린 코드', await callConn(null, 'inbox', { clubId: thirdClub, manageCode: 'WRONG9' }), 403)
check('맞는 코드로 받은함', await callConn(null, 'inbox', { clubId: thirdClub, manageCode: issued.data.manageCode }), 200)
// 운영진 코드를 계속 넣어 보면 그 동아리의 코드 길이 한 시간 잠깁니다 — 맞는 코드도 안 됩니다
for (let i = 0; i < 20; i++) await callConn(null, 'inbox', { clubId: thirdClub, manageCode: 'WRONG' + i })
check('코드 대입 뒤에는 맞는 코드도 막힘', await callConn(null, 'inbox', { clubId: thirdClub, manageCode: issued.data.manageCode }), 403)


console.log('\n── 프로필 사진 ──')
/**
 * 카카오 사진은 **아직 안 고른 사람의 기본값**입니다.
 *
 * 전에는 로그인할 때마다 카카오 사진으로 덮었습니다. 그래도 됐던 건 사람이
 * 사진을 고를 자리가 없었기 때문인데, 프로필 고치기가 생겼으니 그대로 두면
 * 올린 사진이 **다음 로그인 한 번에** 날아갑니다 — 이름에서 이미 겪은
 * 자리입니다 (`touchUser` 의 주석).
 */
const { touchUser, readUser, saveUser } = await import(`${BASE}userRecord.js`)
const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
const udb = getAdminDb()

check('사진이 아닌 것을 올리면', await call(tokenA, 'me-image', { image: 'not-a-data-url' }), 400)
check('아무것도 안 보내면', await call(tokenA, 'me-image', {}), 400)
check('쪽지 없이 올리면', await call(null, 'me-image', { image: 'x' }), 401)

const KAKAO_A = 'https://example.com/kakao-a.jpg'
const KAKAO_B = 'https://example.com/kakao-b.jpg'
const MINE = 'https://example.com/i-picked-this.jpg'
const PHOTO_USER = 'kakao_photo_person'

await touchUser(udb, { id: PHOTO_USER, nickname: '사진', profileImage: KAKAO_A })
const firstLogin = await readUser(udb, PHOTO_USER)
if (firstLogin.profileImage !== KAKAO_A) { console.log('  ✗ 처음에는 카카오 사진이 기본값이어야 합니다:', firstLogin.profileImage); fails++ }
else console.log('  안 고른 사람에게는 카카오 사진')

await saveUser(udb, PHOTO_USER, { profileImage: MINE })
await touchUser(udb, { id: PHOTO_USER, nickname: '사진', profileImage: KAKAO_B })
const afterLogin = await readUser(udb, PHOTO_USER)
if (afterLogin.profileImage !== MINE) { console.log('  ✗ 로그인이 올린 사진을 덮었습니다:', afterLogin.profileImage); fails++ }
else console.log('  올린 사진은 다시 로그인해도 그대로')

// 지우면 다시 기본값으로 — 사람이 고른 표시도 같이 떨어져야 합니다
await saveUser(udb, PHOTO_USER, { profileImage: '' })
await touchUser(udb, { id: PHOTO_USER, nickname: '사진', profileImage: KAKAO_B })
const photoCleared = await readUser(udb, PHOTO_USER)
if (photoCleared.profileImage !== KAKAO_B) { console.log('  ✗ 지운 뒤에는 카카오 사진으로 돌아가야 합니다:', photoCleared.profileImage); fails++ }
else console.log('  지우면 카카오 사진으로 돌아감')

// 사진만 보냈는데 다른 칸이 지워지면 안 됩니다 (saveUser 는 보낸 칸만 고칩니다)
await saveUser(udb, PHOTO_USER, { nickname: '사진사람', school: '어느대학교' })
await saveUser(udb, PHOTO_USER, { profileImage: MINE })
const kept = await readUser(udb, PHOTO_USER)
if (kept.nickname !== '사진사람' || kept.school !== '어느대학교') { console.log('  ✗ 사진을 고치면서 다른 칸이 날아갔습니다:', JSON.stringify(kept)); fails++ }
else console.log('  사진만 고쳐도 이름·학교는 그대로')

// 카카오가 실명 · 이메일 · 휴대폰을 주면 빈 칸에만 채웁니다. 가짜 이름 · 번호는 안 받습니다
const KK = 'kakao_test_fill'
await touchUser(udb, { id: KK, nickname: '카카오', kakao: { realName: '김밴디', email: 'a@b.co', phone: '+82 10-2345-6789' } })
const kk1 = await readUser(udb, KK)
if (kk1.realName !== '김밴디' || kk1.email !== 'a@b.co' || kk1.phone !== '01023456789') { console.log('  ✗ 카카오 값이 안 채워졌습니다:', JSON.stringify(kk1)); fails++ }
else console.log('  카카오 실명 · 이메일 · 휴대폰이 가입 칸에 채워짐')
await saveUser(udb, KK, { realName: '김고침' })
await touchUser(udb, { id: KK, nickname: '카카오', kakao: { realName: '김밴디' } })
await touchUser(udb, { id: 'kakao_test_fake', nickname: '가짜', kakao: { realName: '이름없음', phone: '+82 10-0000-0000' } })
const kk2 = await readUser(udb, KK)
const fake = await readUser(udb, 'kakao_test_fake')
if (kk2.realName !== '김고침' || fake.realName || fake.phone) { console.log('  ✗ 적은 실명을 덮었거나 가짜 값을 받았습니다:', kk2.realName, fake.realName, fake.phone); fails++ }
else console.log('  적은 실명은 그대로, 가짜 이름 · 번호는 안 받음')

// 로그인 횟수는 로그인마다 하나씩, 생년월일은 있는 날짜 · 만 14세 이상만
const kk3 = await readUser(udb, KK)
if (kk3.loginCount !== 2 || !kk3.lastLoginAt) { console.log('  ✗ 로그인 횟수가 이상합니다:', kk3.loginCount); fails++ }
else console.log('  로그인 횟수 · 마지막 로그인이 쌓임')
await saveUser(udb, KK, { birthDate: '2003-02-28' })
for (const bad of ['2003-02-30', '2999-01-01', `${new Date().getFullYear() - 5}-01-01`, '03-02-28']) await saveUser(udb, KK, { birthDate: bad })
if ((await readUser(udb, KK)).birthDate !== '2003-02-28') { console.log('  ✗ 생년월일이 이상합니다:', (await readUser(udb, KK)).birthDate); fails++ }
else console.log('  생년월일은 있는 날짜 · 만 14세 이상만 저장 (2월 30일 · 미래 · 어린이 거름)')

console.log('\n── 22. 공연진 — 서는 사람은 보고, 운영은 못 한다 ──')
/**
 * 부원으로 들어온 사람이 자기가 서는 공연을 볼 길이 없었습니다. 공연
 * 정보를 보여 주려고 운영진으로 올리면, 그 사람이 예매자 전화번호와
 * 입금 확인까지 들고 갑니다 — 공연이 끝난 뒤에도.
 *
 * 그래서 여기서 보는 것은 둘입니다 — **공연진이 공연 정보를 보는가**,
 * **운영진 쪽에는 못 들어가는가.** 화면에서 단추를 숨기는 것으로는
 * 모자랍니다. 주소를 치면 그대로 들어옵니다. 서버가 막아야 합니다.
 */
const crewSetlist = ['1. 여름의 끝', '2. 밤의 노원', '3. 앵콜 — 다시 여름'].join('\n')
const crewShowId = (await callEv(tokenA, 'club-upsert-event', {
  clubId,
  title: '여름공연',
  startsAt: Date.now() + 60 * 86400000,
  venueName: '몽향',
  venueAddress: '서울 노원구',
  description: crewSetlist,
})).data.event.id

check('쪽지 없이 명단 보기', await callEv(null, 'event-crew', { eventId: crewShowId }), 401)
check('쪽지 없이 내가 서는 공연', await callEv(null, 'my-crew-shows'), 401)
check('부원이 명단을 정하기', await callEv(tokenB, 'club-set-crew', { clubId, eventId: crewShowId, userIds: [B] }), 403)

// 부원이 아닌 사람은 안 올라갑니다 — 화면이 명단만 보여 줘도 주소로는 아무 id 나 보냅니다
const outsiderPut = check('부원 아닌 사람을 올리기', await callEv(tokenA, 'club-set-crew', { clubId, eventId: crewShowId, userIds: ['kakao_지나가는사람'] }), 200)
if (outsiderPut.data.crew?.length !== 0) { console.log('  ✗ 부원이 아닌데 올라갔습니다:', JSON.stringify(outsiderPut.data.crew)); fails++ }
if (!outsiderPut.data.notMembers?.includes('kakao_지나가는사람')) { console.log('  ✗ 왜 안 올라갔는지 알려 줘야 화면이 그 자리에서 말합니다'); fails++ }
else console.log('  안 올라감 · 까닭:', outsiderPut.data.notMembers.join(', '))

check('너무 많이 올리기', await callEv(tokenA, 'club-set-crew', { clubId, eventId: crewShowId, userIds: Array.from({ length: 61 }, (_, i) => `kakao_${i}`) }), 400)
check('남의 동아리 공연에 명단 올리기', await callEv(tokenLead, 'club-set-crew', { clubId: inviteClub, eventId: crewShowId, userIds: [] }), 403)

const crewPut = check('운영진이 B 를 공연진으로', await callEv(tokenA, 'club-set-crew', { clubId, eventId: crewShowId, userIds: [B], parts: { [B]: '드럼' } }), 200)
if (crewPut.data.crew?.length !== 1) { console.log('  ✗ 한 명이어야 하는데', crewPut.data.crew?.length); fails++ }
else console.log('  명단:', crewPut.data.crew.map((c) => `${c.name || c.userId}/${c.part || '-'}`).join(', '))

// 두 번 올려도 한 줄입니다 — 같은 사람이 두 번 서지는 않습니다
const crewAgain = check('같은 사람을 또 올리기', await callEv(tokenA, 'club-set-crew', { clubId, eventId: crewShowId, userIds: [B, B], parts: { [B]: '드럼' } }), 200)
if (crewAgain.data.crew?.length !== 1) { console.log('  ✗ 두 줄이 됐습니다:', crewAgain.data.crew?.length); fails++ }

const crewMine = check('공연진이 공연 정보를 봄', await callEv(tokenB, 'event-crew', { eventId: crewShowId }), 200)
if (crewMine.data.youAreCrew !== true) { console.log('  ✗ 공연진으로 안 읽힙니다:', crewMine.data.youAreCrew); fails++ }
if (crewMine.data.youAreManager !== false) { console.log('  ✗ 부원인데 운영진으로 읽힙니다'); fails++ }
if (crewMine.data.show?.description !== crewSetlist) { console.log('  ✗ 셋리스트가 안 넘어왔습니다:', JSON.stringify(crewMine.data.show?.description)); fails++ }
else console.log('  셋리스트', crewSetlist.split('\n').length, '줄 ·', crewMine.data.show.venueName, '·', crewMine.data.show.venueAddress)
// 공연진에게 몇 장 팔렸는지까지 줄 일은 없습니다
if ('reservedCount' in (crewMine.data.show || {})) { console.log('  ✗ 예매 수가 같이 넘어갔습니다'); fails++ }
else console.log('  예매 수는 안 넘어감')

const crewShows = check('내가 서는 공연', await callEv(tokenB, 'my-crew-shows'), 200)
if (crewShows.data.shows?.length !== 1) { console.log('  ✗ 한 개여야 하는데', crewShows.data.shows?.length); fails++ }
else console.log('  →', crewShows.data.shows[0].title, '·', crewShows.data.shows[0].part)

// 여기가 핵심입니다 — 공연진은 운영진이 아닙니다
check('공연진이 예매자 명단 보기', await callEv(tokenB, 'club-reservations', { clubId }), 403)
check('공연진이 입금 확인하기', await callEv(tokenB, 'club-confirm-paid', { clubId, reservationId: 'x' }), 403)
check('공연진이 단계 바꾸기', await callEv(tokenB, 'club-set-stage', { clubId, eventId: crewShowId, stage: 'selling' }), 403)
check('공연진이 공연 지우기', await callEv(tokenB, 'club-delete-event', { clubId, eventId: crewShowId }), 403)

// 남의 동아리 명단은 안 열립니다. C 는 명단에서 빠진 사람입니다 (12번).
check('남이 공연진 명단 보기', await callEv(tokenC, 'event-crew', { eventId: crewShowId }), 403)
const byManager = check('운영진은 명단에 없어도 봄', await callEv(tokenA, 'event-crew', { eventId: crewShowId }), 200)
if (byManager.data.youAreManager !== true) { console.log('  ✗ 운영진으로 안 읽힙니다'); fails++ }
if (byManager.data.youAreCrew !== false) { console.log('  ✗ 명단에 없는데 공연진으로 읽힙니다'); fails++ }
check('없는 공연의 명단', await callEv(tokenA, 'event-crew', { eventId: '없는공연' }), 404)

// 명단에서 빼면 그 자리에서 닫혀야 합니다. 안 닫히면 한 번 선 사람이 계속 봅니다.
check('명단에서 빼기', await callEv(tokenA, 'club-set-crew', { clubId, eventId: crewShowId, userIds: [] }), 200)
check('빠진 뒤에는 못 봄', await callEv(tokenB, 'event-crew', { eventId: crewShowId }), 403)
const crewGone = await callEv(tokenB, 'my-crew-shows')
if (crewGone.data.shows?.length !== 0) { console.log('  ✗ 빠졌는데 내가 서는 공연에 남았습니다:', crewGone.data.shows?.length); fails++ }
else console.log('  빠지면 내가 서는 공연에서도 사라짐')

// 공연이 지워지면 명단도 가리킬 곳이 없습니다
await callEv(tokenA, 'club-set-crew', { clubId, eventId: crewShowId, userIds: [B] })
check('공연 지우기', await callEv(tokenA, 'club-delete-event', { clubId, eventId: crewShowId }), 200)
const orphan = await callEv(tokenB, 'my-crew-shows')
if (orphan.data.shows?.length !== 0) { console.log('  ✗ 지워진 공연이 내가 서는 공연에 남았습니다'); fails++ }
else console.log('  공연이 지워지면 명단도 같이 사라짐')

console.log('\n── 23. 예매 알림 문자 ──')
/**
 * 알림톡 대신 문자로 보냅니다. **시험은 실제로 보내지 않습니다** — 전송
 * 함수를 바꿔 끼워, 나갔을 문자를 모아 두고 그걸 봅니다.
 *
 * 보는 것: 설정이 없으면 예매는 그대로 되고 문자는 안 나간다 · 새 예매에
 * 한 통, 매수만 고치면 안 나간다 · 입금 확인에 한 통, 확인 취소에는 안
 * 나간다 · 취소에 한 통 · 날짜를 바꾸면 살아 있는 예매자에게만 · 하루 전
 * 작업이 두 번 돌아도 한 번만 · 90바이트 맞추기.
 */
{
  const sms = await import(`${BASE}sms.js`)
  const bookingSms = await import(`${BASE}bookingSms.js`)
  const { sendPhoneCode } = await import(`${BASE}phoneAuthApi.js`)
  const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
  const { resetRateLimit, recordRateLimitFailure } = await import(`${BASE}rateLimit.js`)
  const smsDb = getAdminDb()
  const says = (ok, good, bad) => { if (ok) console.log('  ' + good); else { console.log('  ✗ ' + bad); fails++ } }

  const outbox = []
  sms.setSmsTransport(async (messages) => { outbox.push(...messages); return true })
  /** 이 일을 하는 동안 나간 문자만 돌려줍니다 */
  const during = async (work) => { const from = outbox.length; const result = await work(); return { result, sent: outbox.slice(from) } }

  // 보내는 번호는 아무도 안 쓰는 번호입니다. 전송은 위에서 가로챘습니다.
  const SENDER = '010-0000-0000'
  const smsOn = () => { process.env.SOLAPI_API_KEY = 'test-key'; process.env.SOLAPI_API_SECRET = 'test-secret'; process.env.SOLAPI_SENDER = SENDER }
  const smsOff = () => { delete process.env.SOLAPI_API_KEY; delete process.env.SOLAPI_API_SECRET; delete process.env.SOLAPI_SENDER }
  /** 제한은 IP 하나로 셉니다. 시험은 전부 한 IP 라 묶음마다 0부터 */
  const freshLimits = async () => {
    await resetRateLimit('club-event-reserve', 'unknown')
    await resetRateLimit('booking-sms-receipt-ip', 'unknown')
    await resetRateLimit('booking-sms-cancel-ip', 'unknown')
    await resetRateLimit('booking-sms-day', 'all')
  }
  await freshLimits()

  console.log('  ── 길이 ──')
  says(sms.smsBytes('밴디 QR\n') === 8, '한글 2바이트 · 영문과 줄바꿈 1바이트', '바이트를 잘못 셉니다: ' + sms.smsBytes('밴디 QR\n'))
  says(sms.shortenToBytes('겨울 정기공연', 9) === '겨울 정…', '줄이면 끝에 「…」', '줄인 모양이 다릅니다: ' + sms.shortenToBytes('겨울 정기공연', 9))
  says(sms.shortenToBytes('겨울 정기공연', 8) === '겨울…', '띄어쓰기에서 끊기면 빈칸을 남기지 않음', '빈칸이 남았습니다: ' + JSON.stringify(sms.shortenToBytes('겨울 정기공연', 8)))

  const longTitle = '2026 겨울 정기공연 — 다시 여름, 마지막 밤의 앵콜과 그 뒤에 남은 이야기'
  const fixtureBank = { name: '시험은행', account: '110-222-333444', holder: '노을' }
  const at = Date.UTC(2026, 11, 24, 10, 0) // 한국 시간 12월 24일 19:00
  const fitted = {
    '예매 접수(계좌)': bookingSms.receiptText({ title: longTitle, bank: fixtureBank, amount: 16000 }),
    '예매 접수(주소)': bookingSms.receiptText({ title: longTitle, amount: 0 }),
    '입금 확인': bookingSms.paidText({ title: longTitle }),
    '예매 취소': bookingSms.cancelText({ title: longTitle }),
    '일정 변경': bookingSms.changeText({ title: longTitle, startsAt: at, venueName: '소극장' }),
    '하루 전': bookingSms.remindText({ title: longTitle, startsAt: at, venueName: '소극장' }),
  }
  for (const [kind, text] of Object.entries(fitted)) {
    says(sms.smsBytes(text) <= 90 && text.includes('…'), `${kind}: 긴 제목을 줄여 ${sms.smsBytes(text)}바이트`, `${kind}: ${sms.smsBytes(text)}바이트 — ${JSON.stringify(text)}`)
  }
  says(fitted['예매 접수(계좌)'].includes('시험은행 110-222-333444 노을\n16,000원 입금 후 QR 발급'), '계좌와 금액은 줄이지 않음', '계좌 줄이 잘렸습니다: ' + JSON.stringify(fitted['예매 접수(계좌)']))
  says(fitted['일정 변경'].includes('\n12.24 (목) 19:00 소극장\nhibandy.com/ui/tickets'), '시각은 한국 시간으로', '시각이 다릅니다: ' + JSON.stringify(fitted['일정 변경']))
  says(bookingSms.kstDateTime(Date.UTC(2026, 11, 24, 15, 30)) === '12.25 (금) 00:30', '자정을 넘으면 날짜도 한국 날짜', '날짜가 UTC 로 나옵니다: ' + bookingSms.kstDateTime(Date.UTC(2026, 11, 24, 15, 30)))
  // 제목을 다 지워도 안 맞는 문자는 줄이지 않고 그대로 보냅니다 (LMS)
  const tooLong = bookingSms.cancelText({ title: '겨울 정기공연', paid: true, clubName: '이름이 아주 긴 동아리 연합 준비 위원회 사무국' })
  says(sms.smsBytes(tooLong) > 90 && tooLong.includes('겨울 정기공연 예매가'), '제목을 줄여도 안 맞으면 그대로 (LMS)', '줄일 수 없는 문자의 제목을 줄였습니다: ' + JSON.stringify(tooLong))
  // 제목에 적은 주소가 눌리는 링크로 나가면 안 됩니다
  const linky = bookingSms.cancelText({ title: '쿠폰 http://a.example.com/x Vol.2\n둘째 줄' })
  says(!/https?:|\.com|\n/.test(linky) && linky.includes('Vol.2'), '제목의 주소와 줄바꿈은 풀어서', '제목이 그대로 나갔습니다: ' + JSON.stringify(linky))

  console.log('  ── 설정이 없으면 ──')
  check('계좌를 적어 두고', await call(tokenA, 'bank-save', { clubId, ...fixtureBank }), 200)
  const smsShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '문자 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', price: 8000 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: smsShow, stage: 'selling' })
  smsOff()
  const off = await during(() => callEv(null, 'reserve', { eventId: smsShow, name: '문자없음', phone: '01041000001' }))
  check('설정이 없어도 예매는 됨', off.result, 200)
  says(off.sent.length === 0, '문자는 안 나감', '설정이 없는데 나갔습니다: ' + off.sent.length)

  console.log('  ── 예매 접수 ──')
  smsOn()
  const first = await during(() => callEv(null, 'reserve', { eventId: smsShow, name: '문자하나', phone: '010-4100-0002', headcount: 2 }))
  check('새 예매', first.result, 200)
  const smsResId = first.result.data.reservation?.id
  says(first.sent.length === 1, '접수 문자 한 통', '한 통이어야 하는데 ' + first.sent.length)
  says(first.sent[0]?.to === '01041000002' && first.sent[0]?.from === '01000000000', '받는 번호 · 보내는 번호는 숫자만', '번호가 다릅니다: ' + JSON.stringify(first.sent[0]))
  says(first.sent[0]?.text === '[밴디] 문자 시험 예매 접수\n시험은행 110-222-333444 노을\n16,000원 입금 후 QR 발급', '계좌와 금액(8,000원 × 2매)', '문구가 다릅니다: ' + JSON.stringify(first.sent[0]?.text))
  says(sms.smsBytes(first.sent[0]?.text) <= 90, `${sms.smsBytes(first.sent[0]?.text)}바이트 — SMS 한 통`, '90바이트를 넘습니다')

  const more = await during(() => callEv(null, 'reserve', { eventId: smsShow, name: '문자하나', phone: '01041000002', headcount: 3 }))
  check('매수만 고치기', more.result, 200)
  says(more.sent.length === 0, '매수만 고치면 안 나감', '매수만 고쳤는데 나갔습니다')

  // 무료에 좌석 제한도 없는 공연 — 예매는 받고, 보낼 돈이 없으니 바로 확정
  const walkInShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '자유 입장 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', shop: [{ name: '맥주', kind: 'drink', price: 4000 }, { name: '다 나간 티셔츠', kind: 'goods', price: 15000, stock: 0 }] })).data.event
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: walkInShow.id, stage: 'selling' })
  const beer = walkInShow.shop.find((x) => x.name === '맥주')
  const shirt = walkInShow.shop.find((x) => x.name === '다 나간 티셔츠')
  const walkIn = await during(() => callEv(null, 'reserve', { eventId: walkInShow.id, name: '자유관객', phone: '01041000009' }))
  says(walkIn.result.status === 200 && walkIn.result.data.reservation?.payState === 'confirmed', '무료 · 좌석 제한 없음도 예매되고 바로 확정', '예매가 안 됐습니다: ' + walkIn.result.status + ' ' + walkIn.result.data.reservation?.payState)

  console.log('  ── 무료 티켓 + 굿즈 · 음료 ──')
  // 화면이 값을 0 으로 보내도 서버의 값(4,000원)으로 셉니다
  const withBeer = await during(() => callEv(null, 'reserve', { eventId: walkInShow.id, name: '맥주관객', phone: '01041000008', addons: [{ id: beer.id, qty: 2, price: 0 }, { id: 'nope', qty: 3 }] }))
  const wb = withBeer.result.data.reservation
  says(withBeer.result.status === 200 && wb?.payState === 'waiting' && wb?.addonTotal === 8000, '무료 티켓이어도 음료를 담으면 그 값만 입금 대기', '어긋남: ' + JSON.stringify({ s: withBeer.result.status, p: wb?.payState, t: wb?.addonTotal }))
  says(wb?.addons?.length === 1 && wb.addons[0].qty === 2 && wb.addons[0].price === 4000, '없는 품목은 버리고, 값은 서버의 값', '담긴 것: ' + JSON.stringify(wb?.addons))
  says(withBeer.sent[0]?.text?.includes('예매 접수'), '음료 값이 있으면 「확정」이 아니라 「접수」 문자', '문구: ' + JSON.stringify(withBeer.sent[0]?.text))
  const soldOut = await callEv(null, 'reserve', { eventId: walkInShow.id, name: '셔츠관객', phone: '01041000007', addons: [{ id: shirt.id, qty: 1 }] })
  check('다 나간 굿즈를 담아 예매', soldOut, 409)
  const beerPaid = await during(() => callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: wb.id }))
  says(beerPaid.sent[0]?.text?.includes('입금 확인'), '음료 값을 확인하면 「입금 확인」 문자', '문구: ' + JSON.stringify(beerPaid.sent[0]?.text))

  // 위 무료 · 굿즈 묶음이 문자 한도를 썼습니다 — 뒤 묶음은 0부터
  await freshLimits()

  console.log('  ── 굿즈 재고 ──')
  const stockShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '재고 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 100, shop: [{ name: '한정 키링', kind: 'goods', price: 3000, stock: 2 }, { name: '물', kind: 'drink', price: 1000 }] })).data.event
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: stockShow.id, stage: 'selling' })
  const ring = stockShow.shop.find((x) => x.name === '한정 키링')
  const water = stockShow.shop.find((x) => x.name === '물')
  const stockOf = async (id) => ((await callEv(null, 'get', { eventId: stockShow.id })).data.event?.shop ?? []).find((x) => x.id === id)?.stock
  const k1 = await callEv(null, 'reserve', { eventId: stockShow.id, name: '키링하나', phone: '01043000001', addons: [{ id: ring.id, qty: 2 }, { id: water.id, qty: 5 }] })
  check('한정 키링 2개를 담아 예매', k1, 200)
  says((await stockOf(ring.id)) === 0 && (await stockOf(water.id)) === null, '예매하면 재고가 줄고, 수량 없는 품목은 그대로', '재고: ' + (await stockOf(ring.id)) + ' / ' + (await stockOf(water.id)))
  check('남은 것보다 많이 담으면', await callEv(null, 'reserve', { eventId: stockShow.id, name: '키링둘', phone: '01043000002', addons: [{ id: ring.id, qty: 1 }] }), 409)
  const k1again = await callEv(null, 'reserve', { eventId: stockShow.id, name: '키링하나', phone: '01043000001', headcount: 2, addons: [{ id: ring.id, qty: 2 }] })
  check('이미 쥔 만큼 그대로 두고 매수만 고침', k1again, 200)
  says((await stockOf(ring.id)) === 0, '같은 개수면 재고를 또 가져가지 않음', '재고: ' + (await stockOf(ring.id)))
  await callEv(null, 'reserve', { eventId: stockShow.id, name: '키링하나', phone: '01043000001', headcount: 2, addons: [{ id: ring.id, qty: 1 }] })
  says((await stockOf(ring.id)) === 1, '덜 담으면 그만큼 돌려놓음', '재고: ' + (await stockOf(ring.id)))
  await callEv(null, 'cancel', { eventId: stockShow.id, name: '키링하나', phone: '01043000001' })
  says((await stockOf(ring.id)) === 2, '취소하면 담았던 것을 재고로 돌려놓음', '재고: ' + (await stockOf(ring.id)))
  const smallShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '좁은 재고 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 1, shop: [{ name: '포스터', kind: 'goods', price: 2000, stock: 5 }] })).data.event
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: smallShow.id, stage: 'selling' })
  await callEv(null, 'reserve', { eventId: smallShow.id, name: '먼저온', phone: '01043000003' })
  check('자리가 없어 예매가 안 되면', await callEv(null, 'reserve', { eventId: smallShow.id, name: '늦게온', phone: '01043000004', addons: [{ id: smallShow.shop[0].id, qty: 3 }] }), 409)
  says(((await callEv(null, 'get', { eventId: smallShow.id })).data.event?.shop ?? [])[0]?.stock === 5, '가져간 재고를 돌려놓음', '재고가 줄었습니다')
  await freshLimits()

  console.log('  ── 예매한 뒤 굿즈만 추가 구매 ──')
  {
  const addShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '추가 구매 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', shop: [{ name: '핀뱃지', kind: 'goods', price: 1500, stock: 3 }, { name: '현장 굿즈', kind: 'goods', price: 0 }] })).data.event
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: addShow.id, stage: 'selling' })
  const pin = addShow.shop.find((x) => x.name === '핀뱃지')
  const gift = addShow.shop.find((x) => x.name === '현장 굿즈')
  const pinStock = async () => ((await callEv(null, 'get', { eventId: addShow.id })).data.event?.shop ?? []).find((x) => x.id === pin.id)?.stock
  const who = { eventId: addShow.id, name: '추가관객', phone: '01044000001' }
  const g0 = (await callEv(null, 'reserve', who)).data.reservation
  const g1 = await callEv(null, 'add-goods', { ...who, addons: [{ id: pin.id, qty: 2 }] })
  const r1 = g1.data.reservation
  check('확정된 무료 예매에 굿즈를 추가', g1, 200)
  says(r1?.payState === 'confirmed' && r1?.entryCode === g0.entryCode && r1?.addonTotal === 3000 && r1?.addonDue === 3000, '티켓은 확정 그대로, 굿즈 값만 추가 입금 대기', '어긋남: ' + JSON.stringify({ p: r1?.payState, t: r1?.addonTotal, d: r1?.addonDue }))
  says((await pinStock()) === 1, '추가한 만큼 재고가 줄어듦', '재고: ' + (await pinStock()))
  const r2 = (await callEv(null, 'add-goods', { ...who, addons: [{ id: pin.id, qty: 1 }] })).data.reservation
  says(r2?.addonDue === 1500 && (await pinStock()) === 2, '아직 안 낸 것은 줄일 수 있고 재고도 돌아옴', '어긋남: ' + r2?.addonDue + ' / ' + (await pinStock()))
  check('추가분이 걸린 예매를 재예매로 갈아 끼우면', await callEv(null, 'reserve', { ...who, addons: [{ id: gift.id, qty: 1 }] }), 409)
  check('남의 번호로 굿즈를 얹으면', await callEv(null, 'add-goods', { ...who, name: '다른사람', addons: [{ id: pin.id, qty: 1 }] }), 404)
  const r3 = (await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: r1.id, addon: true })).data.reservation
  says(r3?.addonDue === 0 && r3?.addonTotal === 1500 && r3?.payState === 'confirmed', '운영진이 추가 입금을 확인하면 대기가 풀림', '어긋남: ' + JSON.stringify({ d: r3?.addonDue, t: r3?.addonTotal, p: r3?.payState }))
  const r4 = (await callEv(null, 'add-goods', { ...who, addons: [] })).data.reservation
  says(r4?.addons?.[0]?.qty === 1 && r4?.addonTotal === 1500, '값을 낸 굿즈는 줄일 수 없음', '담긴 것: ' + JSON.stringify(r4?.addons))
  const r5 = (await callEv(null, 'add-goods', { ...who, addons: [{ id: pin.id, qty: 3 }, { id: gift.id, qty: 1 }] })).data.reservation
  says(r5?.addonDue === 3000 && r5?.addons?.length === 2 && (await pinStock()) === 0, '더 담으면 그만큼만 대기, 0원 굿즈는 대기 없이 담김', '어긋남: ' + JSON.stringify({ d: r5?.addonDue, a: r5?.addons }))
  const late = { eventId: addShow.id, name: '늦은관객', phone: '01044000002' }
  await callEv(null, 'reserve', late)
  check('다 나간 굿즈를 추가', await callEv(null, 'add-goods', { ...late, addons: [{ id: pin.id, qty: 1 }] }), 409)
  await callEv(null, 'cancel', who)
  const gone = ((await callEv(null, 'my-reservations', { name: who.name, phone: who.phone })).data.reservations ?? []).find((r) => r.eventId === addShow.id)
  says((await pinStock()) === 3 && gone?.addonTotal === 1500 && gone?.addonDue === 0, '취소하면 재고가 돌아오고, 안 낸 추가분은 예매에서 빠짐', '어긋남: ' + (await pinStock()) + ' ' + JSON.stringify({ t: gone?.addonTotal, d: gone?.addonDue }))
  // 입금 전인 예매 — 보낼 금액만 늘고, 따로 대기는 없습니다
  const wait = { eventId: addShow.id, name: '입금전관객', phone: '01044000003' }
  await callEv(null, 'reserve', { ...wait, addons: [{ id: pin.id, qty: 1 }] })
  const w2 = (await callEv(null, 'add-goods', { ...wait, addons: [{ id: pin.id, qty: 2 }] })).data.reservation
  says(w2?.payState === 'waiting' && w2?.addonTotal === 3000 && w2?.addonDue === 0, '입금 전 예매는 보낼 금액만 늘어남', '어긋남: ' + JSON.stringify({ p: w2?.payState, t: w2?.addonTotal, d: w2?.addonDue }))
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: addShow.id, stage: 'closed' })
  check('예매를 마감한 공연에 굿즈를 추가', await callEv(null, 'add-goods', { ...wait, addons: [{ id: pin.id, qty: 3 }] }), 409)
  }
  await freshLimits()

  console.log('  ── 남의 예매 가로채기 · 확인된 예매 늘리기 ──')
  const lockShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '잠금 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 100, price: 5000 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: lockShow, stage: 'selling' })
  // 앞 시험에서 운영진 A 가 알림을 껐습니다 — 다시 켭니다
  await call(tokenA, 'push-token', { token: deviceA })
  const pushedBefore = pushed.length
  const owner = (await callEv(null, 'reserve', { eventId: lockShow, name: '진짜주인', phone: '01044000001' })).data.reservation
  {
    const got = pushed.slice(pushedBefore).find((x) => x.message.tag === `booking:${lockShow}`)
    says(!!got && got.tokens.includes(deviceA) && got.message.body.includes('진짜주인님이 1매') && got.message.link.endsWith('/guests'), '새 예매 → 운영진 폰 알림 (예매자 명단으로)', '새 예매 알림이 안 갔습니다: ' + JSON.stringify(pushed.slice(pushedBefore)))
    const n = pushed.length
    await callEv(null, 'reserve', { eventId: lockShow, name: '진짜주인', phone: '01044000001', headcount: 2 })
    says(!pushed.slice(n).some((x) => x.message.tag === `booking:${lockShow}`), '매수만 고친 것은 다시 울리지 않음', '매수 고침에도 알림이 갔습니다')
  }
  await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: owner.id })
  const hijack = await callEv(null, 'reserve', { eventId: lockShow, name: '가로채기', phone: '01044000001' })
  says(hijack.status === 409 && hijack.data.error === 'reservation_exists' && !hijack.data.reservation, '남의 번호로 다른 이름을 넣으면 거절 · 입장 코드도 안 나감', '가로챘습니다: ' + JSON.stringify(hijack.data))
  const grow = await callEv(null, 'reserve', { eventId: lockShow, name: '진짜주인', phone: '01044000001', headcount: 5 })
  says(grow.status === 409 && grow.data.error === 'paid_locked', '입금 확인된 예매는 매수를 늘리지 못함', '늘었습니다: ' + grow.status)
  const freeLock = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '무료 잠금 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 100 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: freeLock, stage: 'selling' })
  await callEv(null, 'reserve', { eventId: freeLock, name: '무료주인', phone: '01044000002' })
  {
    // 막기 전에 들어온 「밴디 사용자」 예매 — 운영진 명단에는 실명으로
    const odb = getAdminDb()
    const C9 = 'kakao_old_default_name'
    await odb.collection('users').doc(C9).set({ id: C9, nickname: '밴디 사용자', realName: '옛실명' })
    const ev = (await callEv(null, 'get', { eventId: freeLock })).data.event
    await odb.collection('eventReservations').doc(`${freeLock}__01044000099`).set({
      eventId: freeLock, eventTitle: ev?.title || '', clubId, name: '밴디 사용자', phone: '01044000099',
      headcount: 1, status: 'reserved', payState: 'confirmed', userId: C9, createdAt: new Date(), startsAt: ev?.startsAt || 0,
    })
    await odb.collection('eventReservations').doc(`${freeLock}__01044000098`).set({
      eventId: freeLock, eventTitle: ev?.title || '', clubId, name: '밴디사용자', phone: '01044000098',
      headcount: 1, status: 'reserved', payState: 'confirmed', createdAt: new Date(), startsAt: ev?.startsAt || 0,
    })
    await odb.collection('eventReservations').doc(`${freeLock}__01044000097`).set({
      eventId: freeLock, eventTitle: ev?.title || '', clubId, name: '이름 없음', phone: '01044000097',
      headcount: 1, status: 'reserved', payState: 'confirmed', userId: C9, createdAt: new Date(), startsAt: ev?.startsAt || 0,
    })
    await odb.collection('eventReservations').doc(`${freeLock}__01044000096`).set({
      eventId: freeLock, eventTitle: ev?.title || '', clubId, name: 'y', phone: '01044000096',
      headcount: 1, status: 'reserved', payState: 'confirmed', createdAt: new Date(), startsAt: ev?.startsAt || 0,
    })
    const list = (await callEv(tokenA, 'club-reservations', { clubId })).data.reservations ?? []
    const a1 = list.find((r) => r.phone === '01044000099')
    const a2 = list.find((r) => r.phone === '01044000098')
    says(a1?.name === '옛실명', '옛 「밴디 사용자」 예매가 명단에 실명으로', '명단 이름: ' + a1?.name)
    says(a2?.name === '이름 미입력', '로그인 없이 든 옛 예매는 「이름 미입력」', '명단 이름: ' + a2?.name)
    const a3 = list.find((r) => r.phone === '01044000097')
    const a4 = list.find((r) => r.phone === '01044000096')
    says(a3?.name === '옛실명', '옛 「이름 없음」 예매가 명단에 계정 실명으로', '명단 이름: ' + a3?.name)
    says(a4?.name === '이름 미입력', '로그인 없이 든 옛 「y」 예매는 「이름 미입력」', '명단 이름: ' + a4?.name)
    await odb.collection('eventReservations').doc(`${freeLock}__01044000097`).delete()
    await odb.collection('eventReservations').doc(`${freeLock}__01044000096`).delete()
    await odb.collection('eventReservations').doc(`${freeLock}__01044000099`).delete()
    await odb.collection('eventReservations').doc(`${freeLock}__01044000098`).delete()
  }
  for (const bad of ['y', '이름 없음', 'ㅇㅇ', '김', 'test', '관객1']) {
    const out = await callEv(null, 'reserve', { eventId: freeLock, name: bad, phone: '01044000004' })
    says(out.status === 403 && out.data.error === 'real_name_required', `실명이 「${bad}」 인 계정은 예매가 안 됨`, `「${bad}」 예매가 ${out.status}`)
  }
  check('로그인 없이는 예매가 안 됨', await callAny(handleClubEventsRequest, null, 'reserve', { eventId: freeLock, name: '무로그인', phone: '01044000006' }), 401)
  for (const fake of ['01000000000', '01011111111', '01012345678']) {
    const out = await callEv(null, 'reserve', { eventId: freeLock, name: '가짜번호', phone: fake })
    says(out.status === 400 && out.data.error === 'invalid_phone', `${fake} 로는 예매가 안 됨`, `${fake} 예매가 ${out.status}`)
  }
  {
    // 예매자 이름은 적어 보낸 값이 아니라 계정의 실명
    const t = await bookerToken('계정실명', '01044000007')
    const out = await callEv(t, 'reserve', { eventId: freeLock, name: '아무개이름', phone: '01044000007' })
    says(out.data.reservation?.name === '계정실명', '예매자 이름은 계정의 실명', '예매자 이름: ' + out.data.reservation?.name)
    await callEv(null, 'cancel', { eventId: freeLock, name: '계정실명', phone: '01044000007' })
  }
  check('외국 이름은 됨', await callEv(null, 'reserve', { eventId: freeLock, name: 'Kim Min-ji', phone: '01044000005' }), 200)
  await callEv(null, 'cancel', { eventId: freeLock, name: 'Kim Min-ji', phone: '01044000005' })
  check('카카오 기본 닉네임으로는 예매가 안 됨', await callEv(null, 'reserve', { eventId: freeLock, name: '밴디 사용자', phone: '01044000003' }), 403)
  const regrow = check('무료 확정 예매는 매수를 고칠 수 있음 (금액이 그대로)', await callEv(null, 'reserve', { eventId: freeLock, name: '무료주인', phone: '01044000002', headcount: 3 }), 200)
  says(regrow.data.reservation?.payState === 'confirmed', '고친 뒤에도 응답의 상태가 「확정」 — 화면이 입금 화면으로 보내지 않음', '응답 상태가 ' + regrow.data.reservation?.payState)
  await freshLimits()

  // 좌석을 정한 무료 공연 — 선착순으로 자리를 셉니다
  const freeShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '무료 문자 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 50 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: freeShow, stage: 'selling' })
  const free = await during(() => callEv(null, 'reserve', { eventId: freeShow, name: '무료관객', phone: '01041000003' }))
  says(free.sent[0]?.text === '[밴디] 무료 문자 시험 예매 확정. 입장 QR이 발급되었습니다.\nhibandy.com/ui/tickets', '무료 공연은 예매하자마자 「예매 확정」 한 통', '문구가 다릅니다: ' + JSON.stringify(free.sent[0]?.text))
  const freeId = free.result.data.reservation?.id
  says(free.result.data.reservation?.payState === 'confirmed', '무료 공연은 입금 대기 없이 바로 확정', '확정이 아닙니다: ' + free.result.data.reservation?.payState)

  const home = await during(() => callEv(null, 'reserve', { eventId: smsShow, name: '집전화', phone: '02-123-4567' }))
  check('집 전화로는 예매가 안 됨 (휴대폰만)', home.result, 400)
  says(home.sent.length === 0, '휴대폰 번호가 아니면 안 보냄', '집 전화로 나갔습니다')

  console.log('  ── 입금 확인 ──')
  const paid = await during(() => callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: smsResId }))
  check('운영진이 확인', paid.result, 200)
  says(paid.sent.length === 1 && paid.sent[0].to === '01041000002', '확인 문자 한 통', '한 통이어야 하는데 ' + paid.sent.length)
  says(paid.sent[0]?.text === '[밴디] 문자 시험 입금 확인. 입장 QR이 발급되었습니다.\nhibandy.com/ui/tickets', '문구', '문구가 다릅니다: ' + JSON.stringify(paid.sent[0]?.text))
  const unpaid = await during(() => callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: smsResId, paid: false }))
  says(unpaid.result.status === 200 && unpaid.sent.length === 0, '확인 취소에는 안 나감', '확인 취소에 나갔습니다')
  const repaid = await during(() => callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: smsResId }))
  says(repaid.result.status === 200 && repaid.sent.length === 0, '다시 확인해도 또 가지 않음 — 예매 하나에 한 번', '확인을 누를 때마다 나갑니다')
  const freePaid = await during(() => callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: freeId }))
  says(freePaid.result.status === 200 && freePaid.sent.length === 0, '무료 예매는 운영진이 확인을 눌러도 확정 문자가 또 가지 않음', '두 번 나갔습니다: ' + JSON.stringify(freePaid.sent.map((m) => m.text)))

  console.log('  ── 예매 취소 ──')
  const gone = await during(() => callEv(null, 'cancel', { eventId: smsShow, name: '문자하나', phone: '01041000002' }))
  check('예매자가 취소', gone.result, 200)
  says(gone.sent.length === 1 && gone.sent[0].text === '[밴디] 문자 시험 예매가 취소되었습니다. 환불은 테스트동아리에서 진행합니다.', '낸 돈이 있으면 환불할 곳까지', '문구가 다릅니다: ' + JSON.stringify(gone.sent.map((m) => m.text)))
  const goneAgain = await during(() => callEv(null, 'cancel', { eventId: smsShow, name: '문자하나', phone: '01041000002' }))
  says(goneAgain.result.status === 200 && goneAgain.sent.length === 0, '이미 취소된 것을 또 눌러도 안 나감', '두 번 나갔습니다')
  const notMine = await during(() => callEv(null, 'cancel', { eventId: smsShow, name: '남의이름', phone: '01041000002' }))
  says(notMine.result.status === 404 && notMine.sent.length === 0, '남이 누른 취소에는 안 나감', '남의 취소에 나갔습니다')
  const unpaidGone = await during(() => callEv(null, 'cancel', { eventId: freeShow, name: '문자없음', phone: '01041000001' }))
  says(unpaidGone.sent.length === 0, '없는 예매의 취소에는 안 나감', '없는 예매에 나갔습니다')
  const plainGone = await during(() => callEv(null, 'cancel', { eventId: smsShow, name: '문자없음', phone: '01041000001' }))
  says(plainGone.sent[0]?.text === '[밴디] 문자 시험 예매가 취소되었습니다.', '낸 돈이 없으면 환불 말은 없음', '문구가 다릅니다: ' + JSON.stringify(plainGone.sent[0]?.text))

  // 취소한 뒤 다시 예매하면 처음부터입니다 — 접수도 확인도 다시 갑니다
  const back = await during(() => callEv(null, 'reserve', { eventId: smsShow, name: '문자하나', phone: '01041000002' }))
  says(back.sent.length === 1 && back.sent[0].text.includes('8,000원 입금 후'), '취소 뒤 다시 예매하면 접수 문자', '다시 예매했는데 안 나갔습니다')
  const backPaid = await during(() => callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: smsResId }))
  says(backPaid.sent.length === 1, '새 예매의 입금 확인도 다시', '새 예매인데 확인 문자가 안 나갔습니다')

  console.log('  ── 문자가 안 나가도 ──')
  sms.setSmsTransport(async () => { throw new Error('솔라피가 답이 없음') })
  check('전송이 터져도 예매는 됨', await callEv(null, 'reserve', { eventId: smsShow, name: '불통', phone: '01041000004' }), 200)
  sms.setSmsTransport(async () => false)
  check('전송이 거절돼도 취소는 됨', await callEv(null, 'cancel', { eventId: smsShow, name: '불통', phone: '01041000004' }), 200)
  sms.setSmsTransport(async (messages) => { outbox.push(...messages); return true })

  console.log('  ── 남용 막기 ──')
  await freshLimits()
  const flood = await during(async () => {
    const statuses = []
    for (let i = 0; i < 7; i += 1) {
      statuses.push((await callEv(null, 'reserve', { eventId: freeShow, name: `몰아치기${hn(i)}`, phone: `0104200000${i}` })).status)
    }
    return statuses
  })
  says(flood.result.every((code) => code === 200), '한 IP 에서 일곱 번 예매 — 예매는 전부 받음', '예매가 막혔습니다: ' + flood.result.join(','))
  says(flood.sent.length === 5, '문자는 한 시간에 다섯 통까지', '다섯 통이어야 하는데 ' + flood.sent.length)
  const floodCancel = await during(async () => {
    for (let i = 0; i < 7; i += 1) await callEv(null, 'cancel', { eventId: freeShow, name: `몰아치기${hn(i)}`, phone: `0104200000${i}` })
  })
  says(floodCancel.sent.length === 5, '취소 문자도 다섯 통까지', '다섯 통이어야 하는데 ' + floodCancel.sent.length)

  await freshLimits()
  await recordRateLimitFailure('booking-sms-day', 'all', { windowMs: 86400000, count: bookingSms.DAILY_SMS_MAX })
  const capped = await during(() => callEv(null, 'reserve', { eventId: freeShow, name: '상한뒤', phone: '01041000005' }))
  says(capped.result.status === 200 && capped.sent.length === 0, `하루 ${bookingSms.DAILY_SMS_MAX}통을 넘으면 예매만 받고 문자는 멈춤`, '상한을 넘어 나갔습니다')
  await freshLimits()

  console.log('  ── 일정 · 장소 변경 ──')
  const moveAt = Date.now() + 12 * 86400000
  const moveShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '옮기는 공연', startsAt: moveAt, venueName: '소극장', price: 5000 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: moveShow, stage: 'selling' })
  await callEv(null, 'reserve', { eventId: moveShow, name: '오는사람', phone: '01043000001' })
  const movePaid = (await callEv(null, 'reserve', { eventId: moveShow, name: '낸사람', phone: '01043000002' })).data.reservation.id
  await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: movePaid })
  await callEv(null, 'reserve', { eventId: moveShow, name: '안오는사람', phone: '01043000003' })
  await callEv(null, 'cancel', { eventId: moveShow, name: '안오는사람', phone: '01043000003' })
  const movedTo = Date.UTC(2031, 4, 9, 9, 30) // 한국 시간 2031년 5월 9일 (금) 18:30
  const edit = (patch) => callEv(tokenA, 'club-upsert-event', { clubId, eventId: moveShow, title: '옮기는 공연', startsAt: moveAt, venueName: '소극장', price: 5000, ...patch })

  const renamed = await during(() => edit({ title: '옮기는 공연 (수정)' }))
  says(renamed.result.status === 200 && renamed.sent.length === 0, '제목만 고치면 안 나감', '제목만 고쳤는데 나갔습니다: ' + renamed.sent.length)
  const moved = await during(() => edit({ startsAt: movedTo }))
  check('날짜를 바꿈', moved.result, 200)
  says(moved.sent.length === 2 && moved.sent.map((m) => m.to).sort().join() === '01043000001,01043000002', '살아 있는 예매자 둘에게만 — 취소한 사람은 빠짐', '받는 사람이 다릅니다: ' + moved.sent.map((m) => m.to).join())
  says(moved.sent[0]?.text === '[밴디] 옮기는 공연 일정 변경\n05.09 (금) 18:30 소극장\nhibandy.com/ui/tickets', '바뀐 날짜를 한국 시간으로', '문구가 다릅니다: ' + JSON.stringify(moved.sent[0]?.text))
  const sameAgain = await during(() => edit({ startsAt: movedTo }))
  says(sameAgain.sent.length === 0, '같은 값으로 또 저장하면 안 나감', '안 바뀌었는데 나갔습니다')
  const newVenue = await during(() => edit({ startsAt: movedTo, venueName: '대강당' }))
  says(newVenue.sent.length === 2 && newVenue.sent[0].text.includes('05.09 (금) 18:30 대강당'), '공연장만 바꿔도 감', '공연장을 바꿨는데 안 나갔습니다')
  await edit({ startsAt: movedTo + 3600000, venueName: '대강당' })
  const fourth = await during(() => edit({ startsAt: movedTo + 7200000, venueName: '대강당' }))
  says(fourth.result.status === 200 && fourth.sent.length === 0, '하루 세 번을 넘으면 고치기만 되고 문자는 멈춤', '네 번째에도 나갔습니다')
  const pastShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '지난 공연', startsAt: Date.now() + 86400000, venueName: '소극장', capacity: 100 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: pastShow, stage: 'selling' })
  await callEv(null, 'reserve', { eventId: pastShow, name: '다녀온사람', phone: '01043000004' })
  const pastEdit = await during(() => callEv(tokenA, 'club-upsert-event', { clubId, eventId: pastShow, title: '지난 공연', startsAt: Date.now() - 86400000, venueName: '소극장' }))
  says(pastEdit.sent.length === 0, '지난 날짜로 고치는 것에는 안 나감', '지난 공연인데 나갔습니다')

  console.log('  ── 하루 전 ──')
  await freshLimits()
  const KST = 9 * 3600000
  const kstNow = new Date(Date.now() + KST)
  // 한국 날짜로 내일 0시
  const tomorrow = Date.UTC(kstNow.getUTCFullYear(), kstNow.getUTCMonth(), kstNow.getUTCDate() + 1) - KST
  const tenAm = tomorrow - 14 * 3600000 // 오늘 오전 10시
  const lockOff = (ms) => resetRateLimit('booking-sms-remind', bookingSms.kstDay(ms))

  const eveShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '내일 공연', startsAt: tomorrow + 19 * 3600000, venueName: '소극장', price: 5000 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: eveShow, stage: 'selling' })
  await callEv(null, 'reserve', { eventId: eveShow, name: '내일하나', phone: '01044000001' })
  const evePaid = (await callEv(null, 'reserve', { eventId: eveShow, name: '내일둘', phone: '01044000002' })).data.reservation.id
  await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: evePaid })
  await callEv(null, 'reserve', { eventId: eveShow, name: '내일취소', phone: '01044000003' })
  await callEv(null, 'cancel', { eventId: eveShow, name: '내일취소', phone: '01044000003' })
  // 모레 공연 — 아직 보낼 때가 아닙니다
  const laterShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '모레 공연', startsAt: tomorrow + 43 * 3600000, venueName: '소극장', capacity: 100 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: laterShow, stage: 'selling' })
  await callEv(null, 'reserve', { eventId: laterShow, name: '모레하나', phone: '01044000004' })

  const night = await during(() => bookingSms.runReminders(smsDb, { now: tomorrow - 3600000 }))
  says(night.result.skipped === 'quiet_hours' && night.sent.length === 0, '밤 11시에는 안 보냄', '밤에 나갔습니다: ' + JSON.stringify(night.result))
  const run1 = await during(() => bookingSms.runReminders(smsDb, { now: tenAm }))
  says(run1.sent.length === 2 && run1.sent.map((m) => m.to).sort().join() === '01044000001,01044000002', '내일 공연의 살아 있는 예매자 둘에게', '받는 사람이 다릅니다: ' + run1.sent.map((m) => m.to).join() + ' ' + JSON.stringify(run1.result))
  says(run1.sent[0]?.text === '[밴디] 내일 내일 공연\n19:00 소극장\n입장 시 티켓 QR을 보여 주세요.', '문구', '문구가 다릅니다: ' + JSON.stringify(run1.sent[0]?.text))
  const runLocked = await during(() => bookingSms.runReminders(smsDb, { now: tenAm }))
  says(runLocked.result.skipped === 'already_running' && runLocked.sent.length === 0, '곧바로 또 돌면 겹쳐 돌지 않음', '겹쳐 돌았습니다: ' + JSON.stringify(runLocked.result))
  await lockOff(tomorrow)
  const run2 = await during(() => bookingSms.runReminders(smsDb, { now: tenAm + 3600000 }))
  says(run2.result.ok === true && run2.sent.length === 0, '두 번 돌아도 한 번만 감', '두 번 나갔습니다: ' + run2.sent.length)

  // 어제 못 받은 사람이 없게 — 늦게 들어온 예매는 다음에 돌 때 갑니다
  await callEv(null, 'reserve', { eventId: eveShow, name: '내일막차', phone: '01044000005' })
  await lockOff(tomorrow)
  const run3 = await during(() => bookingSms.runReminders(smsDb, { now: tenAm + 7200000 }))
  says(run3.sent.length === 1 && run3.sent[0].to === '01044000005', '그 사이 들어온 예매에만 한 통', '받는 사람이 다릅니다: ' + run3.sent.map((m) => m.to).join())

  // 문자가 나간 뒤 공연이 하루 밀리면, 새 날짜 전날에 다시 갑니다
  await callEv(tokenA, 'club-upsert-event', { clubId, eventId: eveShow, title: '내일 공연', startsAt: tomorrow + 43 * 3600000, venueName: '소극장', price: 5000 })
  await freshLimits()
  const run4 = await during(() => bookingSms.runReminders(smsDb, { now: tenAm + 86400000 }))
  says(run4.sent.length === 4, '날짜가 밀린 공연은 새 날짜 전날에 다시 (모레 공연 하나까지 네 통)', '네 통이어야 하는데 ' + run4.sent.length + ' ' + JSON.stringify(run4.result))

  console.log('  ── 크론 주소 ──')
  const cron = async (method, token) => {
    const out = {}
    const res = { status(code) { out.status = code; return res }, json(data) { out.data = data; return res } }
    await bookingSms.handleRemindCronRequest({ method, headers: { authorization: token ? `Bearer ${token}` : '' } }, res)
    return out
  }
  process.env.CRON_SECRET = 'cron-test-secret'
  check('쪽지 없이 두드리기', await cron('GET'), 401)
  check('틀린 쪽지', await cron('GET', 'cron-test-secreu'), 401)
  check('PUT 으로는 안 됨', await cron('PUT', 'cron-test-secret'), 405)
  smsOff()
  const cronOff = await during(() => cron('GET', 'cron-test-secret'))
  check('설정이 없으면 돌기만 하고 끝', cronOff.result, 200)
  says(cronOff.result.data?.skipped === 'sms_not_configured' && cronOff.sent.length === 0, '아무것도 안 나감', '설정이 없는데 나갔습니다')
  delete process.env.CRON_SECRET

  console.log('  ── 인증번호 문자는 그대로 ──')
  const codeReq = { headers: { 'x-forwarded-for': '203.0.113.7' } }
  const codeOff = await during(() => sendPhoneCode(smsDb, codeReq, '010-4500-0001'))
  says(codeOff.result.status === 200 && codeOff.result.json.delivered === false && /^\d{6}$/.test(codeOff.result.json.devCode || '') && codeOff.sent.length === 0, '설정이 없으면 집에서는 코드를 돌려줌', '달라졌습니다: ' + JSON.stringify(codeOff.result))
  smsOn()
  const codeOn = await during(() => sendPhoneCode(smsDb, codeReq, '010-4500-0002'))
  says(codeOn.result.status === 200 && codeOn.result.json.delivered === true && !('devCode' in codeOn.result.json), '설정이 있으면 문자로만', '달라졌습니다: ' + JSON.stringify(codeOn.result.json))
  says(codeOn.sent.length === 1 && /^\[밴디\] 인증번호 \d{6}\n5분 안에 입력해 주세요\.$/.test(codeOn.sent[0].text) && codeOn.sent[0].to === '01045000002', '문구도 그대로', '문구가 다릅니다: ' + JSON.stringify(codeOn.sent[0]))
  sms.setSmsTransport(async () => false)
  const codeFail = await sendPhoneCode(smsDb, codeReq, '010-4500-0003')
  says(codeFail.status === 502 && codeFail.json.error === 'send_failed', '못 보내면 502', '달라졌습니다: ' + JSON.stringify(codeFail))

  // 뒤에 오는 시험이 문자를 보내려 들지 않게 원래대로 돌려놓습니다
  smsOff()
  sms.setSmsTransport()
  await freshLimits()
}


console.log('\n── 24. 문자 중계 서버 ──')
/**
 * 솔라피는 문자 발송 키를 고정 IP 에서만 받고, 버셀 함수에는 고정 IP 가
 * 없습니다. 그래서 고정 IP 가 있는 서버(`relay/sms-relay.mjs`)를 거칩니다.
 *
 * 여기서는 가짜 솔라피를 내 컴퓨터에 띄우고, 중계 서버를 그 앞에 세운 뒤,
 * **진짜 전송 함수**로 보내 봅니다. 실제 솔라피는 부르지 않습니다.
 */
{
  const http = await import('node:http')
  const sms = await import(`${BASE}sms.js`)
  const { createRelay } = await import(new URL('../../relay/sms-relay.mjs', import.meta.url).href)
  const says = (ok, good, bad) => { if (ok) console.log('  ' + good); else { console.log('  ✗ ' + bad); fails++ } }
  const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
  const close = (server) => new Promise((resolve) => server.close(resolve))

  // 가짜 솔라피 — 받은 것을 모아 두고 200 을 돌려줍니다
  const got = []
  const fake = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      got.push({ method: req.method, path: req.url, auth: req.headers.authorization || '', relaySecret: req.headers['x-relay-secret'], body })
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(req.url.endsWith('/detail') ? { failedMessageList: [{ to: '01046000002' }] } : { ok: true }))
    })
  })
  const fakePort = await listen(fake)

  const SECRET = 'relay-test-secret-0123456789abcdef-xyz'
  const lines = []
  const relay = createRelay({ secret: SECRET, upstream: `http://127.0.0.1:${fakePort}`, log: (l) => lines.push(l) })
  const relayPort = await listen(relay)
  const RELAY = `http://127.0.0.1:${relayPort}`
  const call = (path, { method = 'POST', secret, auth = 'HMAC-SHA256 x', body = '{}' } = {}) =>
    fetch(RELAY + path, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}), ...(secret ? { 'X-Relay-Secret': secret } : {}) }, ...(method === 'POST' ? { body } : {}) })

  let threw = false
  try { createRelay({ secret: 'short' }) } catch { threw = true }
  says(threw, '비밀값이 짧으면 중계 서버가 뜨지 않음', '짧은 비밀값으로도 떴습니다')

  says((await call('/health', { method: 'GET' })).status === 200, '살아 있는지는 비밀값 없이 답함', '/health 가 200 이 아닙니다')
  says((await call('/messages/v4/send')).status === 404 && got.length === 0, '비밀값이 없으면 404, 솔라피까지 안 감', '비밀값 없는 요청이 넘어갔습니다')
  says((await call('/messages/v4/send', { secret: SECRET + 'x' })).status === 404 && got.length === 0, '비밀값이 틀리면 404', '틀린 비밀값이 통했습니다')
  says((await call('/cash/v1/balance', { secret: SECRET, method: 'GET' })).status === 404 && got.length === 0, '문자 보내는 길이 아니면 비밀값이 맞아도 404', '다른 길이 넘어갔습니다')
  says((await call('/messages/v4/list', { secret: SECRET })).status === 404 && got.length === 0, '적어 둔 두 길 말고는 POST 도 404', '다른 POST 가 넘어갔습니다')
  says((await call('/messages/v4/send', { secret: SECRET, auth: '' })).status === 400 && got.length === 0, '서명이 없으면 400', '서명 없는 요청이 넘어갔습니다')

  // 진짜 전송 함수로 — 밴디 서버가 하는 그대로
  process.env.SOLAPI_API_KEY = 'test-key'; process.env.SOLAPI_API_SECRET = 'test-secret'; process.env.SOLAPI_SENDER = '01000000000'
  process.env.SMS_RELAY_URL = RELAY + '/'
  process.env.SMS_RELAY_SECRET = SECRET
  sms.setSmsTransport()

  says(sms.smsConfigured() === true, '중계 서버를 적어 두면 보낼 수 있는 상태', '설정이 안 된 것으로 봅니다')
  const one = await sms.sendSms('010-4600-0001', '[밴디] 중계 시험')
  const first = got[0]
  says(one === true && got.length === 1 && first.method === 'POST' && first.path === '/messages/v4/send', '한 통이 중계 서버를 거쳐 솔라피의 같은 길에 닿음', '안 닿았습니다: ' + JSON.stringify([one, got.map((g) => g.path)]))
  says(!!first && /^HMAC-SHA256 apiKey=test-key, date=.+, salt=[0-9a-f]{64}, signature=[0-9a-f]{64}$/.test(first.auth), '서명은 밴디 서버가 만든 것이 그대로 감', '서명이 달라졌습니다: ' + first?.auth)
  says(!!first && first.relaySecret === undefined, '중계 비밀값은 솔라피로 넘기지 않음', '비밀값이 솔라피까지 갔습니다')
  says(!!first && JSON.parse(first.body).message.to === '01046000001' && JSON.parse(first.body).message.text === '[밴디] 중계 시험', '번호와 내용이 그대로 감', '내용이 달라졌습니다: ' + first?.body)

  const many = await sms.sendSmsMany([{ to: '01046000002', text: '가' }, { to: '01046000003', text: '나' }])
  says(got.length === 2 && got[1].path === '/messages/v4/send-many/detail' && many.ok === true && many.sent === 1 && many.failedTo.join() === '01046000002', '여러 통도 거치고, 솔라피가 못 받은 번호가 돌아옴', '달라졌습니다: ' + JSON.stringify([many, got.map((g) => g.path)]))

  says(lines.length > 0 && lines.every((l) => !/010\d{8}|중계 시험|test-key|relay-test/.test(l)), '중계 서버 로그에 번호 · 내용 · 키가 없음', '로그에 남았습니다: ' + lines.join(' | '))

  console.log('  ── 잘못 적은 설정 ──')
  process.env.SMS_RELAY_SECRET = 'short'
  says(sms.smsConfigured() === false, '중계 비밀값이 짧으면 설정 안 된 것으로', '짧은 비밀값으로 보내려 합니다')
  process.env.SMS_RELAY_SECRET = SECRET
  process.env.SMS_RELAY_URL = 'http://relay.example.com'
  says(sms.smsConfigured() === false, 'https 가 아닌 주소는 쓰지 않음 (번호와 내용이 그대로 지나갑니다)', 'http 주소로 보내려 합니다')
  const before = got.length
  const skipped = await sms.sendSms('010-4600-0004', '안 나가야 함')
  says(skipped?.skipped === true && got.length === before, '그럴 때 솔라피를 바로 부르지도 않음', '나갔습니다: ' + JSON.stringify(skipped))
  process.env.SMS_RELAY_URL = 'https://relay.example.com/'
  says(sms.smsConfigured() === true && sms.smsRelay().base === 'https://relay.example.com', 'https 주소는 받고 끝의 / 는 뗌', 'https 주소를 못 읽습니다')

  console.log('  ── 중계 서버가 죽었을 때 ──')
  process.env.SMS_RELAY_URL = RELAY
  await close(relay)
  const down = await sms.sendSms('010-4600-0005', '중계가 죽음', { timeoutMs: 1500 })
  says(down === false, '중계 서버에 못 닿으면 던지지 않고 false', '달라졌습니다: ' + JSON.stringify(down))

  delete process.env.SMS_RELAY_URL; delete process.env.SMS_RELAY_SECRET
  delete process.env.SOLAPI_API_KEY; delete process.env.SOLAPI_API_SECRET; delete process.env.SOLAPI_SENDER
  await close(fake)
}


console.log('\n── 25. 입금 자동 확인 ──')
/**
 * 페이싱크가 「돈이 들어왔다」 고 알리면 예매를 자동으로 확인합니다
 * (autoDeposit.js). **시험은 페이싱크를 부르지 않습니다** — 부르는 함수를
 * 바꿔 끼워, 가짜 페이싱크가 주문을 들고 있게 합니다.
 *
 * 보는 것: 설정이 없으면 아무 일도 없다 · 예매하면 주문이 열린다 (이름 ·
 * 금액만 간다) · 알림을 받으면 다시 물어보고 확인한다 · 알림을 흉내 내도
 * 확인되지 않는다 · 금액이나 계좌가 다르면 확인하지 않는다 · 취소하거나
 * 손으로 확인하면 주문이 닫힌다.
 */
{
  const crypto = await import('node:crypto')
  const auto = await import(`${BASE}autoDeposit.js`)
  const sms = await import(`${BASE}sms.js`)
  const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
  const { resetRateLimit } = await import(`${BASE}rateLimit.js`)
  const adb = getAdminDb()
  const says = (ok, good, bad) => { if (ok) console.log('  ' + good); else { console.log('  ✗ ' + bad); fails++ } }
  const resDoc = async (id) => (await adb.collection('eventReservations').doc(id).get()).data() || {}

  // 가짜 페이싱크 — 주문과 입금을 들고 있습니다
  const invoices = new Map()
  const txs = new Map()
  const calls = []
  let seq = 0
  let down = false
  auto.setAutoDepositTransport(async (method, path, body) => {
    calls.push({ method, path, body })
    if (down) throw new Error('페이싱크가 답이 없음')
    if (method === 'POST' && path === '/v2/invoices') {
      const clash = [...invoices.values()].find((i) => i.status === 'PENDING' && i.customer.name === body.customer.name && i.amount === body.amount)
      if (clash) return { status: 409, json: { code: '220010', data: { invoiceId: clash.id } } }
      const id = 'ivc_test' + String(++seq).padStart(6, '0')
      const inv = { id, status: 'PENDING', customer: { ...body.customer }, amount: body.amount, paidAmount: null, amountDiff: null, matchedTransactionId: null, expiresAt: body.expiresAt, metadata: body.metadata }
      invoices.set(id, inv)
      return { status: 200, json: { code: '10001', data: inv } }
    }
    const one = path.match(/^\/v2\/invoices\/([^/]+)(\/cancel)?$/)
    if (one) {
      const inv = invoices.get(one[1])
      if (!inv) return { status: 404, json: { code: '20014' } }
      if (method === 'GET') return { status: 200, json: { code: '10001', data: inv } }
      if (inv.status !== 'PENDING') return { status: 409, json: { code: '220011' } }
      if (one[2]) { inv.status = 'CANCELED'; return { status: 200, json: { code: '10001', data: inv } } }
      if (method === 'PATCH') { inv.amount = body.amount; inv.customer.name = body.customer.name; return { status: 200, json: { code: '10001', data: inv } } }
    }
    const tx = path.match(/^\/v2\/transactions\/([^/]+)$/)
    if (tx && method === 'GET') {
      return txs.has(tx[1]) ? { status: 200, json: { code: '10001', data: txs.get(tx[1]) } } : { status: 404, json: { code: '20013' } }
    }
    return { status: 404, json: null }
  })
  /** 돈이 들어온 것으로 칩니다 — 가짜 페이싱크의 주문을 결제 완료로 */
  const deposit = (invoiceId, { amount, account = '110-222-333444' } = {}) => {
    const inv = invoices.get(invoiceId)
    const id = 'trx_test' + String(++seq).padStart(6, '0')
    txs.set(id, { id, bankAccount: { id: 'bac_x', number: account }, depositorName: inv.customer.name, amount: amount ?? inv.amount })
    Object.assign(inv, { status: 'PAID', paidAmount: amount ?? inv.amount, matchedTransactionId: id })
  }

  const SECRET = 'whsec_' + Buffer.from('paysync-test-signing-key-0123456789').toString('base64')
  const on = () => { process.env.PAYSYNC_API_KEY = 'sk_live_test'; process.env.PAYSYNC_WEBHOOK_SECRET = SECRET; process.env.PAYSYNC_ACCOUNTS = '110-222-333444, 999-00-112233' }
  const off = () => { delete process.env.PAYSYNC_API_KEY; delete process.env.PAYSYNC_WEBHOOK_SECRET; delete process.env.PAYSYNC_ACCOUNTS }
  const sign = (id, ts, raw, secret = SECRET) =>
    'v1,' + crypto.createHmac('sha256', Buffer.from(secret.replace('whsec_', ''), 'base64')).update(`${id}.${ts}.${raw}`).digest('base64')
  /** 페이싱크가 보내는 것처럼 — 서명한 원래 바이트로 */
  const hook = async (type, invoiceId, { badSig = false, oldTs = false, parsedOnly = false, unsigned = false } = {}) => {
    const raw = JSON.stringify({ id: 'evt_' + ++seq, type, timestamp: new Date().toISOString(), data: { id: invoiceId, status: 'PAID' } }, null, 2)
    const ts = String(Math.floor(Date.now() / 1000) - (oldTs ? 3600 : 0))
    const id = 'whm_' + seq
    const req = {
      method: 'POST',
      headers: unsigned ? {} : { 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': badSig ? sign(id, ts, raw + ' ') : sign(id, ts, raw) },
      ...(parsedOnly ? { body: JSON.parse(raw) } : { rawBody: raw, body: JSON.parse(raw) }),
    }
    let out = {}
    const res = { status(c) { out.status = c; return res }, json(d) { out.data = d; return res } }
    await auto.handleAutoDepositWebhook(req, res)
    return out
  }
  const freshLimit = () => resetRateLimit('club-event-reserve', 'unknown')

  // 문자는 이 묶음에서 안 봅니다. 나가려 해도 설정이 없어 안 나갑니다
  sms.setSmsTransport(async () => true)
  check('계좌를 적어 두고', await call(tokenA, 'bank-save', { clubId, name: '시험은행', account: '110-222-333444', holder: '노을' }), 200)
  const show = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '자동 확인 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', price: 7000 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: show, stage: 'selling' })
  await freshLimit()

  console.log('  ── 설정이 없으면 ──')
  off()
  const plain = await callEv(null, 'reserve', { eventId: show, name: '설정없음', phone: '01047000001' })
  says(plain.status === 200 && calls.length === 0 && plain.data.reservation.autoPay === '', '예매는 되고 페이싱크는 부르지 않음', '달라졌습니다: ' + JSON.stringify([plain.status, calls.length, plain.data.reservation?.autoPay]))
  says((await hook('invoice.paid', 'ivc_test000000')).data?.skipped === 'not_configured', '알림이 와도 200 으로 넘김', '설정 없이 알림을 처리했습니다')
  says(auto.autoDepositConfigured() === false, '키 셋이 다 있어야 켜짐', '설정이 없는데 켜졌습니다')

  console.log('  ── 예매하면 주문이 열린다 ──')
  on()
  const r1 = await callEv(null, 'reserve', { eventId: show, name: '김 자동', phone: '010-4700-0002', headcount: 2 })
  const id1 = r1.data.reservation?.id
  const d1 = await resDoc(id1)
  const made = calls.find((c) => c.method === 'POST' && c.path === '/v2/invoices')
  says(r1.status === 200 && r1.data.reservation.autoPay === 'pending' && d1.autoPayState === 'pending' && /^ivc_/.test(d1.autoPayInvoiceId), '주문이 열리고 예매에 적힘', '안 열렸습니다: ' + JSON.stringify([r1.data.reservation?.autoPay, d1.autoPayState]))
  says(made?.body.customer.name === '김자동' && made.body.amount === 14000 && made.body.sendGuideEmail === false, '이름은 빈칸 없이, 금액은 7,000원 × 2매', '보낸 것이 다릅니다: ' + JSON.stringify(made?.body))
  says(!JSON.stringify(made?.body).includes('4700') && Object.keys(made.body.customer).join() === 'name', '전화번호는 보내지 않음', '전화번호가 나갔습니다: ' + JSON.stringify(made?.body))
  says(made.body.expiresAt > Date.now() / 1000 + 9 * 86400 && made.body.expiresAt < Date.now() / 1000 + 11 * 86400, '공연 다음 날까지 열어 둠', '기한이 다릅니다: ' + made.body.expiresAt)

  const more = await callEv(null, 'reserve', { eventId: show, name: '김 자동', phone: '01047000002', headcount: 3 })
  says(more.status === 200 && invoices.get(d1.autoPayInvoiceId).amount === 21000 && (await resDoc(id1)).autoPayAmount === 21000 && invoices.size === 1, '매수를 고치면 같은 주문의 금액을 고침', '금액이 안 바뀌었습니다: ' + invoices.get(d1.autoPayInvoiceId).amount)

  console.log('  ── 알림을 받으면 ──')
  const early = await hook('invoice.paid', d1.autoPayInvoiceId)
  says(early.status === 200 && early.data.settled === false && (await resDoc(id1)).payState === 'waiting', '알림이 와도 페이싱크에 물어 보니 아직이면 확인하지 않음', '돈이 안 들어왔는데 확인됐습니다: ' + JSON.stringify(early))
  deposit(d1.autoPayInvoiceId)
  says((await hook('invoice.paid', d1.autoPayInvoiceId, { badSig: true })).status === 401 && (await resDoc(id1)).payState === 'waiting', '서명이 틀리면 401', '틀린 서명이 통했습니다')
  says((await hook('invoice.paid', d1.autoPayInvoiceId, { oldTs: true })).status === 401, '한 시간 전 서명은 받지 않음', '오래된 서명이 통했습니다')
  says((await hook('invoice.paid', d1.autoPayInvoiceId, { unsigned: true })).status === 401, '서명이 없으면 401', '서명 없이 통했습니다')
  const paid = await hook('invoice.paid', d1.autoPayInvoiceId)
  const after = await resDoc(id1)
  says(paid.status === 200 && paid.data.settled === true && after.payState === 'confirmed' && after.paidBy === 'auto' && after.autoPayState === 'paid' && after.paidAt, '돈이 들어오고 서명이 맞으면 확인됨', '확인되지 않았습니다: ' + JSON.stringify([paid, after.payState, after.paidBy]))
  const seen = (await callEv(tokenA, 'club-reservations', { clubId })).data.reservations.find((r) => r.id === id1)
  says(seen?.payState === 'confirmed' && seen.paidBy === 'auto' && seen.autoPay === 'paid', '운영진 명단에 「자동으로 확인됨」 으로', '명단이 다릅니다: ' + JSON.stringify([seen?.payState, seen?.paidBy, seen?.autoPay]))
  const again = await hook('invoice.paid', d1.autoPayInvoiceId)
  says(again.status === 200 && again.data.settled === false, '같은 알림이 또 와도 그대로', '두 번 처리했습니다: ' + JSON.stringify(again))
  says((await hook('invoice.paid', 'ivc_unknown000001')).data?.ignored === true, '우리가 연 주문이 아니면 넘김', '모르는 주문을 처리했습니다')
  says((await hook('transaction.created', d1.autoPayInvoiceId)).data?.ignored === true, '다른 종류의 알림은 넘김', '다른 알림을 처리했습니다')

  console.log('  ── 몸통의 원래 바이트를 못 얻을 때 ──')
  const r2 = await callEv(null, 'reserve', { eventId: show, name: '이바이트', phone: '01047000003' })
  const id2 = r2.data.reservation.id
  const inv2 = (await resDoc(id2)).autoPayInvoiceId
  const fake = await hook('invoice.paid', inv2, { parsedOnly: true })
  says(fake.status === 200 && fake.data.settled === false && (await resDoc(id2)).payState === 'waiting', '알림을 흉내 내도, 페이싱크가 아직이라 하면 확인되지 않음', '흉내 낸 알림으로 확인됐습니다: ' + JSON.stringify(fake))
  deposit(inv2)
  const real = await hook('invoice.paid', inv2, { parsedOnly: true })
  says(real.data.settled === true && (await resDoc(id2)).payState === 'confirmed', '정말 들어온 돈이면 확인됨 (페이싱크에 물어본 답으로)', '확인되지 않았습니다: ' + JSON.stringify(real))

  console.log('  ── 맞지 않는 돈 ──')
  const r3 = await callEv(null, 'reserve', { eventId: show, name: '박금액', phone: '01047000004' })
  const id3 = r3.data.reservation.id
  const inv3 = (await resDoc(id3)).autoPayInvoiceId
  deposit(inv3, { amount: 5000 })
  const short = await hook('invoice.paid', inv3)
  says(short.data.reason === 'amount_mismatch' && (await resDoc(id3)).payState === 'waiting' && (await resDoc(id3)).autoPayState === 'amount_mismatch', '금액이 다르면 확인하지 않음', '다른 금액으로 확인됐습니다: ' + JSON.stringify(short))

  const r4 = await callEv(null, 'reserve', { eventId: show, name: '최계좌', phone: '01047000005' })
  const id4 = r4.data.reservation.id
  const inv4 = (await resDoc(id4)).autoPayInvoiceId
  deposit(inv4, { account: '999-00-112233' })
  const other = await hook('invoice.paid', inv4)
  says(other.data.reason === 'wrong_account' && (await resDoc(id4)).payState === 'waiting', '다른 동아리 계좌로 들어온 돈으로는 확인하지 않음', '남의 계좌 입금으로 확인됐습니다: ' + JSON.stringify(other))

  console.log('  ── 같은 이름 · 같은 금액 ──')
  const twinA = await callEv(null, 'reserve', { eventId: show, name: '정쌍둥이', phone: '01047000006' })
  const twinB = await callEv(null, 'reserve', { eventId: show, name: '정쌍둥이', phone: '01047000007' })
  says(twinA.data.reservation.autoPay === 'pending' && twinB.status === 200 && twinB.data.reservation.autoPay === 'conflict', '둘째는 예매는 되고 자동 확인만 빠짐 (운영진이 확인)', '달라졌습니다: ' + JSON.stringify([twinA.data.reservation?.autoPay, twinB.status, twinB.data.reservation?.autoPay]))
  await freshLimit()

  console.log('  ── 취소 · 손으로 확인 ──')
  const invA = (await resDoc(twinA.data.reservation.id)).autoPayInvoiceId
  check('예매자가 취소', await callEv(null, 'cancel', { eventId: show, name: '정쌍둥이', phone: '01047000006' }), 200)
  says(invoices.get(invA).status === 'CANCELED' && (await resDoc(twinA.data.reservation.id)).autoPayState === 'closed', '취소하면 주문도 닫힘', '주문이 열린 채입니다: ' + invoices.get(invA).status)
  Object.assign(invoices.get(invA), { status: 'PAID', paidAmount: 7000 })
  const late = await hook('invoice.paid', invA)
  says(late.data.settled === false && (await resDoc(twinA.data.reservation.id)).payState === 'cancelled', '취소한 예매는 뒤늦은 입금으로 되살아나지 않음', '취소한 예매가 확인됐습니다: ' + JSON.stringify(late))

  const r5 = await callEv(null, 'reserve', { eventId: show, name: '한수동', phone: '01047000008' })
  const id5 = r5.data.reservation.id
  const inv5 = (await resDoc(id5)).autoPayInvoiceId
  check('운영진이 손으로 확인', await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: id5 }), 200)
  says(invoices.get(inv5).status === 'CANCELED' && (await resDoc(id5)).paidBy === 'manager', '손으로 확인하면 주문을 닫음', '주문이 열린 채입니다: ' + invoices.get(inv5).status)
  check('확인을 물리면', await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: id5, paid: false }), 200)
  const reopened = await resDoc(id5)
  says(reopened.autoPayState === 'pending' && reopened.autoPayInvoiceId !== inv5 && invoices.get(reopened.autoPayInvoiceId)?.status === 'PENDING', '새 주문을 열어 다시 기다림', '다시 열리지 않았습니다: ' + JSON.stringify([reopened.autoPayState, reopened.autoPayInvoiceId]))

  console.log('  ── 매칭을 풀면 ──')
  Object.assign(invoices.get(d1.autoPayInvoiceId), { status: 'PENDING', paidAmount: null, matchedTransactionId: null })
  const undone = await hook('invoice.reopened', d1.autoPayInvoiceId)
  says(undone.data.reopened === true && (await resDoc(id1)).payState === 'reported' && (await resDoc(id1)).paidBy == null, '자동으로 확인했던 예매를 「확인 필요」 로 돌려놓음', '그대로입니다: ' + JSON.stringify(undone))

  console.log('  ── 자동 확인을 못 쓰는 예매 ──')
  await freshLimit()
  const longName = await callEv(null, 'reserve', { eventId: show, name: '이름이열여섯글자를넘는아주긴사람이름', phone: '01047000009' })
  says(longName.status === 200 && longName.data.reservation.autoPay === 'name_unfit', '이름이 16자를 넘으면 예매는 되고 자동 확인만 빠짐', '달라졌습니다: ' + JSON.stringify([longName.status, longName.data.reservation?.autoPay]))
  const freeShow = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '무료 자동 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 100 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: freeShow, stage: 'selling' })
  const before = invoices.size
  const free = await callEv(null, 'reserve', { eventId: freeShow, name: '무료자동', phone: '01047000010' })
  says(free.status === 200 && free.data.reservation.autoPay === '' && invoices.size === before, '무료 공연은 주문을 열지 않음', '무료인데 주문을 열었습니다')
  process.env.PAYSYNC_ACCOUNTS = '999-00-112233'
  const unlinked = await callEv(null, 'reserve', { eventId: show, name: '계좌미연결', phone: '01047000011' })
  says(unlinked.status === 200 && unlinked.data.reservation.autoPay === '' && invoices.size === before, '페이싱크에 연결하지 않은 계좌의 공연도 열지 않음', '연결 안 된 계좌인데 열었습니다')
  on()
  down = true
  const offline = await callEv(null, 'reserve', { eventId: show, name: '답없음', phone: '01047000012' })
  says(offline.status === 200 && offline.data.reservation.autoPay === 'failed', '페이싱크가 답이 없어도 예매는 됨', '예매가 막혔습니다: ' + JSON.stringify([offline.status, offline.data?.error]))
  const reId = (await resDoc(id5)).autoPayInvoiceId
  deposit(reId)
  says((await hook('invoice.paid', reId)).status === 503 && (await resDoc(id5)).payState === 'reported', '물어볼 수 없으면 503 — 페이싱크가 다시 보냄', '확인 없이 넘어갔습니다')
  down = false
  says((await hook('invoice.paid', reId)).data.settled === true && (await resDoc(id5)).payState === 'confirmed', '다시 온 알림으로 확인됨', '다시 와도 확인되지 않았습니다')

  says(auto.depositorName(' 홍 길 동 ') === '홍길동' && auto.depositorName('') === '' && auto.depositorName('가'.repeat(17)) === '', '입금자명은 빈칸 없이 1~16자', '입금자명 규칙이 다릅니다')

  off()
  auto.setAutoDepositTransport()
  sms.setSmsTransport()
  await freshLimit()
}


console.log('\n── 26. 은행 글로 입금 맞추기 ──')
/**
 * 유료 서비스 없이 입금을 맞추는 두 길 (depositText.js · depositNotes.js).
 *
 *   붙여 넣기   은행 앱의 입금 내역을 붙이면 이름 · 금액이 맞는 예매를 찾는다
 *   알림 전달   운영진 폰이 넘겨준 입금 알림 한 통으로 예매를 확인한다
 *
 * 보는 것: 옆 사람의 입금이 내 것으로 맞춰지지 않는다 · 잔액과 나간 돈은
 * 금액으로 치지 않는다 · 이름과 금액이 같은 예매가 둘이면 확인하지 않는다 ·
 * 열쇠가 틀리면 아무 일도 없다 · 같은 알림은 한 번만 센다 · 알림 글은 남기지
 * 않는다.
 */
{
  const text = await import(`${BASE}depositText.js`)
  const notes = await import(`${BASE}depositNotes.js`)
  const sms = await import(`${BASE}sms.js`)
  const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
  const { resetRateLimit } = await import(`${BASE}rateLimit.js`)
  const adb = getAdminDb()
  const says = (ok, good, bad) => { if (ok) console.log('  ' + good); else { console.log('  ✗ ' + bad); fails++ } }
  const resDoc = async (id) => (await adb.collection('eventReservations').doc(id).get()).data() || {}
  const ids = (list) => list.map((x) => x.id).sort().join(',')

  console.log('  ── 붙여 넣기 ──')
  const wants = [
    { id: 'a', name: '홍길동', amount: 5000 },
    { id: 'b', name: '김민', amount: 10000 },
    { id: 'c', name: '이 영희', amount: 5000 },
    { id: 'd', name: '박철수', amount: 5000 },
    { id: 'e', name: '박철수', amount: 5000 },
    { id: 'f', name: '최지우', amount: 5000 },
    { id: 'g', name: '한소리', amount: 7000 },
    { id: 'h', name: '우', amount: 5000 },
    { id: 'i', name: '무료손님', amount: 0 },
  ]
  const paste = [
    '12.12 21:03', '홍길동', '+5,000원', '잔액 105,000원', '',
    '12.12 20:11', '김민수', '+10,000원', '잔액 100,000원', '',
    '12.11 이영희 5000 잔액 90,000',
    '12.11 박철수 5,000원',
    '12.10 최지우님 5,500원 잔액 5,000원',
    '12.10 홍길동 출금 5,000원', '',
    '+7,000원', '한소리', '잔액 7,000원', '',
    '무료손님 0원', '우 5,000원',
  ].join('\n')
  const got = text.matchPaste(paste, wants)
  says(ids(got.matches) === 'a,c,g', '이름과 금액이 같이 나온 예매를 찾음 (여러 줄 · 한 줄 · 금액이 먼저인 모양)', `찾은 것이 다릅니다: ${ids(got.matches)}`)
  says(!got.matches.some((m) => m.id === 'b'), '「김민」 이 「김민수」 의 입금에 걸리지 않음', '이름의 앞머리만 같은 입금이 맞춰졌습니다')
  says(ids(got.unclear) === 'd,e', '이름과 금액이 같은 예매가 둘이면 가리지 않고 따로 보여 줌', `둘 중 하나가 확인 쪽으로 갔습니다: ${ids(got.unclear)} / ${ids(got.matches)}`)
  says(got.differs.length === 1 && got.differs[0].id === 'f' && got.differs[0].seen === 5500, '금액이 다르면 본 금액과 함께 따로 보여 줌 (옆줄의 5,000원 · 잔액 5,000원에 안 걸림)', `금액이 다른 입금: ${JSON.stringify(got.differs)}`)
  says(!got.matches.some((m) => m.id === 'h' || m.id === 'i'), '한 글자 이름과 0원 예매는 맞추지 않음', '맞추면 안 되는 예매가 맞춰졌습니다')
  says(text.matchPaste('홍길동 출금 5,000원\n-5,000원 홍길동', wants).matches.length === 0, '나간 돈은 입금으로 치지 않음', '출금이 입금으로 맞춰졌습니다')
  says(text.matchPaste('302-1234-5000-11 홍길동 12/12 21:03 잔액 5,000', wants).matches.length === 0, '계좌번호 토막과 잔액은 금액으로 치지 않음', '계좌번호나 잔액이 금액으로 맞춰졌습니다')
  says(text.matchPaste('', wants).matches.length === 0 && text.matchPaste('아무 글', []).matches.length === 0, '빈 글 · 기다리는 예매가 없을 때는 아무것도 없음', '빈 입력에서 무언가 나왔습니다')

  console.log('  ── 알림 한 통 ──')
  const note = (t) => text.matchNote(t, wants)
  says(note('[Web발신] 농협 입금5,000원 12/12 21:03 302-****-5000-11 홍길동 잔액105,000원').id === 'a', '입금 알림에서 예매 하나를 찾음', '찾지 못했습니다')
  says(note('농협 출금5,000원 홍길동 잔액1,000원').kind === 'not_deposit' && note('(광고) 홍길동님 5,000원 쿠폰').kind === 'not_deposit', '출금 알림과 광고는 보지 않음', '입금이 아닌 글을 봤습니다')
  says(note('입금 5,000원 박철수').kind === 'ambiguous', '이름과 금액이 같은 예매가 둘이면 고르지 않음', '둘 중 하나를 골랐습니다')
  says(note('최지우님이 5,500원을 보냈어요').kind === 'amount_differs' && note('최지우님이 5,500원을 보냈어요').seen === 5500, '금액이 다르면 다르다고 함', '금액이 다른데 넘어갔습니다')
  says(note('입금 10,000원 김민수 잔액 10,000원').kind === 'no_match' && note('입금 7,000원 모르는사람 잔액 5,000원').kind === 'no_match', '모르는 사람의 입금은 맞추지 않음 (잔액이 예매 금액과 같아도)', '모르는 입금이 맞춰졌습니다')

  console.log('  ── 알림 전달 주소 ──')
  sms.setSmsTransport(async () => true)
  const freshLimit = () => resetRateLimit('club-event-reserve', 'unknown')
  const show = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '알림 전달 시험', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', price: 6000, capacity: 50 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: show, stage: 'selling' })
  await freshLimit()
  const book = async (name, phone, headcount = 1) => { await freshLimit(); return (await callEv(null, 'reserve', { eventId: show, name, phone, headcount })).data.reservation.id }
  const r1 = await book('전달하나', '01048000001')
  const r2 = await book('전달둘', '01048000002', 2)
  const r3 = await book('쌍둥이', '01048000003')
  const r4 = await book('쌍둥이', '01048000004')
  const r5 = await book('덜낸이', '01048000005')

  /** 전달 앱이 보내는 것처럼 */
  const send = async (key, body, method = 'POST') => {
    let out = {}
    const res = { status(c) { out.status = c; return res }, json(d) { out.data = d; return res } }
    await notes.handleDepositNoteRequest({ method, query: key === null ? {} : { k: key }, headers: {}, body }, res)
    return out
  }

  check('부원은 주소를 못 만듦', await callEv(tokenB, 'club-deposit-hook', { clubId, op: 'create' }), 403)
  const none = await callEv(tokenA, 'club-deposit-hook', { clubId })
  says(none.status === 200 && none.data.hook.active === false, '만들기 전에는 꺼져 있음', `처음 상태: ${JSON.stringify(none.data)}`)
  const made = await callEv(tokenA, 'club-deposit-hook', { clubId, op: 'create' })
  const key = made.data.key
  says(made.status === 200 && typeof key === 'string' && key.length >= 30 && made.data.hook.active === true, '운영진이 주소를 만들면 열쇠가 한 번 나옴', `만들기: ${made.status}`)
  const clubDoc = async () => (await adb.collection('clubs').doc(clubId).get()).data() || {}
  says(!JSON.stringify(await clubDoc()).includes(key) && (await callEv(tokenA, 'club-deposit-hook', { clubId })).data.key === undefined, '열쇠는 서버에 그대로 남지 않고, 다시 물어도 안 나옴', '열쇠가 남거나 다시 나왔습니다')

  says((await send(null, { text: '입금 6,000원 전달하나' })).status === 404 && (await send('x'.repeat(32), { text: '입금 6,000원 전달하나' })).status === 404 && (await resDoc(r1)).payState !== 'confirmed', '열쇠가 없거나 틀리면 아무 일도 없음', '틀린 열쇠로 확인됐습니다')
  says((await send(key, null, 'GET')).data.ready === true, '주소가 살아 있는지 열어 볼 수 있음', '살아 있는 주소가 답하지 않습니다')
  says((await send(key, {})).status === 400, '글이 없으면 받지 않음', '빈 몸통을 받았습니다')

  const ok1 = await send(key, { title: 'NH농협', text: '입금6,000원 12/12 21:03 302-****-1234-56 전달하나 잔액106,000원' })
  says(ok1.data.result === 'confirmed' && (await resDoc(r1)).payState === 'confirmed' && (await resDoc(r1)).paidBy === 'auto', '입금 알림으로 예매가 확인됨 (JSON 몸통)', `확인되지 않았습니다: ${JSON.stringify(ok1.data)}`)
  const list = (await callEv(tokenA, 'club-reservations', { clubId })).data.reservations.find((r) => r.id === r1)
  says(list.payState === 'confirmed' && list.paidBy === 'auto', '운영진 명단에 「자동 확인」 으로 나옴', '명단에 반영되지 않았습니다')
  const ok2 = await send(key, '[Web발신] 입금 12,000원 전달둘 잔액 118,000원')
  says(ok2.data.result === 'confirmed' && (await resDoc(r2)).payState === 'confirmed', '두 장 값도 맞춤 (글자 몸통)', `두 장 예매: ${JSON.stringify(ok2.data)}`)
  says((await send(key, { text: '출금 6,000원 덜낸이' })).data.result === 'not_deposit' && (await resDoc(r5)).payState !== 'confirmed', '출금 알림으로는 확인되지 않음', '출금 알림으로 확인됐습니다')
  const twin = await send(key, { text: '입금 6,000원 쌍둥이 잔액 124,000원' })
  says(twin.data.result === 'ambiguous' && (await resDoc(r3)).payState !== 'confirmed' && (await resDoc(r4)).payState !== 'confirmed' && (await resDoc(r3)).autoPayState === 'conflict', '이름과 금액이 같은 예매가 둘이면 확인하지 않고 까닭을 적음', `쌍둥이 예매: ${JSON.stringify(twin.data)}`)
  const less = await send(key, { text: '입금 5,000원 덜낸이 잔액 129,000원' })
  says(less.data.result === 'amount_differs' && (await resDoc(r5)).payState !== 'confirmed' && (await resDoc(r5)).autoPayState === 'amount_mismatch', '금액이 다르면 확인하지 않고 까닭을 적음', `덜 낸 예매: ${JSON.stringify(less.data)}`)

  // 같은 알림이 다시 옵니다 — 그 사이에 이름과 금액이 같은 다음 예매가 생겼어도
  check('확인을 취소해 두고', await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: r1, paid: false }), 200)
  const again = await send(key, { title: 'NH농협', text: '입금6,000원 12/12 21:03 302-****-1234-56 전달하나 잔액106,000원' })
  says(again.data.result === 'duplicate' && (await resDoc(r1)).payState !== 'confirmed', '같은 알림은 한 번만 셈', `다시 온 알림: ${JSON.stringify(again.data)}`)

  const after = (await callEv(tokenA, 'club-deposit-hook', { clubId })).data.hook
  says(after.lastResult === 'duplicate' && typeof after.lastAt === 'number', '마지막으로 받은 알림이 언제 · 어떻게 됐는지 남음', `남은 것: ${JSON.stringify(after)}`)
  const dump = JSON.stringify(await clubDoc()) + JSON.stringify(await resDoc(r1)) + JSON.stringify(await resDoc(r5))
  says(!dump.includes('잔액') && !dump.includes('302-'), '알림 글은 어디에도 남지 않음', '알림 글이 저장됐습니다')

  const remade = await callEv(tokenA, 'club-deposit-hook', { clubId, op: 'create' })
  says((await send(key, { text: '입금 6,000원 덜낸이' })).status === 404 && remade.data.key !== key, '주소를 다시 만들면 옛 열쇠는 죽음', '옛 열쇠가 살아 있습니다')
  check('끄면', await callEv(tokenA, 'club-deposit-hook', { clubId, op: 'revoke' }), 200)
  says((await send(remade.data.key, { text: '입금 6,000원 덜낸이' })).status === 404 && (await callEv(tokenA, 'club-deposit-hook', { clubId })).data.hook.active === false, '끄면 아무 열쇠도 듣지 않음', '끈 뒤에도 받았습니다')

  sms.setSmsTransport()
  await freshLimit()
}


console.log('\n── 27. 함께 여는 동아리 (연합 공연) ──')
/**
 * 공연에 함께 여는 동아리를 올립니다 (clubEventsApi.js 의 coHostsFrom).
 *
 * 보는 것: 등록된 동아리의 이름은 서버가 적는다 · 없는 동아리 id 는 버린다 ·
 * 우리 동아리와 같은 이름은 두 번 안 올라간다 · 안 보내면 그대로 둔다 ·
 * 이름이 올라갔다고 그 동아리가 공연을 고칠 수 있게 되지는 않는다 · 그 동아리의
 * 공연 목록에 서지 않는다.
 */
{
  const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
  const adb = getAdminDb()
  const says = (ok, good, bad) => { if (ok) console.log('  ' + good); else { console.log('  ✗ ' + bad); fails++ } }
  const otherName = (await adb.collection('clubs').doc(otherClub).get()).data()?.name || ''
  const base = { clubId, title: '연합 공연 시험', startsAt: Date.now() + 20 * 86400000, venueName: '소극장', price: 5000 }

  const made27 = await callEv(tokenA, 'club-upsert-event', {
    ...base,
    coHosts: [
      { clubId: otherClub, clubName: '가짜 이름' },
      { clubName: '밴디에 없는 동아리' },
      { clubId },
      { clubId: 'no-such-club', clubName: '없는 곳' },
      { clubName: '밴디에  없는 동아리' },
      { clubName: '' },
    ],
  })
  check('함께 여는 동아리와 같이 공연 만들기', made27, 200)
  const ev = made27.data.event
  says(ev.coHosts.length === 2, '등록된 곳 하나 · 이름만 적은 곳 하나가 올라감 (우리 동아리 · 없는 id · 같은 이름 · 빈 이름은 빠짐)', `올라간 것이 다릅니다: ${JSON.stringify(ev.coHosts)}`)
  says(ev.coHosts[0]?.clubId === otherClub && ev.coHosts[0]?.clubName === otherName && otherName !== '', '등록된 동아리의 이름은 서버가 적음 (보낸 이름을 안 믿음)', `이름이 다릅니다: ${JSON.stringify(ev.coHosts[0])} / ${otherName}`)
  says(ev.coHosts[1]?.clubId === '' && ev.coHosts[1]?.clubName === '밴디에 없는 동아리', '밴디에 없는 동아리는 이름만', `모양이 다릅니다: ${JSON.stringify(ev.coHosts[1])}`)
  says(ev.clubId === clubId, '공연의 주인은 만든 동아리 그대로', '주인이 바뀌었습니다')

  const got = await callEv(null, 'get', { eventId: ev.id })
  says(got.status === 404 || (got.data.event?.coHosts || []).length === 2, '초안은 남에게 안 보이거나, 보이면 같은 목록', '읽은 값이 다릅니다')

  const kept = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: ev.id, title: '연합 공연 시험 (고침)' })
  says(kept.data.event.coHosts.length === 2 && kept.data.event.title === '연합 공연 시험 (고침)', '안 보내고 고치면 그대로 남음', `지워졌습니다: ${JSON.stringify(kept.data.event.coHosts)}`)

  check('이름이 올라간 동아리의 운영진은 못 고침', await callEv(tokenD, 'club-upsert-event', { clubId: otherClub, eventId: ev.id, title: '가로챈 연합 공연', startsAt: base.startsAt }), 403)
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: ev.id, stage: 'selling' })
  const theirs = await callEv(null, 'list', { clubId: otherClub, includePast: true })
  says(!(theirs.data.events || []).some((e) => e.id === ev.id), '이름이 올라간 동아리의 공연 목록에는 서지 않음', '남의 공연 목록에 섰습니다')
  const open = await callEv(null, 'get', { eventId: ev.id })
  says((open.data.event?.coHosts || []).map((c) => c.clubName).join('|') === `${otherName}|밴디에 없는 동아리`, '예매를 열면 관객에게도 같이 보임', `관객이 본 값: ${JSON.stringify(open.data.event?.coHosts)}`)

  const many = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: ev.id, coHosts: Array.from({ length: 12 }, (_, i) => ({ clubName: `연합 ${i + 1}` })) })
  says(many.data.event.coHosts.length === 8, '여덟 곳까지만', `${many.data.event.coHosts.length}곳이 올라갔습니다`)
  const none = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: ev.id, coHosts: [] })
  says(none.data.event.coHosts.length === 0, '빈 목록을 보내면 비워짐', '안 비워졌습니다')
  await callEv(tokenA, 'club-delete-event', { clubId, eventId: ev.id })
}


console.log('\n── 굿즈 · 음료 · 앵콜 곡 투표 ──')
/**
 * 무엇을 파는지는 동아리가 공연마다 적습니다. 앵콜 곡은 입장한 사람만 고릅니다.
 */
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  const mineImg = `https://${storageHost()}/storage/v1/object/public/bandy/posters/${clubFolder(clubId)}/tee.jpg`
  const theirImg = `https://${storageHost()}/storage/v1/object/public/bandy/posters/${clubFolder(otherClub)}/tee.jpg`
  const base = { clubId, title: '굿즈 시험', startsAt: Date.now() + 15 * 86400000, venueName: '소극장', capacity: 100 }

  const made = check('만들 때 같이 적기', await callEv(tokenA, 'club-upsert-event', {
    ...base,
    shop: [
      { kind: 'goods', name: '티셔츠', price: 15000, stock: 30, image: mineImg },
      { kind: 'drink', name: '생맥주', price: 5000 },
      { kind: 'goods', name: '', price: 100 },
      { kind: '해킹', name: '남의 그림', price: -5, stock: 'abc', image: theirImg },
    ],
  }), 200)
  const xId = made.data.event.id
  const shop = made.data.event.shop || []
  says(shop.length === 3, '이름 없는 줄은 버림', `${shop.length}줄이 남았습니다`)
  says(shop[0].kind === 'goods' && shop[0].price === 15000 && shop[0].stock === 30 && shop[0].image === mineImg, '굿즈 — 그림 · 가격 · 수량이 그대로', '굿즈가 다릅니다: ' + JSON.stringify(shop[0]))
  says(shop[1].kind === 'drink' && shop[1].stock === null && shop[1].image === '', '음료 — 수량을 안 적으면 비어 있음', '음료가 다릅니다: ' + JSON.stringify(shop[1]))
  says(shop[2].kind === 'goods' && shop[2].price === 0 && shop[2].image === '', '남의 동아리 그림 · 이상한 값은 안 받음', '걸러지지 않았습니다: ' + JSON.stringify(shop[2]))

  const kept = await callEv(tokenA, 'club-upsert-event', { ...base, eventId: xId, title: '굿즈 시험 (고침)' })
  says((kept.data.event.shop || []).length === 3, '안 보내고 공연을 고치면 그대로', '공연을 고쳤더니 굿즈가 지워졌습니다')

  check('부원은 못 고침', await callEv(tokenC, 'club-set-extras', { clubId, eventId: xId, shop: [] }), 403)
  check('남의 공연은 못 고침', await callEv(tokenD, 'club-set-extras', { clubId: otherClub, eventId: xId, shop: [] }), 403)
  check('보낸 것이 없으면', await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId }), 400)
  const two = check('목록 고치기', await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, shop: [{ id: shop[1].id, kind: 'drink', name: '생맥주', price: 6000, stock: 0 }] }), 200)
  says(two.data.event.shop.length === 1 && two.data.event.shop[0].id === shop[1].id && two.data.event.shop[0].stock === 0, '고친 목록이 남고, 0 은 0 으로', '목록이 다릅니다: ' + JSON.stringify(two.data.event.shop))

  // 후보는 셋리스트입니다. 곡이 하나뿐이면 켤 수 없습니다
  await callEv(tokenA, 'club-upsert-event', { ...base, eventId: xId, title: '굿즈 시험 (고침)', setlist: '1부\n여름의 끝' })
  check('셋리스트에 곡이 하나면 못 켬', await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: true } }), 400)
  await callEv(tokenA, 'club-upsert-event', { ...base, eventId: xId, title: '굿즈 시험 (고침)', setlist: '1부\n1. 여름의 끝\n2. 밤의 노원\n앵콜\n여름의 끝\n ' })
  await callEv(tokenA, 'club-upsert-event', { ...base, eventId: xId, title: '굿즈 시험 (고침)', setlist: '1부\n1. 여름의 끝\n2. 밤의 노원\n3. 새벽 세 시\n앵콜\n여름의 끝\n ' })
  const read = (await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: false } })).data.event.encore
  says(read.on === false && read.songs.join('|') === '여름의 끝|밤의 노원|새벽 세 시', '기본은 셋리스트 전곡 — 구분 줄 · 번호 · 같은 곡은 빼고', '후보가 다릅니다: ' + JSON.stringify(read))
  const cut = (await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: false, excluded: ['새벽 세 시', '없는 곡'] } })).data.event.encore
  says(cut.songs.join('|') === '여름의 끝|밤의 노원' && cut.excluded.join('|') === '새벽 세 시' && cut.all.length === 3, '뺀 곡은 후보에서 빠지고, 셋리스트에 없는 곡은 안 받음', '다릅니다: ' + JSON.stringify(cut))
  check('둘 밑으로 남으면 못 켬', await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: true, excluded: ['새벽 세 시', '밤의 노원'] } }), 400)
  const kept2 = (await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: false } })).data.event.encore
  says(kept2.excluded.join('|') === '새벽 세 시', '토글만 보내면 뺀 곡은 그대로', '뺀 곡이 풀렸습니다: ' + JSON.stringify(kept2))
  says(kept2 && (await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: false } })).data.event.shop.length === 1, '투표만 고치면 굿즈는 그대로', '굿즈가 바뀌었습니다')

  await callEv(tokenA, 'club-set-stage', { clubId, eventId: xId, stage: 'selling' })
  const who = { eventId: xId, name: '앵콜관객', phone: '01077778888' }
  const rid = (await callEv(null, 'reserve', who)).data.reservation.id
  await callEv(tokenA, 'club-confirm-paid', { clubId, reservationId: rid })

  check('꺼져 있으면 못 던짐', await callEv(null, 'encore-vote', { ...who, song: '여름의 끝' }), 409)
  await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: true } })
  check('입장 전에는 못 던짐', await callEv(null, 'encore-vote', { ...who, song: '여름의 끝' }), 403)
  const before = check('입장 전 상태', await callEv(null, 'encore-state', who), 200)
  says(before.data.encore.on === true && before.data.entered === false && before.data.tally === null, '켜져 있지만 아직 입장 전, 집계는 안 보임', '상태가 다릅니다: ' + JSON.stringify(before.data))

  await callEv(tokenA, 'mark-attended', { clubId, reservationId: rid })
  check('이름이 다르면', await callEv(null, 'encore-vote', { ...who, name: '남의이름', song: '여름의 끝' }), 404)
  check('후보에 없는 곡', await callEv(null, 'encore-vote', { ...who, song: '없는 곡' }), 400)
  const v1 = check('입장한 티켓이 던짐', await callEv(null, 'encore-vote', { ...who, song: '여름의 끝' }), 200)
  says(v1.data.vote === '여름의 끝' && v1.data.tally === null && v1.data.turnout.voted === 1 && v1.data.turnout.entered === 1, '한 표가 세어짐 — 공개 전이라 투표율만', '답이 다릅니다: ' + JSON.stringify(v1.data))
  const v2 = check('바꿔 던짐', await callEv(null, 'encore-vote', { ...who, song: '밤의 노원' }), 200)
  says(v2.data.vote === '밤의 노원' && v2.data.turnout.voted === 1, '예매 하나에 한 표 — 바꿔도 한 표', '답이 다릅니다: ' + JSON.stringify(v2.data))
  const mineNow = await callEv(null, 'encore-state', who)
  says(mineNow.data.vote === '밤의 노원' && mineNow.data.entered === true && mineNow.data.tally === null && mineNow.data.turnout.voted === 1, '다시 열어도 내 표와 투표율이 보임 — 곡별 집계는 아직', '상태가 다릅니다: ' + JSON.stringify(mineNow.data))

  check('부원은 집계를 못 봄', await callEv(tokenC, 'club-encore-tally', { clubId, eventId: xId }), 403)
  const tally = check('운영진이 집계를 봄', await callEv(tokenA, 'club-encore-tally', { clubId, eventId: xId }), 200)
  says(tally.data.tally.rows.map((r) => `${r.song}:${r.count}`).join('|') === '여름의 끝:0|밤의 노원:1', '곡마다 몇 표인지', '집계가 다릅니다: ' + JSON.stringify(tally.data.tally))
  says(tally.data.turnout.voted === 1 && tally.data.turnout.entered === 1, '운영진에게는 투표율도 같이', '투표율이 다릅니다: ' + JSON.stringify(tally.data.turnout))

  check('부원은 결과를 공개 못 함', await callEv(tokenC, 'club-set-extras', { clubId, eventId: xId, encore: { on: true, revealed: true } }), 403)
  const shown = check('운영진이 결과를 공개', await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: true, revealed: true } }), 200)
  says(shown.data.event.encore.revealed === true, '공개로 적힘', '공개가 안 적혔습니다')
  const seen = await callEv(null, 'encore-state', who)
  says(seen.data.tally && seen.data.tally.rows.map((r) => `${r.song}:${r.count}`).join('|') === '여름의 끝:0|밤의 노원:1', '공개 뒤에는 곡별 집계가 티켓에 내려옴', '집계가 다릅니다: ' + JSON.stringify(seen.data))
  check('공개 뒤에는 더 못 던짐', await callEv(null, 'encore-vote', { ...who, song: '여름의 끝' }), 409)
  const keptShown = (await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: true } })).data.event.encore
  says(keptShown.revealed === true, '투표 토글만 보내면 공개는 그대로', '공개가 풀렸습니다')
  const hidden = (await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: true, revealed: false } })).data.event.encore
  const again = await callEv(null, 'encore-state', who)
  says(hidden.revealed === false && again.data.tally === null && again.data.turnout.voted === 1, '공개를 취소하면 다시 투표율만', '상태가 다릅니다: ' + JSON.stringify(again.data))

  await callEv(tokenA, 'club-set-extras', { clubId, eventId: xId, encore: { on: false } })
  check('끄면 더 못 던짐', await callEv(null, 'encore-vote', { ...who, song: '여름의 끝' }), 409)
  const closed = await callEv(tokenA, 'club-encore-tally', { clubId, eventId: xId })
  says(closed.data.tally.total === 1, '꺼도 모인 표는 남음', '표가 사라졌습니다')

  const open = await callEv(null, 'get', { eventId: xId })
  says(open.data.event.shop.length === 1 && open.data.event.encore.on === false, '공연을 읽으면 같이 내려옴', '공연에 안 실렸습니다')

  await callEv(null, 'cancel', who)
  await callEv(tokenA, 'club-delete-event', { clubId, eventId: xId })
}

console.log('\n── 공연 소식을 폰 알림으로 ──')
/**
 * 예매가 열리면 부원에게, 일시나 공연장이 바뀌면 부원과 로그인한 채 예매한
 * 사람에게 갑니다. 바꾼 사람 자신과 초안에는 안 갑니다.
 */
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  // B 는 이 동아리를 만든 사람이고, 공연을 고치는 것은 A 입니다
  const deviceB = 'device-token-of-member-B-0001'
  const deviceD = 'device-token-of-booker-D-0001'
  await call(tokenB, 'push-token', { token: deviceB })
  await call(tokenD, 'push-token', { token: deviceD })
  const sentTo = (from, device) => pushed.slice(from).filter((x) => x.tokens.includes(device)).map((x) => x.message)

  const base = { clubId, title: '알림 시험', startsAt: Date.now() + 12 * 86400000, venueName: '소극장', capacity: 100 }
  const pId = (await callEv(tokenA, 'club-upsert-event', base)).data.event.id

  let mark = pushed.length
  await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pId, venueName: '대극장' })
  says(sentTo(mark, deviceB).length === 0, '초안을 고친 것은 안 알림', '초안인데 알림이 갔습니다')

  mark = pushed.length
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: pId, stage: 'selling' })
  const opened = sentTo(mark, deviceB)
  says(opened.length === 1 && opened[0].title === '알림 시험 예매가 열렸습니다' && opened[0].body.includes('대극장'), '예매가 열리면 부원에게', '안 갔거나 글이 다릅니다: ' + JSON.stringify(opened))
  says(sentTo(mark, deviceA).length === 0, '연 사람 자신에게는 안 감', '자기 자신에게 갔습니다')
  says(sentTo(mark, deviceD).length === 0, '남의 동아리 사람에게는 안 감', '상관없는 사람에게 갔습니다')

  mark = pushed.length
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: pId, stage: 'selling' })
  says(sentTo(mark, deviceB).length === 0, '이미 열린 것을 또 눌러도 다시 안 감', '또 갔습니다')

  // D 는 이 동아리 사람이 아닙니다. 로그인한 채 예매합니다
  await call(tokenD, 'me-save', { realName: '예매한사람' })
  check('로그인한 채 예매', await callEv(tokenD, 'reserve', { eventId: pId, name: '예매한사람', phone: '01099990000' }), 200)
  const mineRes = await callEv(null, 'my-reservations', { name: '예매한사람', phone: '01099990000' })
  says(!('userId' in (mineRes.data.reservations?.[0] || {})), '누가 예매했는지는 밖으로 안 나감', 'userId 가 내려왔습니다')

  mark = pushed.length
  await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pId, venueName: '대극장', title: '알림 시험 (제목만 고침)' })
  says(pushed.length === mark, '제목만 고친 것은 안 알림', '제목만 고쳤는데 알림이 갔습니다')

  mark = pushed.length
  await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pId, venueName: '야외무대', startsAt: base.startsAt + 3600000 })
  const toC = sentTo(mark, deviceB)
  const toD = sentTo(mark, deviceD)
  says(toC.length === 1 && toC[0].title === '알림 시험 공연 정보가 바뀌었습니다' && toC[0].body.includes('야외무대') && toC[0].link.includes('/ui/show/'), '일시 · 공연장이 바뀌면 부원에게', '안 갔거나 글이 다릅니다: ' + JSON.stringify(toC))
  says(toD.length === 1, '로그인한 채 예매한 사람에게도', '예매한 사람에게 안 갔습니다')

  await callEv(null, 'cancel', { eventId: pId, name: '예매한사람', phone: '01099990000' })
  mark = pushed.length
  await callEv(tokenA, 'club-upsert-event', { ...base, eventId: pId, venueName: '소극장' })
  says(sentTo(mark, deviceD).length === 0 && sentTo(mark, deviceB).length === 1, '취소한 사람에게는 안 감', '취소한 사람에게 갔습니다')

  await callEv(tokenA, 'club-delete-event', { clubId, eventId: pId })
  await call(tokenB, 'push-token', { token: deviceB, off: true })
  await call(tokenD, 'push-token', { token: deviceD, off: true })
}

console.log('\n── 교류 동아리와 같이 한 일 ──')
/**
 * 교류 동아리 줄에 같이 연 공연과, 서로의 공연을 몇 번 예매했는지가 같이 내려옵니다.
 * 여기까지 오면 clubId(A·B) 와 otherClub(D) 은 교류를 맺은 사이입니다.
 */
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  const peerOf = async (of, peer) => (await callClubs(null, 'get', { clubId: of })).data.connectedClubs?.find((c) => c.id === peer)

  const start = await peerOf(clubId, otherClub)
  says(Boolean(start), '교류 동아리로 내려옴', '교류 동아리가 안 내려왔습니다')
  const base0 = { together: start?.togetherCount ?? 0, visits: start?.visits ?? 0, back: start?.visitsBack ?? 0 }

  // 우리가 열고 상대가 함께 여는 공연. 초안일 때는 세지 않습니다
  const soon = Date.now() + 20 * 86400000
  const tId = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '합동 시험', startsAt: soon, venueName: '소극장', coHosts: [{ clubId: otherClub }], capacity: 100 })).data.event.id
  says((await peerOf(clubId, otherClub)).togetherCount === base0.together, '초안은 같이 한 공연에 안 셈', '초안을 셌습니다')
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: tId, stage: 'selling' })
  const mine = await peerOf(clubId, otherClub)
  says(mine.togetherCount === base0.together + 1 && mine.together[0]?.title === '합동 시험', '같이 여는 공연이 올라옴', '안 올라왔습니다: ' + JSON.stringify(mine.together))
  const theirs = await peerOf(otherClub, clubId)
  says(theirs.togetherCount >= 1 && theirs.together.some((e) => e.id === tId), '상대 동아리 쪽에서도 보임', '상대 쪽에 없습니다: ' + JSON.stringify(theirs?.together))

  // 교류를 맺으며 등록한 지난 공연도 같이 한 공연으로 셉니다 (밴디에 안 올린 공연)
  {
    const CONN_COLLECTION = 'clubConnections'
    const conns = (await stubDb().collection(CONN_COLLECTION).where('status', '==', 'accepted').get()).docs
      .filter((d) => { const x = d.data(); return (x.fromClubId === clubId && x.toClubId === otherClub) || (x.fromClubId === otherClub && x.toClubId === clubId) })
    await stubDb().collection(CONN_COLLECTION).doc(conns[0].id).update({ sharedShowTitle: '26-1 연합공연 시험', sharedShowWhen: '2026.04' })
    const both = [await peerOf(clubId, otherClub), await peerOf(otherClub, clubId)]
    says(both[0].togetherCount === mine.togetherCount + 1 && both[1].togetherCount === theirs.togetherCount + 1 && both.every((x) => x.together.some((e) => e.title === '26-1 연합공연 시험')),
      '교류에 등록한 지난 공연도 같이 한 공연으로 셈', '등록한 공연을 안 셉니다: ' + JSON.stringify(both.map((x) => x.together)))
    await stubDb().collection(CONN_COLLECTION).doc(conns[0].id).update({ sharedShowTitle: '', sharedShowWhen: '' })
  }

  // 상대 동아리 사람(D)이 로그인한 채 우리 공연을 예매
  await call(tokenD, 'me-save', { realName: '교류관객' })
  await callEv(tokenD, 'reserve', { eventId: tId, name: '교류관객', phone: '01088880000' })
  const afterVisit = await peerOf(clubId, otherClub)
  says(afterVisit.visits === base0.visits + 1, '상대 부원의 예매를 한 번으로 셈', `visits ${base0.visits} → ${afterVisit.visits}`)
  says((await peerOf(otherClub, clubId)).visitsBack === afterVisit.visits, '상대 쪽에서는 「우리 부원이 간 횟수」 로 같은 수', '두 쪽 수가 다릅니다')

  // 로그인 없이 한 예매는 누구인지 몰라 세지 않습니다
  await callEv(null, 'reserve', { eventId: tId, name: '지나가던사람', phone: '01077770000' })
  says((await peerOf(clubId, otherClub)).visits === afterVisit.visits, '로그인 없이 한 예매는 안 셈', '모르는 사람의 예매를 셌습니다')

  await callEv(null, 'cancel', { eventId: tId, name: '교류관객', phone: '01088880000' })
  says((await peerOf(clubId, otherClub)).visits === base0.visits, '취소하면 빠짐', '취소한 예매가 남았습니다')

  await callEv(null, 'cancel', { eventId: tId, name: '지나가던사람', phone: '01077770000' })
  await callEv(tokenA, 'club-delete-event', { clubId, eventId: tId })
}

console.log('\n── 알림을 많이 보낼 때 ──')
/**
 * 예매자 천이백 명에게 보내는 경우. FCM 은 한 번에 오백 대까지만 받아서,
 * 한 번에 넘기면 묶음 전체가 거절되고 아무에게도 안 갔습니다.
 */
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  const { pushToUsers, SEND_CHUNK, savePushToken, removePushToken } = await import(`${BASE}push.js`)
  const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
  const pdb = getAdminDb()
  const many = Array.from({ length: 1200 }, (_, i) => `kakao_crowd_${i}`)
  const tokenOf = (i) => `${i === 7 ? 'dead-' : 'crowd-'}device-token-${String(i).padStart(6, '0')}`
  for (const [i, userId] of many.entries()) await savePushToken(pdb, userId, tokenOf(i))

  const batches = []
  let lookups = 0
  const realCollection = pdb.collection.bind(pdb)
  setPushSender(async (tokens) => {
    batches.push(tokens.length)
    if (tokens.length > SEND_CHUNK) throw new Error('too many tokens')
    // 둘째 묶음은 FCM 이 넘어진 것으로
    if (batches.length === 2) throw new Error('fcm down')
    return { failed: tokens.filter((t) => t.startsWith('dead-')) }
  })
  pdb.collection = (name) => {
    const col = realCollection(name)
    if (name !== 'pushTokens') return col
    return { ...col, where: (...args) => { lookups += 1; return col.where(...args) } }
  }
  const started = Date.now()
  const sent = await pushToUsers(pdb, many, { title: '시험', body: '많이 보내기' })
  pdb.collection = realCollection

  says(batches.every((n) => n <= SEND_CHUNK), `오백 대씩 나눠 보냄 (${batches.join(' · ')})`, `한 번에 ${Math.max(...batches)} 대를 넘겼습니다`)
  says(batches.reduce((a, b) => a + b, 0) === 1200, '천이백 대를 빠짐없이 묶음에 담음', `묶음에 담긴 수가 ${batches.reduce((a, b) => a + b, 0)}`)
  says(sent === 1200 - 500 - 1, `한 묶음이 넘어져도 나머지는 보냄 (${sent}대)`, `보낸 수가 ${sent}`)
  says(lookups === 1200, '사람마다 한 번씩 찾음', `찾은 횟수 ${lookups}`)
  says(Date.now() - started < 5000, '금방 끝남', `${Date.now() - started}ms 걸림`)
  const left = await pdb.collection('pushTokens').where('userId', '==', many[7]).get()
  says(left.docs.length === 0, '지워진 기기는 지움', '지워진 기기가 남았습니다')

  // 치웁니다 — 다른 시험의 「누구에게 갔나」 를 흐리지 않게
  for (const [i, userId] of many.entries()) await removePushToken(pdb, userId, tokenOf(i))
  setPushSender(async (tokens, message) => {
    pushed.push({ tokens, message })
    return { failed: tokens.filter((t) => t.startsWith('dead-')) }
  })
}

console.log('\n── 예매가 몰릴 때 ──')
/**
 * 자리를 여덟 칸에 나눠 셉니다(seats.js). 서른 자리에 마흔 명이 한꺼번에
 * 눌러도 서른을 넘지 않고, 거의 다 팔리고, 취소하면 그 자리가 돌아오는지.
 * 이 방식 전에 들어온 예매(공연 문서에만 센 자리)도 같이 셉니다.
 */
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
  const rdb = getAdminDb()
  const rushId = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '몰리는 공연', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 30 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: rushId, stage: 'selling' })

  const people = Array.from({ length: 40 }, (_, i) => ({ name: `몰림${hn(i)}`, phone: `0105555${String(i).padStart(4, '0')}`, headcount: i % 3 === 0 ? 2 : 1 }))
  const answers = await Promise.all(people.map((x) => callEv(null, 'reserve', { eventId: rushId, ...x })))
  const seated = answers.reduce((sum, r, i) => sum + (r.status === 200 ? people[i].headcount : 0), 0)
  const others = answers.filter((r) => r.status !== 200 && r.data.error !== 'sold_out')
  says(others.length === 0, '매진 말고 다른 오류는 없음', `다른 오류 ${others.length}건: ${others[0]?.data.error}`)
  says(seated <= 30, `서른 자리를 넘지 않음 (${seated}석)`, `정원을 넘겨 ${seated}석을 팔았습니다`)
  says(seated >= 29, '거의 다 팔림 — 칸이 나뉘어도 자리가 남아 돌지 않음', `${seated}석만 팔렸습니다`)
  const live = (await callEv(null, 'get', { eventId: rushId })).data.event
  says(live.reservedCount === seated, '공연 화면의 예매 수가 맞음', `공연 화면은 ${live.reservedCount}, 실제로는 ${seated}`)
  const shards = (await rdb.collection('eventSeatShards').where('eventId', '==', rushId).get()).docs.filter((d) => (d.data().count || 0) > 0)
  says(shards.length >= 4, `여러 칸에 나뉘어 앉음 (${shards.length}칸)`, `${shards.length}칸에만 앉았습니다`)

  // 두 자리 예매 하나를 취소하면 두 자리가 돌아옵니다
  const twoIdx = answers.findIndex((r, i) => r.status === 200 && people[i].headcount === 2)
  const two = people[twoIdx]
  await callEv(null, 'cancel', { eventId: rushId, name: two.name, phone: two.phone })
  const afterCancel = (await callEv(null, 'get', { eventId: rushId })).data.event
  says(afterCancel.reservedCount === seated - 2, '취소한 두 자리가 돌아옴', `취소 뒤 ${afterCancel.reservedCount}`)
  const again = await callEv(null, 'reserve', { eventId: rushId, name: '늦게온사람', phone: '01055559999', headcount: 2 })
  says(again.status === 200 || seated < 30, '돌아온 자리로 다시 예매됨', `돌아온 자리에 예매가 안 됩니다: ${again.data.error}`)

  // 매수 고치기 — 쥔 자리를 풀고 다시 잡습니다
  const one = people[answers.findIndex((r, i) => r.status === 200 && people[i].headcount === 1)]
  const before = (await callEv(null, 'get', { eventId: rushId })).data.event.reservedCount
  const grow = await callEv(null, 'reserve', { eventId: rushId, name: one.name, phone: one.phone, headcount: 2 })
  const after = (await callEv(null, 'get', { eventId: rushId })).data.event.reservedCount
  if (grow.status === 200) says(after === before + 1, '한 장을 두 장으로 고치면 한 자리만 더 잡음', `${before} 에서 ${after} 로`)
  else says(grow.data.error === 'sold_out' && after === before, '자리가 없으면 고치지 않고 그대로', `실패했는데 ${before} 에서 ${after} 로`)

  // 이 방식 전의 공연 — 공연 문서에 다섯 자리가 이미 세어져 있습니다
  const oldId = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '옛 방식 공연', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 8 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: oldId, stage: 'selling' })
  await rdb.collection('clubEvents').doc(oldId).set({ reservedCount: 5 }, { merge: true })
  await rdb.collection('eventReservations').doc(`${oldId}__01066660000`).set({ eventId: oldId, name: '옛관객', phone: '01066660000', headcount: 2, status: 'reserved', payState: 'waiting' })
  const fill = await Promise.all([0, 1, 2, 3].map((i) => callEv(null, 'reserve', { eventId: oldId, name: `새관객${hn(i)}`, phone: `0106666100${i}` })))
  says(fill.filter((r) => r.status === 200).length === 3, '옛 예매 다섯 자리를 빼고 세 자리만 더 팔림', `${fill.filter((r) => r.status === 200).length}자리가 팔렸습니다`)
  const oldCancel = await callEv(null, 'cancel', { eventId: oldId, name: '옛관객', phone: '01066660000' })
  const oldNow = (await callEv(null, 'get', { eventId: oldId })).data.event
  says(oldCancel.status === 200 && oldNow.reservedCount === 6, '옛 예매를 취소하면 공연 문서에 센 자리에서 빠짐', `취소 뒤 ${oldNow.reservedCount}`)
  const late = await callEv(null, 'reserve', { eventId: oldId, name: `새관객${hn(9)}`, phone: '01066661009', headcount: 2 })
  says(late.status === 200, '빠진 두 자리로 다시 예매됨', `안 됩니다: ${late.data.error}`)

  // 예매가 남은 공연은 못 지웁니다. 하나 받고 취소한 공연을 지워 봅니다
  const goneId = (await callEv(tokenA, 'club-upsert-event', { clubId, title: '지울 공연', startsAt: Date.now() + 9 * 86400000, venueName: '소극장', capacity: 5 })).data.event.id
  await callEv(tokenA, 'club-set-stage', { clubId, eventId: goneId, stage: 'selling' })
  await callEv(null, 'reserve', { eventId: goneId, name: '잠깐관객', phone: '01077770001' })
  await callEv(null, 'reserve', { eventId: goneId, name: '잠깐관객', phone: '01077770001', headcount: 3 })
  const grown = (await callEv(null, 'get', { eventId: goneId })).data.event.reservedCount
  says(grown === 3, '한 장을 세 장으로 고치면 세 자리', `고친 뒤 ${grown}`)
  await callEv(null, 'cancel', { eventId: goneId, name: '잠깐관객', phone: '01077770001' })
  const emptied = (await callEv(null, 'get', { eventId: goneId })).data.event.reservedCount
  says(emptied === 0, '취소하면 세 자리 모두 돌아옴', `취소 뒤 ${emptied}`)
  const gone = await callEv(tokenA, 'club-delete-event', { clubId, eventId: goneId })
  const leftover = await rdb.collection('eventSeatShards').where('eventId', '==', goneId).get()
  says(gone.status === 200, '예매가 없는 공연은 지워짐', `못 지웠습니다: ${gone.data.error}`)
  says(leftover.docs.length === 0, '공연을 지우면 칸도 지워짐', `칸 ${leftover.docs.length}개가 남았습니다`)
}

console.log('\n── 동아리를 만들 때 갈래와 부원 수 ──')
{
  // 만들 때 고른 갈래와 대략의 부원 수가 동아리에 남습니다. 이상한 값은 버립니다
  const kinded = await call(issueSessionToken('kakao_claim_kind'), 'claim', { clubName: '갈래시험동아리', school: '갈래대', category: 'dance', memberCount: 25 })
  const cid = kinded.data.membership?.clubId
  const doc = cid ? (await stubDb().collection('clubs').doc(cid).get()).data() : null
  if (doc?.category !== 'dance' || doc?.memberCount !== 25) { console.log('  ✗ 갈래 · 부원 수가 안 남았습니다:', doc?.category, doc?.memberCount); fails++ }
  else console.log('  만들 때 고른 갈래 · 부원 수가 남음')
  const odd = await call(issueSessionToken('kakao_claim_odd'), 'claim', { clubName: '이상한값동아리', school: '갈래대', category: '해킹', memberCount: -3 })
  const oddDoc = (await stubDb().collection('clubs').doc(odd.data.membership.clubId).get()).data()
  if (oddDoc?.category !== 'etc' || oddDoc?.memberCount !== null) { console.log('  ✗ 이상한 갈래 · 부원 수를 그대로 받았습니다:', oddDoc?.category, oddDoc?.memberCount); fails++ }
  else console.log('  모르는 갈래는 기타, 이상한 부원 수는 비움')
}

console.log('\n── 우리 부원들이 같이 하는 다른 동아리 ──')
{
  // 추천 이유 「우리 부원 N명이 활동」 — 누구인지는 안 나가고 수만 나갑니다
  const db = stubDb()
  const put = (clubId, userId) => db.collection('clubMembers').doc(`${clubId}__${userId}`).set({ clubId, userId, role: 'member' })
  await put('peer-home', 'kakao_peer_me')
  await put('peer-home', 'kakao_peer_a')
  await put('peer-home', 'kakao_peer_b')
  await put('peer-other', 'kakao_peer_a')
  await put('peer-other', 'kakao_peer_b')
  await put('peer-third', 'kakao_peer_b')
  await put('peer-stranger', 'kakao_peer_x')
  const r = await call(issueSessionToken('kakao_peer_me'), 'peer-clubs', {})
  const peers = r.data?.peers ?? []
  const got = Object.fromEntries(peers.map((x) => [x.clubId, x.members]))
  if (got['peer-other'] !== 2 || got['peer-third'] !== 1 || 'peer-home' in got || 'peer-stranger' in got) {
    console.log('  ✗ 부원들이 같이 하는 동아리 수가 틀립니다:', JSON.stringify(peers)); fails++
  } else console.log('  우리 부원 2명 · 1명이 하는 동아리를 셈, 내 동아리와 모르는 동아리는 뺌')
  if (peers.some((x) => Object.keys(x).some((k) => !['clubId', 'members'].includes(k)))) {
    console.log('  ✗ 수 말고 다른 것이 나갑니다:', JSON.stringify(peers)); fails++
  } else console.log('  누구인지는 안 나감')
  const none = await call(issueSessionToken('kakao_peer_lonely'), 'peer-clubs', {})
  if (!Array.isArray(none.data?.peers) || none.data.peers.length) { console.log('  ✗ 동아리 없는 사람에게 뭔가 나갑니다'); fails++ }
  else console.log('  동아리가 없으면 빈 목록')
}

console.log('\n── 메일은 발송 서비스로, 안 되면 Gmail 로 ──')
/**
 * 실제로는 한 통도 보내지 않습니다. 보내는 자리를 바꿔 끼우고, 마지막에는
 * 진짜 Resend 요청의 모양을 가짜 fetch 로 받아 봅니다.
 */
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  const mailer = await import(`${BASE}mailer.js`)
  const KEYS = ['RESEND_API_KEY', 'MAIL_FROM', 'GMAIL_USER', 'GMAIL_APP_PASSWORD']
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]))
  const setEnv = (vals) => KEYS.forEach((k) => { if (vals[k] === undefined) delete process.env[k]; else process.env[k] = vals[k] })
  const sentBy = []
  mailer.setMailSenders({
    resend: async (m) => { sentBy.push(['resend', m.to]); if (m.to.startsWith('busy')) { const e = new Error('limit'); e.status = 429; throw e } },
    gmail: async (m) => { sentBy.push(['gmail', m.to]) },
  })
  const mail = (to) => ({ to, subject: '시험', html: '<p>시험</p>', text: '시험' })

  setEnv({ RESEND_API_KEY: 're_test', MAIL_FROM: 'BANDY <bandy@example.com>', GMAIL_USER: 'g@example.com', GMAIL_APP_PASSWORD: 'x' })
  says((await mailer.sendMail(mail('a@example.com'))) === 'resend' && sentBy.length === 1, '발송 서비스가 있으면 그쪽으로', `엉뚱한 길: ${JSON.stringify(sentBy)}`)
  sentBy.length = 0
  says((await mailer.sendMail(mail('busy@example.com'))) === 'gmail' && sentBy.map((x) => x[0]).join() === 'resend,gmail', '발송 서비스가 막히면 Gmail 로 한 번 더', `엉뚱한 길: ${JSON.stringify(sentBy)}`)

  setEnv({ RESEND_API_KEY: 're_test', MAIL_FROM: 'BANDY <bandy@example.com>' })
  let threw = null
  try { await mailer.sendMail(mail('busy@example.com')) } catch (e) { threw = e }
  says(threw?.status === 429, '예비가 없으면 못 보냈다고 알림', '못 보냈는데 조용합니다')

  setEnv({ RESEND_API_KEY: 're_test' })
  says(!mailer.mailConfigured(), '보내는 주소(MAIL_FROM)가 없으면 발송 서비스를 안 씀', 'MAIL_FROM 없이 보내려 합니다')
  setEnv({})
  threw = null
  try { await mailer.sendMail(mail('a@example.com')) } catch (e) { threw = e }
  says(threw?.code === 'not_configured', '아무 길도 없으면 not_configured', `다르게 답합니다: ${threw?.message}`)

  // 진짜 Resend 요청 모양 — fetch 를 가짜로
  mailer.setMailSenders(null)
  setEnv({ RESEND_API_KEY: 're_test', MAIL_FROM: 'BANDY <bandy@example.com>' })
  const realFetch = globalThis.fetch
  let seen = null
  globalThis.fetch = async (url, init) => { seen = { url, init }; return { ok: true, json: async () => ({ id: 'x' }) } }
  try { await mailer.sendMail(mail('to@example.com')) } finally { globalThis.fetch = realFetch }
  const sentBody = seen ? JSON.parse(seen.init.body) : {}
  says(
    seen?.url === 'https://api.resend.com/emails' && seen.init.headers.Authorization === 'Bearer re_test' &&
      sentBody.from === 'BANDY <bandy@example.com>' && sentBody.to?.[0] === 'to@example.com' && sentBody.subject === '시험',
    'Resend 에 보내는 요청 모양이 맞음',
    `요청이 다릅니다: ${JSON.stringify(seen)}`,
  )
  setEnv(saved)
}

console.log('\n── 오류 · 문의하기 — 밴디 메일로 ──')
{
  const says = (ok, good, bad) => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${ok ? good : bad}`) }
  const mailer = await import(`${BASE}mailer.js`)
  const KEYS = ['RESEND_API_KEY', 'MAIL_FROM', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'CONTACT_EMAIL']
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]))
  KEYS.forEach((k) => delete process.env[k])
  process.env.GMAIL_USER = 'bandy-box@example.com'
  process.env.GMAIL_APP_PASSWORD = 'x'
  const sent = []
  mailer.setMailSenders({ gmail: async (m) => { sent.push(m) } })

  const r = await callSf(null, 'contact', { kind: 'bug', message: '예매 버튼이 안 눌립니다', replyTo: 'fan@example.com', page: '/ui/show/x' })
  says(r.status === 200 && sent.length === 1 && sent[0].to === 'bandy-box@example.com' && sent[0].replyTo === 'fan@example.com',
    '로그인 없이도 보내지고, 밴디 메일로 가며 답장은 보낸 사람에게',
    `엉뚱하게 갔습니다: ${r.status} ${JSON.stringify(sent.map((m) => [m.to, m.replyTo]))}`)
  const rows = (await stubDb().collection('contacts').get()).docs.map((d) => d.data())
  says(rows.some((x) => x.message === '예매 버튼이 안 눌립니다' && x.mailed === true), '메일이 막혀도 남도록 문의를 먼저 적어 둠', '문의가 안 남았습니다')

  const noMail = await callSf(null, 'contact', { kind: 'question', message: '로그인 없이 답장 메일도 없음' })
  says(noMail.status === 400 && noMail.data?.error === 'reply_email_required', '로그인 안 한 사람은 답장 메일을 적어야 함', `받아 버렸습니다: ${noMail.status}`)
  const short = await callSf(issueSessionToken('kakao_contact_me'), 'contact', { kind: 'bug', message: '짧' })
  says(short.status === 400, '너무 짧은 글은 안 받음', `받아 버렸습니다: ${short.status}`)
  const html = sent[0]?.html || ''
  says(!/<script/i.test(html), '보낸 글이 메일 안에서 HTML 로 풀리지 않음', '글이 그대로 HTML 로 들어갑니다')

  process.env.CONTACT_EMAIL = 'help@example.com'
  sent.length = 0
  await callSf(issueSessionToken('kakao_contact_me'), 'contact', { kind: 'other', message: '받는 곳을 따로 정했을 때 <script>' })
  says(sent[0]?.to === 'help@example.com' && !/<script/.test(sent[0]?.html || ''), 'CONTACT_EMAIL 이 있으면 그쪽으로, 글은 이스케이프', `받는 곳: ${sent[0]?.to}`)

  mailer.setMailSenders(null)
  KEYS.forEach((k) => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k] })
}

console.log('\n── 읽은 알림은 계정에 ──')
{
  check('로그인 없이는 못 씀', await call(null, 'notice-read', { add: ['x'] }), 401)
  check('한 기기에서 읽음', await call(tokenA, 'notice-read', { add: ['join:1', 'bk:2'] }), 200)
  const other = await call(tokenA, 'notice-read', { add: [] })
  const keys = other.data.read ?? []
  if (!keys.includes('join:1') || !keys.includes('bk:2')) { console.log('  ✗ 다른 기기에서 읽은 것이 안 보입니다:', keys); fails++ }
  else console.log('  다른 기기에서도 읽은 것으로 보임')
  const stranger = await call(tokenB, 'notice-read', { add: [] })
  if ((stranger.data.read ?? []).includes('join:1')) { console.log('  ✗ 남의 읽음이 섞였습니다'); fails++ }
  else console.log('  남의 계정과 섞이지 않음')
}

console.log('\n── 옛 축제 앱 API 닫힘 ──')
for (const [label, handler, action] of [['guests check', handleGuestsRequest, 'check'], ['guests login', handleGuestsRequest, 'login'], ['bookings status', handleBookingsRequest, 'status']]) {
  const out = await callAny(handler, null, action, { phone: '01012345678', name: '아무개' })
  if (out.status !== 410) { console.log(`  ✗ ${label} 가 열려 있습니다:`, out.status); fails++ }
  else console.log(`  ${label}: 토큰 없이는 410`)
}
{
  const out = await callAny(handleGuestsRequest, admin, 'check', { phone: '01012345678', name: '아무개' })
  if (out.status === 410 || out.status === 401) { console.log('  ✗ 관리자 토큰으로도 막혔습니다:', out.status); fails++ }
  else console.log('  관리자 토큰이 있으면 옛 관리자 화면은 그대로')
}

console.log('\n── 명함: 번호 숨기기 · 가로채기 ──')
{
  const mine = check('명함 만들기', await callCard('upsert', { name: '명함주인', phone: '01055500001', nickname: '주인', sharePhone: false }), 200)
  const code = mine.data.card?.shareCode
  const seen = await callCard('get-by-code', { shareCode: code })
  if (!seen.data.card || /\d{9,}/.test(String(seen.data.card.id)) || seen.data.card.phone) { console.log('  ✗ 남이 보는 명함에 번호가 나갑니다:', JSON.stringify(seen.data.card)); fails++ }
  else console.log('  남이 보는 명함에는 번호도, 번호로 된 id 도 없음')
  check('남의 번호로 다른 이름의 명함을 덮어쓰기', await callCard('upsert', { name: '가로채기', phone: '01055500001', nickname: '가짜' }), 409)
  const still = await callCard('my-card', { name: '명함주인', phone: '01055500001' })
  if (still.data.card?.nickname !== '주인') { console.log('  ✗ 명함이 바뀌었습니다:', still.data.card?.nickname); fails++ }
  else console.log('  주인의 명함은 그대로')
  check('상대 명함 만들기', await callCard('upsert', { name: '명함상대', phone: '01055500002', nickname: '상대' }), 200)
  check('명함 주고받기', await callCard('exchange', { name: '명함상대', phone: '01055500002', shareCode: code, eventId: 'ev-card' }), 200)
  const met = await callCard('my-exchanges', { name: '명함상대', phone: '01055500002' })
  const row = met.data.exchanges?.[0]
  if (!row || row.eventId !== 'ev-card' || !row.exchangedAt || /\d{9,}/.test(String(row.card.id))) { console.log('  ✗ 만난 사람 목록이 이상합니다:', JSON.stringify(row)); fails++ }
  else console.log('  만난 사람 목록: 공연 · 날짜는 그대로, 번호는 안 나감')
}

console.log('\n── 함께 여는 동아리 — 상대가 확인하면 양쪽에 ──')
{
  const says = (ok, good, bad) => { if (ok) console.log('  ' + good); else { console.log('  ✗ ' + bad); fails++ } }
  const tokenP = issueSessionToken('kakao_partner')
  const partner = (await call(tokenP, 'claim', { clubName: '함께한동아리', school: '함께대', userName: '피피', userInitial: '피' })).data.membership.clubId
  const show = { clubId, title: '함께 한 공연', startsAt: Date.now() - 30 * 86400000, venueName: '어느 홀', stage: 'closed', coHosts: [{ clubId: partner }] }
  // 상대 운영진의 폰으로 알림이 가는지 — 보내는 자리만 바꿔 끼웁니다
  const told = []
  setPushSender(async (tokens, message) => { told.push({ tokens, message }); return { failed: [] } })
  await call(tokenP, 'push-token', { token: 'device-token-of-partner-0001' })
  const made = check('함께 여는 동아리를 적어 공연을 올림', await callEv(tokenA, 'club-upsert-event', show), 200)
  says(told.length === 1 && told[0].tokens.includes('device-token-of-partner-0001') && told[0].message.title.includes('공동 공연 확인 요청') && told[0].message.link === '/ui/connections', '상대 운영진 폰으로 공동 공연 확인 요청 알림이 감', `알림이 안 갔습니다: ${JSON.stringify(told)}`)
  const showId = made.data.event?.id
  const askedOf = async () => ((await callConn(tokenP, 'inbox', { clubId: partner })).data.received || []).filter((x) => x.fromClubId === clubId)
  const got = (await askedOf())[0]
  says(got?.status === 'pending' && got?.sharedShow?.title === '함께 한 공연', '상대 받은함에 공동 공연 등록 요청이 옴', `상대 받은함에 요청이 없습니다: ${JSON.stringify(got)}`)
  const before = await callClubs(null, 'get', { id: partner })
  says(!before.data.events?.some((e) => e.id === showId) && !before.data.connectedClubs?.some((c) => c.id === clubId), '확인 전에는 상대 페이지에 공연도 교류 동아리도 없음', '확인도 안 했는데 상대 페이지에 올라갔습니다')
  await callEv(tokenA, 'club-upsert-event', { ...show, eventId: showId })
  says((await askedOf()).length === 1 && told.length === 1, '공연을 다시 저장해도 요청도 알림도 또 생기지 않음', '다시 저장했더니 요청이나 알림이 늘었습니다')
  check('상대 운영진이 수락', await callConn(tokenP, 'respond', { connectionId: got?.id, decision: 'accept' }), 200)
  const after = await callClubs(null, 'get', { id: partner })
  const onPage = after.data.events?.find((e) => e.id === showId)
  says(onPage?.clubId === clubId && after.data.connectedClubs?.some((c) => c.id === clubId), '수락하면 상대 페이지에 공연과 교류 동아리가 생김', `수락했는데 상대 페이지에 없습니다: ${JSON.stringify(after.data.events?.map((e) => e.id))}`)
  const host = await callClubs(null, 'get', { id: clubId })
  says(host.data.connectedClubs?.some((c) => c.id === partner), '공연을 올린 쪽에도 교류 동아리로 들어감', '공연을 올린 쪽에 교류 동아리가 없습니다')

  // 거절한 상대에게는 다시 보내지 않습니다
  const tokenQ = issueSessionToken('kakao_partner_no')
  const other = (await call(tokenQ, 'claim', { clubName: '아닌동아리', school: '아닌대', userName: '큐큐', userInitial: '큐' })).data.membership.clubId
  const again = { ...show, title: '안 한 공연', coHosts: [{ clubId: other }] }
  const made2 = await callEv(tokenA, 'club-upsert-event', again)
  const ask2 = ((await callConn(tokenQ, 'inbox', { clubId: other })).data.received || []).find((x) => x.fromClubId === clubId)
  check('상대 운영진이 거절', await callConn(tokenQ, 'respond', { connectionId: ask2?.id, decision: 'decline' }), 200)
  await callEv(tokenA, 'club-upsert-event', { ...again, eventId: made2.data.event?.id })
  const ask3 = ((await callConn(tokenQ, 'inbox', { clubId: other })).data.received || []).filter((x) => x.fromClubId === clubId && x.status === 'pending')
  const page2 = await callClubs(null, 'get', { id: other })
  says(ask3.length === 0 && !page2.data.events?.some((e) => e.id === made2.data.event?.id), '거절한 상대에게는 다시 보내지 않고 페이지에도 안 섬', '거절했는데 요청이 다시 가거나 공연이 올라갔습니다')

  // 확인 요청이 생기기 전에 올라간 공연 — 받은함을 처음 열 때 요청으로 만들어집니다
  const tokenR = issueSessionToken('kakao_partner_old')
  const old = (await call(tokenR, 'claim', { clubName: '옛공연동아리', school: '옛대', userName: '알알', userInitial: '알' })).data.membership.clubId
  await stubDb().collection('clubEvents').doc('old-cohost-show').set({ clubId, clubName: '테스트동아리', title: '예전에 올린 공연', stage: 'closed', startsAt: new Date(Date.now() - 90 * 86400000), coHosts: [{ clubId: old, clubName: '옛공연동아리' }] })
  const oldAsks = async () => ((await callConn(tokenR, 'inbox', { clubId: old })).data.received || []).filter((x) => x.fromClubId === clubId)
  const first = await oldAsks()
  says(first.length === 1 && first[0].status === 'pending' && first[0].sharedShow?.title === '예전에 올린 공연', '예전에 올린 공연도 받은함을 열면 요청이 생김', `예전 공연의 요청이 없습니다: ${JSON.stringify(first)}`)
  says((await oldAsks()).length === 1, '받은함을 다시 열어도 요청은 하나', '받은함을 열 때마다 요청이 늘었습니다')

  // 손으로 보낸 교류 신청도 받는 쪽 운영진에게 알립니다
  told.length = 0
  await call(tokenR, 'push-token', { token: 'device-token-of-old-club-0001' })
  const tokenS = issueSessionToken('kakao_partner_new')
  const fresh = (await call(tokenS, 'claim', { clubName: '신청하는동아리', school: '신청대', userName: '에스', userInitial: '에' })).data.membership.clubId
  check('다른 동아리가 교류를 신청', await callConn(tokenS, 'request', { fromClubId: fresh, toClubId: old, message: '같이 공연 한번 하고 싶어서 연락드립니다.' }), 200)
  says(told.length === 1 && told[0].tokens.includes('device-token-of-old-club-0001') && told[0].message.title.includes('교류 신청'), '교류 신청도 받는 쪽 운영진 폰으로 알림이 감', `교류 신청 알림이 안 갔습니다: ${JSON.stringify(told)}`)
}

console.log(fails === 0 ? '\n전부 통과' : `\n✗ ${fails}건 어긋남`)
process.exit(fails === 0 ? 0 : 1)
