/**
 * 흉내 낸 흔들림으로 성공률과 잘못 잇는 비율을 잽니다. 화면과 서버의 코드를
 * 그대로 돌립니다. **실제 폰에서 잰 값이 아닙니다.**
 *
 *   node scripts/shake/simulate.mjs [쌍 수]      (Node 22.18 이상)
 */
import { cleanShake, isMatch, likeness } from '../../server/lib/shakeMatch.js'
import { createShakeCatcher } from '../../src/new/lightui/people/shakeSense.ts'
import { listenTo, motion, seeded } from './fake.mjs'

const N = Number(process.argv[2]) || 500
let r

function hear(move, how) {
  const got = listenTo(createShakeCatcher, move, r, how)
  const shake = got && cleanShake(got)
  return shake && { ...shake, endAt: got.endAt }
}

function rate(name, how, { late = how.press, strangers = false } = {}) {
  const n = strangers ? N * 10 : N
  // 한 대라도 회전 센서가 없으면 가속도로 견줍니다
  const parts = [true, false].map((gyro) => {
    r = seeded(20270101)
    let hit = 0
    let missed = 0
    for (let i = 0; i < n; i++) {
      const move = motion(r)
      const a = hear(move, how)
      const b = hear(strangers ? motion(r) : move, { ...how, press: late, gyro })
      if (!a || !b) missed++
      else if (isMatch(likeness(a, b))) hit++
    }
    const pct = (v) => `${((v / n) * 100).toFixed(strangers ? 2 : 0)}%`
    return `${gyro ? '회전' : '가속도'} ${pct(hit)} (못 잡음 ${pct(missed)})`
  })
  console.log(`${name}  ${parts.join(' · ')}`)
}

for (const late of [-2, -0.5, 0, 0.5, 1]) rate(`늦은 쪽이 흔들기 시작 ${late}초에 누름`, { press: -3 }, { late })
for (const secs of [1, 1.5, 2, 3]) rate(`${secs}초 흔듦`, { secs })
for (const power of [0.2, 0.35, 0.5, 1]) rate(`세기 ${power}`, { power })
for (const slip of [0.05, 0.15, 0.3]) rate(`서로 어긋남 ${slip}`, { slip })
rate('남남이 같은 때 흔듦', {}, { strangers: true })
