/**
 * 찜이 **계정을 따라가는지** 봅니다.
 *
 * 찜은 기기 안(localStorage)에만 있어서, 폰에서 찜하고 노트북으로 로그인하면
 * 하나도 안 보였습니다. 이제 로그인한 사람의 찜은 서버에도 남습니다. 여기서
 * 보는 것은 둘입니다.
 *
 *   1. 서버 — 내 것만 읽고 고친다, 틀린 id 와 상한을 넘는 것은 안 받는다
 *   2. 앱   — 기기 둘이 같은 목록을 본다, 다른 기기에서 뺀 찜이 되살아나지
 *             않는다, 계정이 바뀌어도 찜이 섞이지 않는다, 끊겨도 잃지 않는다
 *
 *   node --import ./scripts/club-join/register.mjs scripts/club-join/test-likes.mjs
 *
 * 비밀값은 여기서 직접 정합니다. `.env` 는 읽지 않고, Firestore 는 메모리
 * 흉내를 씁니다 (stub-firestore.mjs). 앱 쪽은 진짜 `likes.ts` 를 그대로
 * 불러옵니다. 브라우저가 주는 것(localStorage · fetch · window)만 흉내를 두고,
 * fetch 는 서버 함수를 바로 부릅니다.
 */
process.env.SESSION_TOKEN_SECRET = 'local-test-secret-for-likes'
process.env.ADMIN_TOKEN_SECRET = 'local-test-secret-for-likes'

const SERVER = new URL('../../server/lib/', import.meta.url).href
const APP = new URL('../../src/new/lightui/', import.meta.url).href
const { handleClubEventsRequest } = await import(`${SERVER}clubEventsApi.js`)
const { handleClubJoinsRequest } = await import(`${SERVER}clubJoinsApi.js`)
const { issueSessionToken } = await import(`${SERVER}sessionToken.js`)
const { issueAdminToken } = await import(`${SERVER}adminToken.js`)
const { LIKES_MAX } = await import(`${SERVER}userRecord.js`)

const A = 'kakao_likes_a'
const B = 'kakao_likes_b'
const tokenA = issueSessionToken(A)
const tokenB = issueSessionToken(B)

async function callAny(handler, token, action, body = {}) {
  const req = { method: 'POST', headers: { authorization: token ? `Bearer ${token}` : '' }, body: { action, ...body } }
  let out = {}
  const res = {
    status(code) { out.status = code; return res },
    json(data) { out.data = data; return res },
  }
  await handler(req, res)
  return out
}
const callEv = (token, action, body) => callAny(handleClubEventsRequest, token, action, body)
const callJoin = (token, action, body) => callAny(handleClubJoinsRequest, token, action, body)

let fails = 0

function check(label, r, want) {
  const ok = r.status === want
  if (!ok) fails++
  console.log(`${ok ? '✓' : '✗'} ${label}  →  ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`)
  return r
}

/** 값이 같은지. 목록은 순서까지 봅니다 */
function same(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(`${ok ? '✓' : '✗'} ${label}  →  ${JSON.stringify(got)}${ok ? '' : `  (바란 것 ${JSON.stringify(want)})`}`)
}

/** 서버에 적힌 그 사람의 찜 */
async function onServer(uid) {
  return (await callEv(issueSessionToken(uid), 'my-likes')).data.likes
}

/* ═══════════════════════ 1. 서버 ═══════════════════════ */

console.log('\n── 1. 쪽지가 있어야 열린다 ──')
check('쪽지 없이 읽기', await callEv(null, 'my-likes'), 401)
check('쪽지 없이 고치기', await callEv(null, 'my-likes-update', { add: ['glow'] }), 401)
check('틀린 쪽지', await callEv('abc.def', 'my-likes'), 401)
// 운영자 쪽지는 사람이 아닙니다. 누구의 찜도 열지 못합니다
check('운영자 쪽지로 읽기', await callEv(issueAdminToken(), 'my-likes', { uid: A }), 401)

