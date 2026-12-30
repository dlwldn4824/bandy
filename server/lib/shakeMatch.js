/**
 * 두 휴대폰이 **같이 흔들렸는지** 견주는 셈. 저장도 요청도 모릅니다.
 *
 * 사람이 흔드는 모양은 다 비슷합니다. 세기 하나로만 견주면 남남도 짝으로
 * 보입니다 — 실제로 흔든 기록에 돌려 보니 열에 넷이 그랬습니다. 그래서
 *
 *  - 가속도 세 축을 다 씁니다. 두 폰을 어느 쪽으로 겹쳐 쥐었든, 한 덩어리로
 *    움직였으면 한 폰의 세 축을 돌려 다른 폰의 세 축을 만들 수 있습니다.
 *    남남은 한 방향쯤만 우연히 맞습니다. (정준상관의 제곱 평균)
 *  - 1초에 4번보다 느린 움직임은 버립니다. 팔을 크게 흔드는 박자는 누구나
 *    비슷하고, 사람마다 다른 것은 그 위에 얹힌 잔떨림입니다.
 *
 * 기준값은 「Shake Well Before Use」(Mayrhofer · Gellersen, 2007) 저자가 공개한
 * 실제 흔들기 기록으로 정했습니다 (`scripts/shake/replay.mjs`). 그 기록은 폰이
 * 아니라 센서를 넣은 공으로 잰 것이라, 폰으로 한 번 더 맞춰야 합니다.
 */

/** 1초에 몇 칸 */
export const RATE = 50
const STEP_MS = 1000 / RATE
/** 한 번에 받는 길이 — 4초. 두 폰이 잘라 보내는 때가 1초까지 어긋나서, 겹칠 만큼 깁니다 */
export const TRACE_LENGTH = 200
/** 두 기록이 이만큼은 겹쳐야 견줍니다 — 2.6초. 짧으면 남남도 닮아 보입니다 */
const MIN_OVERLAP = 130
/** 두 폰의 시계가 어긋날 수 있는 폭 — 앞뒤 0.1초 */
const MAX_LAG = 5
/** 이보다 느린 움직임은 버립니다 (1초에 몇 번) */
const SLOWEST = 4
/** 이보다 닮아야 같이 흔든 것으로 봅니다 */
export const MATCH_AT = 0.52
/** 2등이 이만큼 가까이 붙으면 고르지 않습니다 */
export const CLEAR_BY = 0.04
/** 센서가 떨리는 만큼 (0.1m/s² 의 제곱) — 거의 안 움직인 축이 닮았다고 하지 않게 */
const NOISE = 50
/** 가만히 있던 기록은 받지 않습니다 — 평균에서 벗어난 크기 (0.1m/s²) */
const MIN_ENERGY = 4
/** 센서가 낼 수 있는 값의 끝 (0.1m/s²) */
const MAX_VALUE = 4000

const AXES = [0, 1, 2]
const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length

/** 한 줄로 온 기록 [x…, y…, z…] 을 축마다 나누고 평균(중력)을 뺍니다 */
function axesOf(trace) {
  const n = trace.length / 3
  return AXES.map((k) => {
    const axis = trace.slice(k * n, (k + 1) * n)
    const m = mean(axis)
    return axis.map((v) => v - m)
  })
}

/** 폰이 보낸 기록 — 세 축을 이어 붙인 정수. 쓸 수 없으면 null */
export function cleanTrace(value) {
  if (!Array.isArray(value) || value.length % 3 || value.length > TRACE_LENGTH * 3) return null
  if (value.length < MIN_OVERLAP * 3) return null
  if (value.some((v) => typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > MAX_VALUE)) return null
  const trace = value.map(Math.round)
  const [x, y, z] = axesOf(trace)
  return mean(x.map((v, i) => Math.hypot(v, y[i], z[i]))) >= MIN_ENERGY ? trace : null
}

/** 느린 움직임을 덜어 냅니다 */
function quick(axis) {
  const n = axis.length
  const out = [...axis]
  for (let f = 1; (f * RATE) / n < SLOWEST; f++) {
    const w = (2 * Math.PI * f) / n
    let c = 0
    let s = 0
    for (let i = 0; i < n; i++) {
      c += axis[i] * Math.cos(w * i)
      s += axis[i] * Math.sin(w * i)
    }
    for (let i = 0; i < n; i++) out[i] -= (2 / n) * (c * Math.cos(w * i) + s * Math.sin(w * i))
  }
  return out
}

