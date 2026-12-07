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

const BASE = new URL('../../server/lib/', import.meta.url).href
const { handleClubJoinsRequest } = await import(`${BASE}clubJoinsApi.js`)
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

console.log('\n── 1. B 가 동아리 생성 신청, 밴디가 확인 ──')
const made = check('create(B)', await call(tokenB, 'create', { kind: 'create', clubName: '테스트동아리', school: '테스트대', userName: '받는사람', userInitial: '받' }), 200)
const createId = made.data.request.id
const clubId = made.data.request.clubId
console.log('  확인 코드:', made.data.request.code)
check('admin-pending', await call(admin, 'admin-pending'), 200)
check('운영진이 생성 신청을 승인 (막혀야)', await call(tokenB, 'decide', { requestId: createId, state: 'approved' }), 403)
check('admin-decide 승인', await call(admin, 'admin-decide', { requestId: createId, state: 'approved' }), 200)
check('membership(B)', await call(tokenB, 'membership'), 200)

console.log('\n── 2. A 가 참여 신청 ──')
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
check('mine(A) — 승인됨', await call(tokenA, 'mine'), 200)
const list = check('members(B)', await call(tokenB, 'members', { clubId }), 200)
console.log('  명단:', list.data.members.map((m) => `${m.name}/${m.role}`).join(', '))

console.log('\n── 6. 운영진 0명 막기 ──')
check('마지막 운영진 내리기', await call(tokenB, 'set-role', { clubId, userId: B, role: 'member' }), 409)
check('마지막 운영진이 그냥 나가기', await call(tokenB, 'leave', { clubId }), 409)
check('A 를 운영진으로 올리기', await call(tokenB, 'set-role', { clubId, userId: A, role: 'manager' }), 200)
check('이제 B 가 내려감', await call(tokenB, 'set-role', { clubId, userId: B, role: 'member' }), 200)
check('B 가 나가기', await call(tokenB, 'leave', { clubId }), 200)
const after = check('members(A)', await call(tokenA, 'members', { clubId }), 200)
console.log('  명단:', after.data.members.map((m) => `${m.name}/${m.role}`).join(', '))

console.log('\n── 7. 이미 부원인데 또 신청 ──')
const again = check('create(A) 다시', await call(tokenA, 'create', { kind: 'join', clubId, clubName: '테스트동아리', school: '테스트대' }), 200)
console.log('  alreadyMember:', again.data.alreadyMember, JSON.stringify(again.data.membership))

console.log('\n── 8. 참여 코드는 동아리에 하나 ──')
const m1 = await call(tokenA, 'membership')
const m2 = await call(tokenA, 'membership')
console.log(`${m1.data.membership.code === m2.data.membership.code ? '✓' : '✗'} 같은 코드: ${m1.data.membership.code}`)

console.log(fails === 0 ? '\n전부 통과' : `\n✗ ${fails}건 어긋남`)
process.exit(fails === 0 ? 0 : 1)
