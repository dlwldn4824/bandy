/**
 * 두 휴대폰이 **같이 흔들렸는지** 견주는 셈.
 *
 * 맞댄 채 흔들면 두 폰은 한 덩어리로 돕니다. 한 덩어리로 도는 것은 어디를
 * 재도, 폰을 어느 쪽으로 들었어도 **도는 빠르기가 같습니다.** 그래서 방향은
 * 버리고 회전 빠르기의 크기만 봅니다. 모양뿐 아니라 세기도 같아야 하므로
 * 상관계수 대신 일치계수(Lin)를 씁니다 — 옆 사람이 비슷한 박자로 더 세게
 * 흔든 것은 여기서 떨어집니다.
 *
 * 회전 센서가 없는 폰(저가형 일부)도 있어 가속도도 같이 받습니다. 둘 중 한
 * 대라도 회전이 없으면 가속도끼리 견줍니다. 가속도는 두 폰의 센서 자리가
 * 몇 cm 떨어진 만큼 달라져서 회전보다 덜 닮습니다 — 되면 회전을 씁니다.
 *
 * 저장도 요청도 모르는 순수한 셈만 둡니다. 기준값은
 * `scripts/shake/simulate.mjs` 로 정했습니다. **흉내 낸 값이라, 실제 폰으로
 * 재 보고 다시 맞춰야 합니다.**
 */

/** 1초에 몇 칸 */
export const RATE = 50
const STEP_MS = 1000 / RATE
/** 한 번에 받는 길이 — 길면 3초, 늦게 누른 쪽은 더 짧습니다 */
export const TRACE_LENGTH = 150
/** 두 기록이 이만큼은 겹쳐야 견줍니다 — 1.2초 */
const MIN_OVERLAP = 60
/** 견주는 토막 0.5초, 0.2초씩 옮겨 가며. 흔들던 토막이 셋은 있어야 합니다 */
const PIECE = 25
const PIECE_STEP = 10
const MIN_PIECES = 3
/** 두 폰의 시계가 어긋날 수 있는 폭 — 앞뒤 0.2초 */
const MAX_LAG = 10
/** 이보다 닮아야 같이 흔든 것으로 봅니다. 가속도는 남끼리도 더 닮아 보여 높게 잡습니다 */
export const MATCH_AT = { turn: 0.65, push: 0.7 }
/** 2등이 이만큼 가까이 붙으면 고르지 않습니다 */
export const CLEAR_BY = 0.1
/** 가만히 둔 폰의 가속도 — 중력 9.8m/s² 를 0.1 단위로 적은 값 */
const GRAVITY = 98
/** 그 칸에서 얼마나 세게 움직였나. turn 은 도/초, push 는 0.1m/s² */
const LOUD = { turn: (v) => v, push: (v) => Math.abs(v - GRAVITY) }
/** 가만히 있던 폰끼리 닮았다고 하지 않게 — 기록 전체의 평균 세기 */
const MIN_ENERGY = { turn: 15, push: 8 }
/** 센서가 낼 수 있는 값의 끝 */
const MAX_VALUE = 4000

/** 받은 기록 하나를 다듬습니다. 쓸 수 없으면 null */
function cleanTrace(value, kind) {
  if (!Array.isArray(value) || value.length < MIN_OVERLAP || value.length > TRACE_LENGTH) return null
  const out = []
  for (const v of value) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > MAX_VALUE) return null
    out.push(Math.round(v))
  }
  const mean = out.reduce((s, v) => s + LOUD[kind](v), 0) / out.length
  return mean >= MIN_ENERGY[kind] ? out : null
}

/** 폰이 보낸 회전(turn)과 가속도(push). 쓸 것이 하나도 없으면 null */
export function cleanShake(body) {
  const turn = cleanTrace(body?.turn, 'turn')
  const push = cleanTrace(body?.push, 'push')
  return turn || push ? { turn: turn || [], push: push || [] } : null
}