console.log('\n── 2. 더하고 빼기 ──')
same('처음에는 빈 목록', (check('읽기(A)', await callEv(tokenA, 'my-likes'), 200)).data.likes, [])
same('찜하기', (await callEv(tokenA, 'my-likes-update', { add: ['glow', 'lexa-melodic'] })).data.likes, ['glow', 'lexa-melodic'])
same('같은 것을 또 보내도 그대로', (await callEv(tokenA, 'my-likes-update', { add: ['glow'] })).data.likes, ['glow', 'lexa-melodic'])
same('빼기', (await callEv(tokenA, 'my-likes-update', { remove: ['glow'] })).data.likes, ['lexa-melodic'])
same('없는 것을 빼도 그대로', (await callEv(tokenA, 'my-likes-update', { remove: ['glow'] })).data.likes, ['lexa-melodic'])
same('한글 id 와 번호 붙은 id', (await callEv(tokenA, 'my-likes-update', { add: ['겨울-공연_mabc123'] })).data.likes, ['lexa-melodic', '겨울-공연_mabc123'])
same('다시 읽어도 같다', await onServer(A), ['lexa-melodic', '겨울-공연_mabc123'])

console.log('\n── 3. 받지 않는 것 ──')
const junk = await callEv(tokenA, 'my-likes-update', {
  add: ['a b', '../users', 'x'.repeat(121), '', 42, null, { id: 'glow' }, '<script>'],
})
same('글자·길이가 틀린 id 는 안 적힌다', junk.data.likes, ['lexa-melodic', '겨울-공연_mabc123'])
same('빠진 수를 알려 준다', junk.data.skipped, 8)
check('목록이 아닌 것', await callEv(tokenA, 'my-likes-update', { add: 'glow' }), 400)
check('상한보다 긴 목록', await callEv(tokenA, 'my-likes-update', { add: Array.from({ length: LIKES_MAX + 1 }, (_, i) => `s${i}`) }), 400)

console.log('\n── 4. 남의 찜에는 닿지 않는다 ──')
same('B 는 빈 목록', await onServer(B), [])
// 몸통에 남의 id 를 적어도 쪽지의 사람 것만 고칩니다
await callEv(tokenB, 'my-likes-update', { uid: A, userId: A, add: ['b-only'], remove: ['lexa-melodic'] })
same('B 가 고친 것은 B 것', await onServer(B), ['b-only'])
same('A 것은 그대로', await onServer(A), ['lexa-melodic', '겨울-공연_mabc123'])
same('읽을 때도 몸통의 id 는 안 본다', (await callEv(tokenB, 'my-likes', { uid: A, userId: A })).data.likes, ['b-only'])

console.log('\n── 5. 한 사람당 상한 ──')
const C = 'kakao_likes_c'
const tokenC = issueSessionToken(C)
const full = await callEv(tokenC, 'my-likes-update', { add: Array.from({ length: LIKES_MAX }, (_, i) => `show-${i}`) })
same('상한까지는 받는다', full.data.likes.length, LIKES_MAX)
const over = await callEv(tokenC, 'my-likes-update', { add: ['one-more'] })
same('넘는 것은 안 받는다', [over.status, over.data.likes.length, over.data.likes.includes('one-more'), over.data.skipped], [200, LIKES_MAX, false, 1])
const swap = await callEv(tokenC, 'my-likes-update', { remove: ['show-0'], add: ['one-more'] })
same('하나 빼면 하나 들어간다', [swap.data.likes.length, swap.data.likes.includes('one-more'), swap.data.likes.includes('show-0')], [LIKES_MAX, true, false])

