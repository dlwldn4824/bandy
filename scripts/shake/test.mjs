/**
 * 맞대고 흔들기가 두 사람 사이에서 끝까지 도는지 봅니다.
 *
 *   npm run test:shake
 *
 * 실제 키도 실제 데이터도 쓰지 않습니다 — 가입 시험의 메모리 흉내를 같이
 * 씁니다. 흔들림도 흉내 낸 것입니다 (fake.mjs).
 */
process.env.SESSION_TOKEN_SECRET = 'local-test-secret-for-shake'
process.env.ADMIN_TOKEN_SECRET = 'local-test-secret-for-shake'

const BASE = new URL('../../server/lib/', import.meta.url).href
const { handleShakeRequest, removeMeetingsOf, SIGN_COUNT } = await import(`${BASE}shakeApi.js`)
const { issueSessionToken } = await import(`${BASE}sessionToken.js`)
const { getAdminDb } = await import(`${BASE}firebaseAdmin.js`)
const { crewDocId } = await import(`${BASE}bandyCore.js`)
const { motion, record, seeded } = await import('./fake.mjs')
const { readFileSync } = await import('node:fs')

const db = getAdminDb()
const r = seeded(7)
let failed = 0
let ran = 0
const ok = (what, cond, detail) => {
  ran++
  if (!cond) failed++
  console.log(`  ${cond ? '✓' : '✗'} ${what}${cond ? '' : `\n      ${JSON.stringify(detail)}`}`)
}

async function call(uid, action, body = {}) {
  const out = {}
  const res = {
    status: (code) => ((out.status = code), res),
    json: (data) => ((out.data = data), res),
  }
  const authorization = uid ? `Bearer ${issueSessionToken(uid)}` : ''
  await handleShakeRequest({ method: 'POST', headers: { authorization }, body: { action, ...body } }, res)
  return { code: out.status, ...out.data }
}
/** 한 번의 흔들림을 여러 사람이 보냅니다 */
const shaken = (move, gyro = true) => ({ ...record(move, r, { slip: 0.03, gyro }), endAt: Date.now() })
const start = (uid, move, eventId = 'show1') => call(uid, 'start', { eventId, ...shaken(move) })
const tries = async () => (await db.collection('shakeSessions').get()).docs.map((d) => d.data())
const clear = async () => {
  for (const col of ['shakeSessions', 'rateLimits'])
    for (const d of (await db.collection(col).get()).docs) await db.collection(col).doc(d.id).delete()
}
async function meet(a, b, eventId = 'show1') {
  const m = motion(r)
  await start(a, m, eventId)
  const second = await start(b, m, eventId)
  await call(a, 'answer', { matchId: second.matchId, yes: true })
  return call(b, 'answer', { matchId: second.matchId, yes: true })
}

const crew = 'kakao_1'
const guest = 'kakao_2'
const friend = 'email:friend@example.com'
const outsider = 'kakao_9'
for (const [id, nickname] of [[crew, '민지'], [guest, '서윤'], [friend, '준호'], [outsider, '밴디 사용자']])
  await db.collection('users').doc(id).set({ id, nickname })
for (const id of ['show1', 'show2']) {
  await db.collection('clubEvents').doc(id).set({ title: `공연 ${id}`, clubName: '멜로딕', poster: 'https://x.test/p.jpg', startsAt: 1 })
  await db.collection('eventCrew').doc(crewDocId(id, crew)).set({ eventId: id, userId: crew })
}
await db.collection('eventReservations').doc('t1').set({ eventId: 'show1', userId: guest, payState: 'entered' })
await db.collection('eventReservations').doc('t2').set({ eventId: 'show1', userId: outsider, payState: 'confirmed' })