/** 한 토막의 일치계수 — 똑같으면 1, 남남이면 0 언저리 */
function agreement(a, b, from, to, shift, loudness) {
  const n = to - from
  let sa = 0
  let sb = 0
  let loud = 0
  for (let i = from; i < to; i++) {
    sa += a[i]
    sb += b[i - shift]
    loud += loudness(a[i]) + loudness(b[i - shift])
  }
  const ma = sa / n
  const mb = sb / n
  let va = 0
  let vb = 0
  let cov = 0
  for (let i = from; i < to; i++) {
    const da = a[i] - ma
    const db = b[i - shift] - mb
    va += da * da
    vb += db * db
    cov += da * db
  }
  const under = va + vb + n * (ma - mb) ** 2
  return { score: under > 0 ? (2 * cov) / under : 0, loud }
}

/**
 * 겹친 구간을 0.5초 토막으로 잘라, 흔들고 있던 토막끼리만 견줍니다.
 *
 * 통째로 견주면 남남이라도 「가만히 있다가 동시에 흔들기 시작함」 이라는
 * 큰 모양이 같아서 짝으로 보입니다. 흉내로 재 보니 셋 중 하나가 그랬습니다.
 */
function piecewise(a, b, from, to, shift, loudness) {
  const pieces = []
  for (let i = from; i + PIECE <= to; i += PIECE_STEP) {
    pieces.push(agreement(a, b, i, i + PIECE, shift, loudness))
  }
  const top = Math.max(...pieces.map((p) => p.loud))
  const loud = pieces.filter((p) => p.loud >= top / 2)
  if (loud.length < MIN_PIECES) return 0
  return loud.reduce((s, p) => s + p.score, 0) / loud.length
}

/**
 * 두 기록이 얼마나 닮았는지 (score 0~1) 와 무엇으로 견줬는지 (kind).
 * `endAt` 은 기록의 마지막 칸을 서버 시계로 적은 때입니다.
 */
export function likeness(a, b) {
  const kind = a.turn.length && b.turn.length ? 'turn' : 'push'
  const x = a[kind]
  const y = b[kind]
  const base = Math.round((b.endAt - a.endAt) / STEP_MS)
  let score = 0
  for (let lag = -MAX_LAG; lag <= MAX_LAG; lag++) {
    // y 의 0번 칸이 x 의 몇 번 칸에 놓이는지
    const shift = base + lag + x.length - y.length
    const from = Math.max(0, shift)
    const to = Math.min(x.length, y.length + shift)
    if (to - from < MIN_OVERLAP) continue
    score = Math.max(score, piecewise(x, y, from, to, shift, LOUD[kind]))
  }
  return { score, kind }
}

/** 같이 흔든 것으로 볼 만큼 닮았나 */
export const isMatch = ({ score, kind }) => score >= MATCH_AT[kind]

/**
 * 후보 중에서 짝을 고릅니다. `best` 는 가장 닮은 사람과의 점수입니다.
 *
 * 둘이 비슷하게 닮았으면 고르지 않고 `unclear` 를 돌려줍니다. 틀린 사람과
 * 이어 주느니 한 번 더 흔드는 편이 낫습니다.
 */
export function pickPartner(mine, others) {
  const ranked = others
    .map((other) => ({ other, like: likeness(mine, other) }))
    .sort((x, y) => y.like.score - x.like.score)
  const best = ranked[0]?.like ?? null
  const [first, second] = ranked.filter((row) => isMatch(row.like))
  if (!first) return { partner: null, unclear: false, best }
  if (second && first.like.score - second.like.score < CLEAR_BY) return { partner: null, unclear: true, best }
  return { partner: first.other, unclear: false, best }
}

/** 카드에 남길 흔들림 — 가장 크게 흔든 구간(길면 2초)을 50칸, 0~100 으로 */
export function waveOf(shake, kind) {
  const trace = shake[kind].map(LOUD[kind])
  const size = Math.min(100, trace.length)
  const sum = (from) => trace.slice(from, from + size).reduce((s, v) => s + v, 0)
  let from = 0
  for (let i = 1; i + size <= trace.length; i++) if (sum(i) > sum(from)) from = i
  const half = Array.from({ length: 50 }, (_, i) => {
    const a = from + Math.floor((i * size) / 50)
    const part = trace.slice(a, Math.max(a + 1, from + Math.floor(((i + 1) * size) / 50)))
    return part.reduce((s, v) => s + v, 0) / part.length
  })
  const top = Math.max(...half, 1)
  return half.map((v) => Math.round((v / top) * 100))
}