console.log('\n── 6. 프로필과 한 줄에 살아도 서로 안 지운다 ──')
// 메일로 들어온 사람은 프로필을 저장하기 전까지 줄이 없습니다. 찜이 먼저 줄을 만듭니다
const D = 'email:likes-test@example.com'
const tokenD = issueSessionToken(D)
await callEv(tokenD, 'my-likes-update', { add: ['glow'] })
check('찜이 먼저 생긴 줄에 프로필 저장', await callJoin(tokenD, 'me-save', { nickname: '찜먼저', school: '테스트대' }), 200)
same('프로필을 저장해도 찜이 남는다', await onServer(D), ['glow'])
await callEv(tokenD, 'my-likes-update', { add: ['lexa-melodic'] })
const meD = await callJoin(tokenD, 'me')
same('찜을 고쳐도 프로필이 남는다', [meD.data.user?.nickname, meD.data.user?.school], ['찜먼저', '테스트대'])

/* ═══════════════════════ 2. 앱 ═══════════════════════ */

/*
  `likes.ts` 는 타입스크립트입니다. Node 가 타입을 떼고 읽어 줄 수 있을 때만
  돌립니다 (22.18 부터 기본). 못 읽는 Node 에서는 서버 쪽만 보고 끝냅니다.
*/
if (!process.features.typescript) {
  console.log('\n(이 Node 는 .ts 를 바로 못 읽어서 앱 쪽 시험은 건너뜁니다 — Node 22.18 이상에서 돌려 주세요)')
  console.log(fails === 0 ? '\n서버 쪽 통과' : `\n✗ ${fails}건 어긋남`)
  process.exit(fails === 0 ? 0 : 1)
}