console.log('\n공연진과 관객이 같이 흔듭니다')
{
  const m = motion(r)
  const a = await start(crew, m)
  ok('먼저 보낸 쪽은 기다린다', a.state === 'waiting' && a.tryId, a)
  const b = await start(guest, m)
  ok('나중 쪽은 바로 짝이 나온다', b.state === 'matched' && b.tryId, b)
  const a2 = await call(crew, 'status', { tryId: a.tryId })
  ok('두 화면의 그림이 같다', a2.sign === b.sign && b.sign >= 0 && b.sign < SIGN_COUNT, [a2, b])
  ok('수락 전에는 이름이 없다', !JSON.stringify([a2, b]).match(/민지|서윤|kakao_/), [a2, b])
  ok('짝을 찾으면 흔든 기록은 지워진다', (await tries()).every((t) => !t.turn?.length && !t.push?.length), await tries())
  const y1 = await call(crew, 'answer', { matchId: b.matchId, yes: true })
  ok('한 사람만 수락하면 만남이 없다', y1.state === 'matched' && y1.answered && (await call(crew, 'list')).meetings.length === 0, y1)
  const y1again = await call(crew, 'answer', { matchId: b.matchId, yes: true })
  ok('같은 사람이 두 번 눌러도 한 사람 몫이다', y1again.state === 'matched', y1again)
  const spy = await call(outsider, 'answer', { matchId: b.matchId, yes: true })
  ok('남이 대신 답할 수 없다', spy.state === 'expired', spy)
  const y2 = await call(guest, 'answer', { matchId: b.matchId, yes: true })
  ok('둘 다 수락하면 상대 이름이 나온다', y2.state === 'made' && y2.meeting.friendName === '민지' && y2.meeting.myName === '서윤', y2)
  const a3 = await call(crew, 'status', { tryId: a.tryId })
  ok('먼저 수락한 쪽에도 나온다', a3.state === 'made' && a3.meeting.friendName === '서윤', a3)
  ok('파동은 50칸, 0~100', y2.meeting.myWave.length === 50 && Math.max(...y2.meeting.friendWave) === 100, y2.meeting)
  ok('내 파동과 상대 파동이 서로 바뀌지 않는다', `${a3.meeting.myWave}` === `${y2.meeting.friendWave}`, [a3, y2])
  ok('상대의 로그인 id 는 안 나간다', !JSON.stringify([a3, y2]).includes('kakao_'), y2)
}

console.log('\n동시에 보냅니다')
{
  let both = 0
  for (let i = 0; i < 30; i++) {
    await clear()
    const m = motion(r)
    const [a, b] = await Promise.all([start(crew, m), start(guest, m)])
    const [a2, b2] = await Promise.all([a, b].map((x, k) => call(k ? guest : crew, 'status', { tryId: x.tryId })))
    if (a2.state === 'matched' && a2.matchId === b2.matchId) both++
  }
  ok('30번 모두 같은 짝 하나로 이어진다', both === 30, both)
}

console.log('\n회전 센서가 없는 폰')
{
  await clear()
  const m = motion(r)
  await call(crew, 'start', { eventId: 'show2', ...shaken(m, false) })
  const b = await start(guest, m, 'show2')
  ok('회전 센서가 있는 폰과 이어진다', b.state === 'matched', b)
  ok('실제 서비스에서는 점수를 내주지 않는다', !('test' in b), b)
  await call(crew, 'answer', { matchId: b.matchId, yes: true })
  const made = await call(guest, 'answer', { matchId: b.matchId, yes: true })
  ok('파동도 둘 다 남는다', [made.meeting.myWave, made.meeting.friendWave].every((w) => w.length === 50 && Math.max(...w) === 100), made)
  await db.collection('showMeetings').doc(made.meeting.id).delete()
  await clear()
  await call(crew, 'start', { eventId: 'show2', ...shaken(motion(r), false) })
  const c = await start(guest, motion(r), 'show2')
  ok('따로 흔들었으면 안 잇는다', c.state === 'waiting', c)
}

console.log('\n이으면 안 되는 경우')
{
  await clear()
  await start(crew, motion(r))
  ok('따로 흔든 사람은 안 잇는다', (await start(guest, motion(r))).state === 'waiting')
  await clear()
  let m = motion(r)
  await start(crew, m, 'show2')
  ok('다른 공연이면 안 잇는다', (await start(guest, m)).state === 'waiting')
  await clear()
  await start(outsider, m)
  ok('둘 다 입장이 확인되지 않으면 안 잇는다', (await start(friend, m)).state === 'need_entry')
  await clear()
  await start(guest, m)
  ok('한 명만 입장이 확인돼도 잇는다', (await start(outsider, m)).state === 'matched')
  await clear()
  // 셋이 똑같이 흔든 자리: 기다리는 둘이 다 닮았으면 고르지 않습니다
  for (const uid of [friend, outsider])
    await db.collection('shakeSessions').doc(`t_${uid}`).set({ kind: 'try', eventId: 'show1', uid, here: false, matchId: '', expiresAt: Date.now() + 9000, ...shaken(m) })
  ok('비슷한 사람이 둘이면 고르지 않는다', (await start(crew, m)).state === 'unclear')
  await clear()
  m = motion(r)
  const a = await start(crew, m)
  const b = await start(guest, m)
  await call(crew, 'answer', { matchId: b.matchId, yes: true })
  await call(guest, 'answer', { matchId: b.matchId, yes: false })
  ok('한 사람이 아니라고 하면 끝난다', (await call(crew, 'status', { tryId: a.tryId })).state === 'declined')
}

