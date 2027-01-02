/*
  밴디 분석 대시보드 — 이 컴퓨터에서만 열립니다(http://127.0.0.1:5199).
  사이트에는 이 화면이 없습니다. 읽기만 하고, 새로고침할 때마다 다시 읽습니다.
  실행: npm run dashboard   (키는 scripts/firebaseKey.mjs 와 같은 방식으로 찾습니다)
*/
import http from 'node:http'
import process from 'node:process'
import { openDb } from './firebaseKey.mjs'
import { birthDateProblem, manAge } from '../server/lib/bandyCore.js'

const PORT = Number(process.env.DASHBOARD_PORT) || 5199
const DAY = 86400000
// shortcut: 최근 5000건만 읽습니다. 하루 기록이 수천 건을 넘으면 날짜로 걸러 읽도록 바꿀 것
const EVENT_LIMIT = 5000
const USER_LIMIT = 5000

const db = await openDb()

const ms = (v) => (typeof v?.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : typeof v === 'string' ? Date.parse(v) || 0 : Number(v) || 0)
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const day = (t) => (t ? new Date(t).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) : '—')
const when = (t) => (t ? new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—')
const ID_AFTER = new Set(['club', 'show', 'ticket', 't', 'invite', 'j', 'clubs', 'shows', 'join'])
/** 화면 주소의 id 는 묶습니다 — /ui/show/abc123/book → /ui/show/:id/book */
export function normPath(path) {
  const parts = String(path || '/').split('/')
  return parts.map((p, i) => (i > 0 && (ID_AFTER.has(parts[i - 1]) || /\d{3,}|^[A-Za-z0-9_-]{20,}$/.test(p)) && p ? ':id' : p)).join('/')
}
/** 만 나이 — 생년월일이 없거나 이상하면 null */
const ageOf = (u) => (u.birthDate && !birthDateProblem(u.birthDate) ? manAge(u.birthDate) : null)
function ageBand(age) {
  if (age === null) return '모름'
  if (age < 20) return '10대'
  if (age < 25) return '20~24'
  if (age < 30) return '25~29'
  if (age < 40) return '30대'
  return '40대 이상'
}
const WHO = { student: '대학생', alumni: '졸업생', worker: '직장인', other: '그 외' }

function count(list, keyOf) {
  const m = new Map()
  for (const x of list) {
    const k = keyOf(x)
    if (k === null || k === undefined) continue
    m.set(k, (m.get(k) || 0) + 1)
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}
function bars(title, rows, top = 15) {
  const max = Math.max(1, ...rows.map((r) => r[1]))
  const body = rows.length
    ? rows.slice(0, top).map(([k, n]) => `<div class="bar"><span class="bar__k">${esc(k)}</span><span class="bar__t"><i style="width:${(n / max) * 100}%"></i></span><b>${n}</b></div>`).join('')
    : '<p class="empty">아직 기록이 없습니다</p>'
  return `<section class="card"><h3>${esc(title)}</h3>${body}</section>`
}
function table(title, head, rows) {
  const body = rows.length ? rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}" class="empty">아직 기록이 없습니다</td></tr>`
  return `<section class="card wide"><h3>${esc(title)}</h3><div class="scroll"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div></section>`
}
function funnel(title, steps) {
  const first = steps[0]?.[1] || 0
  return `<section class="card"><h3>${esc(title)}</h3>${steps
    .map(([k, n]) => `<div class="bar"><span class="bar__k">${esc(k)}</span><span class="bar__t"><i style="width:${first ? (n / first) * 100 : 0}%"></i></span><b>${n}</b><small>${pct(n, first)}</small></div>`)
    .join('')}<p class="note">사람 수(기기 기준) · 최근 30일</p></section>`
}

async function render() {
  const now = Date.now()
  const users = (await db.collection('users').limit(USER_LIMIT).get()).docs.map((d) => ({ id: d.id, ...d.data() }))
  const events = (await db.collection('analytics_events').orderBy('timestamp', 'desc').limit(EVENT_LIMIT).get()).docs
    .map((d) => d.data())
    // 옛 앱(/old)의 기록도 같은 모음에 있습니다 — 새 앱이 남긴 것만 셉니다
    .filter((e) => e.userRole === 'lightui' && now - ms(e.timestamp) < 30 * DAY)

  // 동아리와 부원 — 누가 어느 동아리에 들어가 있는지
  const clubName = new Map((await db.collection('clubs').select('name').get()).docs.map((d) => [d.id, d.data().name || d.id]))
  const memberRows = (await db.collection('clubMembers').select('userId', 'clubId').get()).docs.map((d) => d.data())
  const clubsOf = new Map()
  for (const m of memberRows) clubsOf.set(m.userId, [...(clubsOf.get(m.userId) || []), clubName.get(m.clubId) || m.clubId])

  // 알림을 켠 기기는 서버에 토큰이 남고, 홈 화면에 깔아서 연 기기는 사용 기록의 deviceType 이 '-app' 으로 끝납니다
  const pushRows = (await db.collection('pushTokens').select('userId').get()).docs.map((d) => d.data().userId)
  // shortcut: 2만 건까지만 읽습니다, 앱으로 연 기록이 그보다 많아지면 날짜로 끊어 읽기
  const appRows = (await db.collection('analytics_events').where('deviceType', 'in', ['mobile-app', 'desktop-app']).select('clientId', 'userId', 'userRole').limit(20000).get()).docs
    .map((d) => d.data())
    .filter((e) => e.userRole === 'lightui')
  const uniq = (list) => new Set(list.filter(Boolean)).size

  const people = (name) => new Set(events.filter((e) => e.eventName === name).map((e) => e.clientId)).size
  const joined = users.map((u) => ms(u.createdAt))
  const today = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }) + 'T00:00:00+09:00').getTime()
  const done = users.filter((u) => u.onboarded).length
  const named = users.filter((u) => u.realName).length
  const logins = users.reduce((n, u) => n + (Number(u.loginCount) || 0), 0)
  const visitorsToday = new Set(events.filter((e) => ms(e.timestamp) >= today).map((e) => e.clientId)).size

  const stat = (k, v, sub = '') => `<div class="stat"><span>${esc(k)}</span><b>${esc(v)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`
  const summary = `<section class="stats">${[
    stat('가입자', `${users.length}명`),
    stat('오늘 가입', `${joined.filter((t) => t >= today).length}명`, `7일 ${joined.filter((t) => now - t < 7 * DAY).length}명`),
    stat('등록된 동아리', `${clubName.size}곳`, `동아리에 가입한 사람 ${clubsOf.size}명`),
    stat('가입 정보 완료', pct(done, users.length), `${done}명`),
    stat('실명 적음', pct(named, users.length), `${named}명`),
    stat('총 로그인', `${logins}번`),
    stat('오늘 방문', `${visitorsToday}명`, '기기 기준'),
    stat('앱으로 깔아서 연 사람', `${uniq(appRows.map((e) => e.userId))}명`, `기기 ${uniq(appRows.map((e) => e.clientId))}대 · 홈 화면에 추가`),
    stat('알림 켠 사람', `${uniq(pushRows)}명`, `기기 ${pushRows.length}대`),
  ].join('')}</section>`

  const ev = (name) => events.filter((e) => e.eventName === name)
  const clicks = ev('click')
  const clickRows = count(clicks, (e) => `${normPath(e.pagePath)} ␟ ${e.properties?.label || '?'}`)
    .slice(0, 30)
    .map(([k, n]) => {
      const [path, label] = k.split(' ␟ ')
      const who = new Set(clicks.filter((e) => normPath(e.pagePath) === path && (e.properties?.label || '?') === label).map((e) => e.clientId)).size
      return [path, label, n, who]
    })
  const missing = (name) => count(ev(name).flatMap((e) => e.properties?.missing || []), (x) => x)
  const MISSING = { nickname: '닉네임', realName: '실명', birthDate: '생년월일', who: '현재 신분', school: '학교·학과', phone: '휴대폰', email: '이메일', agreed: '약관 동의', name: '이름' }
  const label = (rows) => rows.map(([k, n]) => [MISSING[k] || k, n])

  // 홈의 「홈 화면에 추가」 · 「폰 알림 켜기」 안내가 닿는지 — 휴대폰 브라우저로 온 기기 기준
  const phones = (list) => new Set(list.filter((e) => e.deviceType === 'mobile').map((e) => e.clientId)).size
  const ASK_AT = ['/ui', '/ui/ticket/:id']
  const ASK = ['방법 보기', '알림 받기', '홈 화면에 두기', '홈 화면에 추가', '추가하기', 'Safari로 열기', '브라우저로 열기', 'Chrome으로 열기', '켜기', '나중에']
  const askRows = [
    ['휴대폰 브라우저로 온 기기', phones(ev('page_view'))],
    ['그중 안내가 있는 화면(홈 · 티켓)을 본 기기', phones(ev('page_view').filter((e) => ASK_AT.includes(normPath(e.pagePath))))],
    ...ASK.map((l) => [`「${l}」 누른 기기`, phones(clicks.filter((e) => ASK_AT.includes(normPath(e.pagePath)) && e.properties?.label === l))]),
  ]

  // 화면 안내(코치마크)를 끝까지 보는가. 「/ui/show/new」 는 normPath 가 :id 로 묶어 버려 원래 주소로 봅니다
  // shortcut: 버튼 글자로 세서 같은 화면에 「확인」 버튼이 또 생기면 섞입니다, 그때는 앱에서 안내 전용 기록을 보냅니다
  const coach = [['운영 탭', '/ui/console'], ['공연 만들기', '/ui/show/new'], ['입장 관리', '/ui/entry']]
    .map(([name, path]) => {
      const pressed = (...labels) => uniq(clicks.filter((e) => e.pagePath === path && labels.includes(e.properties?.label)).map((e) => e.clientId))
      return funnel(`화면 안내 · ${name}`, [['안내를 누른 기기', pressed('다음', '건너뛰기', '확인')], ['끝까지 봄 「확인」', pressed('확인')], ['「건너뛰기」로 닫음', pressed('건너뛰기')]])
    })
    .join('\n')

  const userRows = users
    .sort((a, b) => ms(b.createdAt) - ms(a.createdAt))
    .map((u) => [
      u.nickname || '(없음)',
      u.realName || '',
      u.phone || '',
      u.birthDate ? `${u.birthDate} (만 ${ageOf(u) ?? '?'}세)` : '',
      [u.school, u.department].filter(Boolean).join(' · ') || WHO[u.who] || '',
      clubsOf.has(u.id) ? `${clubsOf.get(u.id).length}곳 · ${clubsOf.get(u.id).join(', ')}` : '',
      String(u.id).startsWith('email:') ? '이메일' : '카카오',
      day(ms(u.createdAt)),
      Number(u.loginCount) || 0,
      when(ms(u.lastLoginAt)),
      u.onboarded ? '완료' : '미완료',
    ])

  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>밴디 대시보드</title><style>