/** 기기 하나의 저장소 */
class Storage {
  #map = new Map()
  get length() { return this.#map.size }
  key(i) { return [...this.#map.keys()][i] ?? null }
  getItem(k) { return this.#map.has(k) ? this.#map.get(k) : null }
  setItem(k, v) { this.#map.set(k, String(v)) }
  removeItem(k) { this.#map.delete(k) }
  keys() { return [...this.#map.keys()] }
}

function pickDevice(storage) {
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
}

/** 창이 받는 일(online · focus). 앱을 다시 열 때마다 비웁니다 */
let handlers = {}
globalThis.window = {
  addEventListener(name, fn) { (handlers[name] ||= []).push(fn) },
}

let online = true
let slow = 0
/** 앱이 서버에 보낸 동작들 — 「쓰지 않았다」 를 볼 때 씁니다 */
let sent = []
globalThis.fetch = async (path, init) => {
  if (!online) throw new TypeError('fetch failed')
  if (slow) await new Promise((r) => setTimeout(r, slow))
  const { action, ...body } = JSON.parse(init.body)
  sent.push(action)
  const bearer = (init.headers.Authorization || '').replace(/^Bearer /, '')
  const out = await callAny(path === '/api/club-events' ? handleClubEventsRequest : handleClubJoinsRequest, bearer, action, body)
  return { ok: out.status >= 200 && out.status < 300, status: out.status, text: async () => JSON.stringify(out.data) }
}

const { saveSession, signOut } = await import(`${APP}auth/kakao.ts`)
const { saveAuthToken, getAuthToken } = await import(`${APP}auth/bandyApi.ts`)

/** 로그인 — 진짜 로그인이 하는 두 가지(쪽지 저장, 로그인 저장)를 그대로 합니다 */
function login(uid, token = issueSessionToken(uid)) {
  saveAuthToken(token)
  saveSession({ id: uid, provider: 'kakao', nickname: '', school: '', department: '', initial: '', role: 'member' })
}

/**
 * 앱이 서버와 다 맞출 때까지 기다립니다.
 *
 * 여기서 `syncLikes()` 를 불러 주지 않습니다. 불러 주면 앱이 스스로 맞추러
 * 가지 않아도 시험이 통과합니다. 하트를 누르거나 로그인을 알아챘을 때 앱이
 * 알아서 가는지를 보려는 것이라 기다리기만 합니다.
 */
function settle() {
  return new Promise((r) => setTimeout(r, slow ? 80 : 25))
}

let opened = 0
/** 앱을 엽니다. 열 때마다 `likes.ts` 를 새로 읽으므로 메모리에 든 것은 없습니다 */
async function open(storage) {
  pickDevice(storage)
  handlers = {}
  const app = await import(`${APP}likes.ts?open=${++opened}`)
  await settle()
  return app
}

const phone = new Storage()
const laptop = new Storage()

console.log('\n── 7. 로그인 안 한 사람은 기기에만 ──')
let app = await open(phone)
app.toggleLike('glow')
app.toggleLike('alive-night')
await settle()
same('기기에 찜이 남는다', app.getLikes(), ['glow', 'alive-night'])
same('서버를 부르지 않는다', sent, [])

console.log('\n── 8. 로그인하면 기기의 찜이 그 계정으로 올라간다 (처음 한 번) ──')
const E = 'kakao_likes_e'
login(E)
app.getLikes() // 화면이 다시 그려지며 읽는 자리 — 여기서 로그인을 알아챕니다
await settle()
same('서버에 올라갔다', await onServer(E), ['glow', 'alive-night'])
same('기기도 같다', app.getLikes(), ['glow', 'alive-night'])

console.log('\n── 9. 다른 기기에서 로그인하면 같은 목록 ──')
pickDevice(laptop)
login(E)
let lap = await open(laptop)
same('노트북에서도 보인다', lap.getLikes(), ['glow', 'alive-night'])

console.log('\n── 10. 다른 기기에서 뺀 찜은 되살아나지 않는다 ──')
lap.toggleLike('glow')
await settle()
same('노트북에서 뺐다', await onServer(E), ['alive-night'])
same('폰에는 아직 옛 목록이 적혀 있다', JSON.parse(phone.getItem('bandy.lightui.likes')), ['glow', 'alive-night'])
sent = []
app = await open(phone)
same('폰을 다시 열면 서버 목록을 따른다', app.getLikes(), ['alive-night'])
same('서버에 되살아나지 않았다', await onServer(E), ['alive-night'])
same('폰은 읽기만 했다', sent.includes('my-likes-update'), false)

console.log('\n── 11. 끊겼을 때 ──')
online = false
app.toggleLike('seongsu-live')
app.toggleLike('alive-night')
await settle()
same('화면은 바로 바뀐다', app.getLikes(), ['seongsu-live'])
same('서버는 아직 모른다', await onServer(E), ['alive-night'])
app = await open(phone)
same('끊긴 채로 다시 열어도 기기 값이 남는다', app.getLikes(), ['seongsu-live'])
// 그사이 노트북에서 하나를 찜했습니다
online = true
pickDevice(laptop)
lap.toggleLike('daegu-heavy')
await settle()
pickDevice(phone)
handlers.online.forEach((fn) => fn())
await settle()
same('다시 붙으면 눌러 둔 것이 올라간다', await onServer(E), ['daegu-heavy', 'seongsu-live'])
same('노트북에서 찜한 것도 폰에 보인다', app.getLikes(), ['daegu-heavy', 'seongsu-live'])

console.log('\n── 12. 보내는 사이에 또 누른 것 ──')
slow = 5
app.toggleLike('busan-seomyeon')
await new Promise((r) => setTimeout(r, 2))
app.toggleLike('busan-gwangalli')
app.toggleLike('busan-seomyeon')
await settle()
slow = 0
same('마지막에 누른 대로 남는다', await onServer(E), ['daegu-heavy', 'seongsu-live', 'busan-gwangalli'])
same('기기도 같다', app.getLikes(), ['daegu-heavy', 'seongsu-live', 'busan-gwangalli'])

console.log('\n── 13. 로그아웃하지 않고 다른 계정으로 들어온다 ──')
const F = 'kakao_likes_f'
await callEv(issueSessionToken(F), 'my-likes-update', { add: ['sinchon-winter'] })
// E 가 끊긴 채로 하나를 더 눌러 둡니다. 이것이 F 에게 올라가면 안 됩니다
online = false
app.toggleLike('e-offline-only')
await settle()
online = true
const beforeE = await onServer(E)
login(F)
same('서버 대답을 기다리지 않고 앞사람의 하트부터 지운다', app.getLikes(), [])
await settle()
same('F 의 서버 목록으로 바뀐다', app.getLikes(), ['sinchon-winter'])
same('F 의 서버에 E 의 찜이 안 섞였다', await onServer(F), ['sinchon-winter'])
same('E 의 서버는 그대로', await onServer(E), beforeE)

console.log('\n── 14. 로그아웃한 뒤 다음 사람 ──')
signOut()
same('기기에 찜이 안 남는다', phone.keys().filter((k) => k.includes('likes')), [])
app = await open(phone)
same('로그인 전에는 빈 목록', app.getLikes(), [])
const G = 'kakao_likes_g'
login(G)
app.getLikes()
await settle()
same('다음 사람에게 앞사람의 찜이 안 간다', await onServer(G), [])
// 로그아웃한 기기에서 로그인 없이 찜한 것은, 그다음 로그인한 사람이 누른 것입니다
signOut()
app = await open(phone)
app.toggleLike('glow')
login(E)
app.getLikes()
await settle()
same('로그인 전에 누른 것은 그 계정에 더해진다', await onServer(E), [...beforeE, 'glow'])
same('F 와 G 는 그대로', [await onServer(F), await onServer(G)], [['sinchon-winter'], []])

console.log('\n── 15. 기기의 쪽지가 다른 사람 것일 때 ──')
// 쪽지를 못 받은 채 다른 계정으로 들어온 기기 — 쪽지는 E, 기기가 아는 로그인은 H
const tablet = new Storage()
pickDevice(tablet)
const H = 'kakao_likes_h'
let tab = await open(tablet)
tab.toggleLike('tablet-guest')
saveAuthToken(issueSessionToken(E))
saveSession({ id: H, provider: 'kakao', nickname: '', school: '', department: '', initial: '', role: 'member' })
const beforeE2 = await onServer(E)
sent = []
tab.getLikes()
await settle()
tab.toggleLike('tablet-h')
await settle()
same('남의 쪽지로는 쓰지 않는다', sent.includes('my-likes-update'), false)
same('E 의 서버는 그대로', await onServer(E), beforeE2)
same('H 의 서버에도 안 올라갔다', await onServer(H), [])
same('찜은 기기에 남는다', tab.getLikes(), ['tablet-guest', 'tablet-h'])

console.log('\n── 16. 쪽지가 만기됐을 때 ──')
const kiosk = new Storage()
pickDevice(kiosk)
const I = 'kakao_likes_i'
login(I)
let kio = await open(kiosk)
kio.toggleLike('glow')
await settle()
same('올라갔다', await onServer(I), ['glow'])
// 만기된 쪽지 — 서버가 못 읽는 값입니다
kiosk.setItem('bandy.lightui.token', 'expired.token')
kio = await open(kiosk)
kio.toggleLike('alive-night')
await settle()
same('기기 값은 남는다', kio.getLikes(), ['glow', 'alive-night'])
same('못 쓰는 쪽지는 버려진다', getAuthToken(), null)
same('서버는 아직 모른다', await onServer(I), ['glow'])
login(I)
// 화면으로 돌아오는 순간 — 올릴 것이 남아 있으면 그때 올립니다
handlers.focus.forEach((fn) => fn())
await settle()
same('다시 로그인하면 올라간다', await onServer(I), ['glow', 'alive-night'])

console.log(fails === 0 ? '\n전부 통과' : `\n✗ ${fails}건 어긋남`)
process.exit(fails === 0 ? 0 : 1)
