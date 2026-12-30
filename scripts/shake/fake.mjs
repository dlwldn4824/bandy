/**
 * 흉내 낸 흔들림 — 길이 끝까지 이어지는지 보는 시험에만 씁니다. **이걸로
 * 기준값을 정하면 안 됩니다.** 실제 사람의 흔들림보다 서로 훨씬 달라서 뭐든
 * 잘 가려냅니다. 기준값은 `replay.mjs` 로 잽니다.
 */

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
      [hz * 3 * (1 + 0.04 * gauss(r)), part * 0.3 * r(), r() * 7],
      [0.6 + r() * 1.2, part * 0.5 * r(), r() * 7],
      // 손이 떨리는 것 — 사람마다 다른 것은 여기서 나옵니다
      [7 + r() * 5, 0.08 + r() * 0.12, r() * 7],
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
  // 도는 축(손목~팔꿈치)에서 폰까지 10~30cm, 그리고 중력이 걸린 쪽
  move.arm = toward(r, 0.1 + r() * 0.2)
  move.down = toward(r, 9.8)
  return move
}

/** 폰 한 대가 재는 가속도 (0.1m/s²). 같이 쥐어도 센서 자리와 쥔 방향은 폰마다 다릅니다 */
export function phone(move, r) {
  const at = add(move.arm, toward(r, 0.01 + r() * 0.04))
  const [x, y] = [toward(r, 1), toward(r, 1)]
  const z = scale(cross(x, y), 1 / Math.hypot(...cross(x, y)))
  const axes = [x, cross(z, x), z]
  const spin = (t) => scale(move(t), Math.PI / 180)
  return (t) => {
    const w = spin(t)
    const dw = scale(add(spin(t + 0.002), scale(spin(t - 0.002), -1)), 1 / 0.004)
    const a = add(cross(dw, at), cross(w, cross(w, at)), move.down)
    return axes.map((k) => (k[0] * a[0] + k[1] * a[1] + k[2] * a[2] + 0.05 * gauss(r)) * 10)
  }
}

/** 한 폰이 잰 4초 기록 — 서버 시험용 */
export function record(move, r) {
  const read = phone(move, r)
  const rows = Array.from({ length: 200 }, (_, i) => read(-(199 - i) / 50 + gauss(r) * 0.001))
  return [0, 1, 2].flatMap((k) => rows.map((v) => Math.round(v[k])))
}

/** 폰을 건네 겹쳐 쥐는 움직임 — 크고 느립니다. peak: 세기(도/초), took: 걸린 시간(초) */
function handOver(r, peak, took) {
  const axes = [0, 1, 2].map(() => [0, 1, 2, 3].map(() => [0.3 + r() * 1.3, r() * 7, r()]))
  const knock = [0, 1, 2].map(() => [r() * took, (r() * 2 - 1) * peak])
  return (t) => {
    if (t < 0 || t > took) return [0, 0, 0]
    const swell = (peak * Math.sin((Math.PI * t) / took)) / 2
    return axes.map(
      (waves, k) =>
        swell * waves.reduce((s, [f, p, a]) => s + a * Math.sin(2 * Math.PI * f * t + p), 0) +
        knock[k][1] * Math.exp(-(((t - knock[k][0]) / 0.04) ** 2)),
    )
  }
}

/**
 * 한 폰이 화면 코드(`shakeSense.ts`)로 15초 동안 듣고 보낸 기록들.
 * hand: 흔들기 전에 폰을 건네는 세기(도/초). 두 폰이 따로 움직입니다
 */
export function listenTo(createShakeCatcher, move, r, { press = -1.5, secs = 4, hand = 0 } = {}) {
  const took = 0.8 + r() * 1.7
  const passed = handOver(r, hand, took)
  const start = -(took + 0.3 + r() * 0.7)
  const whole = (t) => {
    const loud = Math.max(0, Math.min(1, t / 0.2, (secs - t) / 0.2))
    return add(loud ? scale(move(t), loud) : [0, 0, 0], passed(t - start))
  }
  const read = phone(Object.assign(whole, move), r)
  const catcher = createShakeCatcher()
  const wrong = (r() * 2 - 1) * 50
  const sent = []
  for (let t = press * 1000; t < press * 1000 + 15000 && sent.length < 8; t += 16.7 + gauss(r) * 1.5) {
    const caught = catcher(t, read(t / 1000))
    if (caught) sent.push({ ...caught, endAt: caught.endAt + wrong })
  }
  return sent
}

/**
 * 두 폰이 보낸 기록을 서버가 받는 순서대로 견줍니다. 늘 서로의 **가장 최근**
 * 기록끼리만 견주고, 15초가 지난 것은 버립니다 (`shakeApi.js` 와 같습니다).
 */
export function everMatched(a, b, fits) {
  const all = [...a.map((x) => ({ x, me: 0 })), ...b.map((x) => ({ x, me: 1 }))].sort((p, q) => p.x.endAt - q.x.endAt)
  const last = [null, null]
  for (const { x, me } of all) {
    last[me] = x
    const other = last[1 - me]
    if (other && x.endAt - other.endAt < 15000 && fits(x, other)) return true
  }
  return false
}