:root{--bg:#fff;--fg:#111;--sub:#8a8a8f;--line:#ececef;--red:#e4483d;--soft:#fdecea}
*{box-sizing:border-box}body{margin:0;background:#f6f6f8;color:var(--fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;padding:24px max(16px,env(safe-area-inset-left))}
header{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:16px}h1{font-size:22px;margin:0}header small{color:var(--sub)}
header a{margin-left:auto;color:var(--red);font-weight:700;text-decoration:none}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px}
.stat,.card{background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.stat span{color:var(--sub);font-size:12px;display:block}.stat b{font-size:22px}.stat small{display:block;color:var(--sub);font-size:12px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}.wide{grid-column:1/-1}
h3{margin:0 0 10px;font-size:15px}h2{font-size:16px;margin:24px 0 10px}
.bar{display:grid;grid-template-columns:minmax(90px,38%) 1fr 44px 40px;align-items:center;gap:8px;padding:3px 0;font-size:13px}
.bar__k{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bar__t{background:#f1f1f3;border-radius:4px;height:10px;overflow:hidden}.bar__t i{display:block;height:100%;background:var(--red)}
.bar b{text-align:right}.bar small{color:var(--sub);text-align:right}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);white-space:nowrap}th{color:var(--sub);font-weight:600}
.empty,.note{color:var(--sub);font-size:12px}
</style></head><body>
<header><h1>밴디 대시보드</h1><small>${esc(new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }))} 기준 · 이 컴퓨터에서만 열립니다</small><a href="/">새로고침</a></header>
${summary}
<h2>가입자</h2><div class="grid">
${bars('학교별', count(users, (u) => u.school || WHO[u.who] || '안 적음'))}
${bars('현재 신분', count(users, (u) => WHO[u.who] || '안 적음'))}
${bars('동아리별 부원 수', count(memberRows, (m) => clubName.get(m.clubId) || m.clubId), 30)}
${bars('나이대 (만 나이)', count(users, (u) => ageBand(ageOf(u))))}
${bars('일별 가입', count(users, (u) => (ms(u.createdAt) ? new Date(ms(u.createdAt)).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }) : '날짜 없음')).sort((a, b) => b[0].localeCompare(a[0])), 30)}
${table('가입자 명단', ['닉네임', '실명', '전화번호', '생년월일', '학교 · 학과/구분', '가입한 동아리', '가입 방법', '가입일', '로그인', '마지막 로그인', '가입 정보'], userRows)}
</div>
<h2>어디서 막히나 <small class="note">— 사용 기록은 이번 배포부터 쌓입니다</small></h2><div class="grid">
${bars('설치 · 알림 안내가 닿는가', askRows)}
${coach}
${funnel('가입 흐름', [['앱 방문', people('page_view')], ['로그인 성공', people('login_done')], ['가입 화면 봄', people('signup_view')], ['「다음」 눌렀다 막힘', people('signup_blocked')], ['가입 완료', people('signup_done')]])}
${funnel('예매 흐름', [['예매 화면 봄', people('book_view')], ['빈 칸으로 막힘', people('book_blocked')], ['예매 보냄', people('book_try')], ['실패', people('book_failed')], ['예매 완료', people('book_done')]])}
${bars('가입에서 빠뜨린 칸', label(missing('signup_blocked')))}
${bars('예매에서 빠뜨린 칸', label(missing('book_blocked')))}
${bars('예매 실패 이유', count(ev('book_failed'), (e) => e.properties?.code || '?'))}
${bars('로그인 실패', count(ev('login_failed'), (e) => `${e.properties?.provider || '?'} · ${e.properties?.reason || '?'}`))}
${table('많이 누른 버튼 (최근 30일)', ['화면', '버튼', '누른 횟수', '사람 수'], clickRows)}
${bars('화면별 방문', count(ev('page_view'), (e) => normPath(e.pagePath)), 30)}
${bars('오류', count(ev('js_error'), (e) => e.properties?.message || '?'))}
${bars('기기', count(events.filter((e) => e.eventName === 'page_view'), (e) => e.deviceType || '?'))}
</div>
<p class="note">사용 기록 ${events.length}건 (최근 30일, 최대 ${EVENT_LIMIT}건) · 가입자 ${users.length}명</p>
</body></html>`
  return html
}

http
  .createServer(async (req, res) => {
    if (req.url !== '/' && !req.url?.startsWith('/?')) {
      res.writeHead(404).end()
      return
    }
    try {
      const html = await render()
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html)
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(`읽지 못했습니다: ${e?.message || e}`)
    }
  })
  // 127.0.0.1 에만 엽니다 — 같은 와이파이의 다른 기기에서도 안 열립니다
  .listen(PORT, '127.0.0.1', () => {
    console.log(`\n밴디 대시보드: http://127.0.0.1:${PORT}\n끄려면 Ctrl+C`)
  })
