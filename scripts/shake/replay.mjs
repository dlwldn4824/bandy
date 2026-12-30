/**
 * **실제로 사람이 흔든 기록**에 화면과 서버의 코드를 그대로 돌려, 얼마나
 * 이어지고 얼마나 잘못 이어지는지 잽니다.
 *
 * 기록은 「Shake Well Before Use」(Mayrhofer · Gellersen, 2007) 저자가 공개한
 * 것입니다. 남의 것이라 저장소에 넣지 않았습니다. 받아서 자리를 적어 줍니다.
 *
 *   git clone --depth 1 https://github.com/mobilesec/openuat
 *   node scripts/shake/replay.mjs openuat      (Node 22.18 이상)
 *
 * 폰이 아니라 가속도 센서를 넣은 탁구공 두 개로 잰 것입니다. 사람이 흔드는
 * 모양은 진짜지만 폰의 무게와 센서는 아닙니다.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { cleanTrace, likeness, MATCH_AT } from '../../server/lib/shakeMatch.js'
import { createShakeCatcher } from '../../src/new/lightui/people/shakeSense.ts'
import { everMatched, seeded } from './fake.mjs'

const ROOT = `${process.argv[2] || 'openuat'}/tests/motionauth`
const HZ = 256
/** 공 안의 센서: 128 이 0, 32 칸이 중력 하나 → 0.1m/s² */
const UNIT = 98 / 32

/** 1/256초마다 평균. 저자의 ParallelPortPWMReader 와 같습니다 */
function read(file) {
  const step = 1e6 / HZ
  const rows = []
  let at = 0
  let sum = Array(8).fill(0)
  let n = 0
  let value = null
  for (const line of gunzipSync(readFileSync(file)).toString().split('\n')) {
    const t = Number(line.slice(0, 10)) * 1e6 + Number(line.slice(11, 17))
    if (!(t > at)) continue
    if (!at) at = t
    if (t > at + step) {
      if (n) value = sum.map((s) => s / n)
      sum = Array(8).fill(0)
      n = 0
      for (; t > at + step; at += step) if (value) rows.push(value)
    }
    const v = line.slice(18).trim().split(/\s+/).map(Number)
    if (v.length !== 8 || !v.every(Number.isFinite)) continue
    v.forEach((x, i) => (sum[i] += x))
    n++
  }
  // 앞쪽의 0 은 센서가 켜지기 전입니다
  const on = rows.findIndex((v) => [0, 1, 2, 4, 5, 6].every((k) => v[k] > 0)) + HZ / 4
  return [0, 4].map((k) => rows.slice(on).map((v) => [0, 1, 2].map((i) => (v[k + i] - 128) * UNIT)))
}

/**
 * 흔들기 시작한 때(초). 논문처럼 반 초 창의 분산이 기준을 넘은 채 3초 넘게
 * 이어지는 첫 자리입니다. 기준 0.045 는 저자의 값 (값/128 로 잰 분산)
 */
function startOf(rows) {
  const loud = (i) =>
    [0, 1, 2].some((k) => {
      const part = rows.slice(i, i + 128).map((v) => v[k] / UNIT / 128)
      const m = part.reduce((x, v) => x + v, 0) / 128
      return part.reduce((x, v) => x + (v - m) ** 2, 0) / 127 >= 0.045
    })
  let from = -1
  for (let i = 0; i + 128 < rows.length; i += 8) {
    if (!loud(i)) from = -1
    else if (from < 0) from = i
    else if (i - from >= 3 * HZ) return (from + 128) / HZ
  }
  throw new Error('흔든 구간이 없습니다')
}

const r = seeded(20270101)
const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())

/**
 * 폰처럼 듣습니다 — 1초 60번, 0.1m/s² 단위, 시계 오차 0.05초. secs: 흔든 시간.
 * 시작은 흔들기 2.5초 전부터 0.5초 뒤 사이에 폰마다 따로 누릅니다
 */
function hear(ball, secs) {
  const wrong = (r() * 2 - 1) * 50
  const catcher = createShakeCatcher()
  const sent = []
  const press = r() * 3 - 2.5
  for (let t = press; t < press + 15 && sent.length < 8; t += 1 / 60 + gauss() * 0.0015) {
    const at = Math.max(0, (ball.start + Math.min(t, secs)) * HZ)
    const i = Math.floor(at)
    const next = ball.rows[i + 1]
    if (!next) break
    const v = ball.rows[i].map((a, k) => a + (next[k] - a) * (at - i))
    const got = catcher(t * 1000, v.map(Math.round))
    if (got && cleanTrace(got.trace)) sent.push({ ...got, endAt: got.endAt + wrong })
  }
  return sent
}
function best(a, b) {
  let top = 0
  everMatched(a, b, (x, y) => void (top = Math.max(top, likeness(x, y))))
  return top
}

const load = (kind) =>
  readdirSync(`${ROOT}/${kind}`)
    .sort()
    .map((name) => {
      const balls = read(`${ROOT}/${kind}/${name}`)
      // 한 기록의 두 센서는 시계가 같습니다. 시작도 하나로 봅니다
      const start = startOf(balls[0])
      return { name, balls: balls.map((rows) => ({ rows, start })) }
    })
const same = load('positive')
const apart = load('negative')

for (const secs of [2, 3, 4, 99]) {
  const heard = (list) => list.map((x) => ({ ...x, sent: x.balls.map((ball) => hear(ball, secs)) }))
  // 같은 기록을 다섯 번씩 — 센서 간격과 시계 오차만 바뀝니다
  const together = Array.from({ length: 5 }, () => heard(same).map((x) => best(...x.sent))).flat()
  const all = [...heard(same), ...heard(apart)]
  const strangers = all.flatMap((a) => all.filter((b) => b !== a).map((b) => best(a.sent[0], b.sent[1])))
  const over = (list) => `${list.filter((v) => v >= MATCH_AT).length}/${list.length}`
  console.log(
    `${secs > 9 ? '끝까지' : `${secs}초`} 흔듦  같이 ${over(together)} · 남남 ${over(strangers)} (가장 높은 점수 ${Math.max(...strangers).toFixed(2)})`,
  )
  if (secs > 9) {
    console.log('\n두 사람이 일부러 똑같이 흔든 기록 (DISABLED 는 저자도 시험에서 뺀 것)')
    for (const x of heard(apart)) console.log(`  ${x.name}  ${best(...x.sent).toFixed(2)}`)
  }
}