/** 두 기록에서 겹친 칸끼리의 공분산 3×3 */
function covariance(a, b, from, to, shift) {
  const n = to - from
  return a.map((p) =>
    b.map((q) => {
      let sp = 0
      let sq = 0
      let spq = 0
      for (let i = from; i < to; i++) {
        sp += p[i]
        sq += q[i - shift]
        spq += p[i] * q[i - shift]
      }
      return spq / n - (sp / n) * (sq / n)
    }),
  )
}

function inverse(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  return [
    [e * i - f * h, c * h - b * i, b * f - c * e],
    [f * g - d * i, a * i - c * g, c * d - a * f],
    [d * h - e * g, b * g - a * h, a * e - b * d],
  ].map((row) => row.map((v) => v / det))
}
const times = (a, b) => a.map((row) => AXES.map((k) => row.reduce((s, v, j) => s + v * b[j][k], 0)))
const noisy = (m) => m.map((row, i) => row.map((v, k) => (i === k ? v + NOISE : v)))

/** 겹친 구간이 얼마나 한 덩어리로 움직였나 (0~1) */
function together(a, b, from, to, shift) {
  const cross = covariance(a, b, from, to, shift)
  const flipped = AXES.map((i) => AXES.map((k) => cross[k][i]))
  const left = times(inverse(noisy(covariance(a, a, from, to, 0))), cross)
  const right = times(inverse(noisy(covariance(b, b, from - shift, to - shift, 0))), flipped)
  const both = times(left, right)
  return (both[0][0] + both[1][1] + both[2][2]) / 3
}

/**
 * 두 기록이 얼마나 닮았는지 (0~1).
 * `endAt` 은 기록의 마지막 칸을 서버 시계로 적은 때입니다.
 */
export function likeness(a, b) {
  const x = axesOf(a.trace).map(quick)
  const y = axesOf(b.trace).map(quick)
  const n = x[0].length
  const m = y[0].length
  const base = Math.round((b.endAt - a.endAt) / STEP_MS)
  let best = 0
  for (let lag = -MAX_LAG; lag <= MAX_LAG; lag++) {
    // y 의 0번 칸이 x 의 몇 번 칸에 놓이는지
    const shift = base + lag + n - m
    const from = Math.max(0, shift)
    const to = Math.min(n, m + shift)
    if (to - from >= MIN_OVERLAP) best = Math.max(best, together(x, y, from, to, shift))
  }
  return best
}

/**
 * 후보 중에서 짝을 고릅니다. `best` 는 가장 닮은 사람과의 점수입니다.
 *
 * 둘이 비슷하게 닮았으면 고르지 않고 `unclear` 를 돌려줍니다. 틀린 사람과
 * 이어 주느니 한 번 더 흔드는 편이 낫습니다.
 */
export function pickPartner(mine, others) {
  const ranked = others
    .map((other) => ({ other, score: likeness(mine, other) }))
    .sort((x, y) => y.score - x.score)
  const best = ranked[0]?.score ?? null
  const [first, second] = ranked.filter((row) => row.score >= MATCH_AT)
  if (!first) return { partner: null, unclear: false, best }
  if (second && first.score - second.score < CLEAR_BY) return { partner: null, unclear: true, best }
  return { partner: first.other, unclear: false, best }
}

/**
 * 카드에 남길 파동 — 가장 많이 움직인 방향으로 본 흔들림을 50칸, −100~100 으로.
 * 0 이 가만히 있던 자리라 줄로 이으면 그대로 출렁이는 선이 됩니다.
 */
export function waveOf(trace) {
  const axes = axesOf(trace)
  const spread = covariance(axes, axes, 0, axes[0].length, 0)
  let way = [1, 1, 1]
  for (let i = 0; i < 20; i++) {
    way = spread.map((row) => row.reduce((s, v, k) => s + v * way[k], 0))
    const size = Math.hypot(...way) || 1
    way = way.map((v) => v / size)
  }
  const line = axes[0].map((_, i) => AXES.reduce((s, k) => s + axes[k][i] * way[k], 0))
  const picked = Array.from({ length: 50 }, (_, i) => line[Math.round((i * (line.length - 1)) / 49)])
  const top = Math.max(...picked.map(Math.abs), 1)
  return picked.map((v) => Math.round((v / top) * 100))
}