console.log('\n잘못된 요청')
{
  await clear()
  const good = shaken(motion(r))
  ok('로그인하지 않으면 401', (await call('', 'start', { eventId: 'show1', ...good })).code === 401)
  ok('없는 공연은 404', (await call(crew, 'start', { eventId: 'nope', ...good })).code === 404)
  ok('가만히 있던 기록은 거절', (await call(crew, 'start', { eventId: 'show1', turn: Array(150).fill(1), push: Array(150).fill(98), endAt: Date.now() })).code === 400)
  ok('길이가 다른 기록은 거절', (await call(crew, 'start', { eventId: 'show1', turn: [500], push: [500], endAt: Date.now() })).code === 400)
  ok('오래된 기록은 거절', (await call(crew, 'start', { eventId: 'show1', ...good, endAt: Date.now() - 60000 })).code === 400)
  const mine = await start(crew, motion(r))
  ok('남의 기록 상태는 못 본다', (await call(guest, 'status', { tryId: mine.tryId })).state === 'expired')
  const stopped = await call(crew, 'status', { tryId: mine.tryId, stop: true })
  ok('그만 기다리면 흔든 기록이 지워진다', stopped.state === 'expired' && (await tries()).length === 0, await tries())
  let last
  for (let i = 0; i < 31; i++) last = await start(crew, motion(r))
  ok('10분에 30번을 넘기면 막는다', last.code === 429, last)
}

console.log('\n만난 사람')
{
  await clear()
  await meet(crew, friend)
  await meet(crew, friend)
  ok('같은 공연에서 두 번 만나도 하나다', (await call(friend, 'list')).meetings.length === 1)
  await meet(crew, friend, 'show2')
  const list = (await call(friend, 'list')).meetings
  ok('다른 공연에서 또 만나면 함께한 공연 2번', list.length === 2 && list.every((x) => x.times === 2), list)
  ok('이름을 안 정한 사람은 비워 둔다', (await meet(crew, outsider)).meeting.myName === '')
  await call(friend, 'remove', { friendId: list[0].friendId })
  const left = (await call(crew, 'list')).meetings.map((x) => x.friendName)
  ok('지우면 그 사람만 양쪽에서 사라진다', left.length === 2 && !left.includes('준호') && (await call(friend, 'list')).meetings.length === 0, left)
  await removeMeetingsOf(db, crew)
  ok('계정을 지우면 상대 목록에도 안 남는다', (await call(guest, 'list')).meetings.length === 0)
}

console.log('\n흔든 두 사람을 가려내는가 (화면 코드 그대로)')
{
  const { createShakeCatcher } = await import('../../src/new/lightui/people/shakeSense.ts')
  const { isMatch, likeness } = await import(`${BASE}shakeMatch.js`)
  const { listenTo } = await import('./fake.mjs')
  const count = (n, second, late, gyro = true) => {
    let hit = 0
    for (let i = 0; i < n; i++) {
      const m = motion(r)
      const a = listenTo(createShakeCatcher, m, r, { press: -3 })
      const b = listenTo(createShakeCatcher, second(m), r, { press: late, gyro })
      if (a && b && isMatch(likeness(a, b))) hit++
    }
    return hit
  }
  const late = count(200, (m) => m, 0)
  ok('한 명이 흔들기 시작할 때 눌러도 이어진다 (200번 중 190번 이상)', late >= 190, late)
  const wrong = count(1000, () => motion(r), -3)
  ok('남남이 동시에 흔들기 시작해도 안 잇는다 (1000번 중 3번 이하)', wrong <= 3, wrong)
  const plain = count(200, (m) => m, -1.5, false)
  ok('한 대에 회전 센서가 없어도 이어진다 (200번 중 160번 이상)', plain >= 160, plain)
  const plainWrong = count(1000, () => motion(r), -1.5, false)
  ok('회전 센서가 없어도 남남은 안 잇는다 (1000번 중 5번 이하)', plainWrong <= 5, plainWrong)
  const zero = createShakeCatcher()
  const still = record(motion(r), r)
  let got = null
  for (let i = 0; i < 400 && !got; i++) got = zero(i * 20, { turn: 0, push: still.push[i % 100] })
  ok('회전을 0 으로만 주는 폰은 가속도로 본다', got && got.turn.length === 0 && got.push.length > 0, got)
}

console.log('\n화면과 서버가 같은 값을 쓰는가')
{
  const ui = readFileSync(new URL('../../src/new/lightui/people/shake.ts', import.meta.url), 'utf8')
  ok('그림 개수', (ui.match(/\{ mark: /g) || []).length === SIGN_COUNT)
}

console.log(failed ? `\n${ran}개 중 ${failed}개 실패` : `\n${ran}개 모두 통과`)
process.exit(failed ? 1 : 0)
