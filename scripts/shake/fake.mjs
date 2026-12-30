/** 흉내 낸 흔들림 — 시험과 기준값 재기에서 같이 씁니다. 실제 폰에서 잰 값이 아닙니다. */

/** 씨앗이 같으면 늘 같은 난수 */
export function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const add = (...vs) => [0, 1, 2].map((k) => vs.reduce((s, v) => s + v[k], 0))
const scale = (v, n) => v.map((x) => x * n)
const toward = (r, size) => {
  const v = [gauss(r), gauss(r), gauss(r)]
  return scale(v, size / Math.hypot(...v))
}

/** 사람 한 번의 흔들림 — 때(초)를 주면 세 축의 회전 빠르기(도/초) */
export function motion(r) {
  const hz = 2.2 + r() * 3
  const power = 120 + r() * 380
  const axes = [0, 1, 2].map(() => {
    const part = 0.25 + r()
    return [
      [hz * (1 + 0.04 * gauss(r)), part, r() * 7],
      [hz * 2 * (1 + 0.04 * gauss(r)), part * 0.35 * r(), r() * 7],
      [0.6 + r() * 1.2, part * 0.5 * r(), r() * 7],
    ]
  })
  // 손은 박자가 고르지 않습니다 — 빠르기와 세기가 천천히 흔들립니다
  const drift = [0.5 + r(), 0.1 + r() * 0.25, r() * 7]
  const swell = [0.4 + r() * 0.8, 0.15 + r() * 0.35, r() * 7]
  const move = (t) => {
    const at = t + (drift[1] * Math.sin(2 * Math.PI * drift[0] * t + drift[2])) / (2 * Math.PI * drift[0])
    const loud = power * (1 + swell[1] * Math.sin(2 * Math.PI * swell[0] * t + swell[2]))
    return axes.map((waves) => loud * waves.reduce((s, [f, a, p]) => s + a * Math.sin(2 * Math.PI * f * at + p), 0))
  }
  move.hz = hz
  // 도는 축(손목~팔꿈치)에서 폰까지 10~30cm, 그리고 중력이 걸린 쪽
  move.arm = toward(r, 0.1 + r() * 0.2)
  move.down = toward(r, 9.8)
  return move
}

/**
 * 폰 한 대. 같이 쥐어도 센서 자리는 폰마다 다릅니다 (가운데에서 1~5cm).
 * slip: 맞댄 두 폰이 서로 어긋난 정도, loud: 그때의 세기,
 * gyro: 회전 센서가 있나
 */
export function phone(move, r, { slip = 0, loud = () => 1, gyro = true, noise = 4 } = {}) {
  const own = motion(r)
  const at = add(move.arm, toward(r, 0.01 + r() * 0.04))
  const bias = toward(r, 0.15)
  const spin = (t) => scale(add(move(t), scale(own(t), slip)), loud(t))
  return (t) => {
    const deg = spin(t)
    const w = scale(deg, Math.PI / 180)
    const dw = scale(add(spin(t + 0.002), scale(spin(t - 0.002), -1)), Math.PI / 180 / 0.004)
    // 흔들리며 기울어진 만큼 중력이 걸리는 쪽도 바뀝니다
    const tilt = scale(spin(t - 0.25 / move.hz), Math.PI / 180 / (2 * Math.PI * move.hz))
    const lean = add(move.down, cross(tilt, move.down))
    const g = scale(lean, 9.8 / Math.hypot(...lean))
    const a = add(cross(dw, at), cross(w, cross(w, at)), g, bias, [0, 0, 0].map(() => 0.05 * gauss(r)))
    return {
      turn: gyro ? Math.hypot(...deg.map((x) => x + noise * gauss(r))) : null,
      push: Math.hypot(...a) * 10,
    }
  }
}

/** 한 폰이 잰 2초 기록 — 서버 시험용 */
export function record(move, r, { slip = 0, gyro = true } = {}) {
  const read = phone(move, r, { slip, gyro })
  const rows = Array.from({ length: 100 }, (_, i) => read(-(99 - i) / 50 + gauss(r) * 0.002))
  return { turn: gyro ? rows.map((x) => Math.round(x.turn)) : [], push: rows.map((x) => Math.round(x.push)), endAt: 0 }
}

/**
 * 한 폰이 화면 코드(`shakeSense.ts`)로 실제처럼 듣습니다.
 * press: 시작을 누른 때, secs: 흔든 시간, power: 세기 (흔들기 시작이 0초)
 */
export function listenTo(
  createShakeCatcher,
  move,
  r,
  { press = -1.5, secs = 3, power = 1, slip = 0.08, clock = 0.05, gyro = true } = {},
) {
  const loud = (t) => power * Math.max(0, Math.min(1, t / 0.2, (secs - t) / 0.2))
  const read = phone(move, r, { slip, loud, gyro })
  const catcher = createShakeCatcher()
  const wrong = (r() * 2 - 1) * clock * 1000
  for (let t = press * 1000; t < press * 1000 + 15000; t += 16.7 + gauss(r) * 1.5) {
    const caught = catcher(t, read(t / 1000))
    if (caught) return { ...caught, endAt: caught.endAt + wrong }
  }
  return null
}
