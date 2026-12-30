/**
 * 센서 값에서 「흔든 구간」 을 잘라 냅니다. 화면도 서버도 모르는 셈만 둡니다 —
 * `scripts/shake/replay.mjs` 가 이 코드를 그대로 돌려 성공률을 잽니다.
 */

/** 1초에 50칸, 4초 — `server/lib/shakeMatch.js` 의 RATE · TRACE_LENGTH 와 같은 값 */
const STEP_MS = 20
const TRACE_LENGTH = 200
/** 이보다 짧으면 서버가 견주지 않습니다 — `shakeMatch.js` 의 MIN_OVERLAP 과 같은 값 */
const MIN_LENGTH = 130
/** 흔들었다고 볼 구간 1초, 그 안에서 평균에서 벗어난 크기(0.1m/s²), 오르내린 횟수 */
const SHAKE_WINDOW = 50
const SHAKE_MEAN = 14
const SHAKE_TURNS = 4
/** 흔들림을 잡은 뒤에도 더 듣는 시간 — 늦게 누른 폰과 겹칠 구간을 벌어 둡니다 */
const TAIL_MS = 1000

/** 가속도 세 축, 중력까지 든 그대로 (0.1m/s²) */
export type Push = readonly [number, number, number]
/** 서버로 보내는 기록 — [x…, y…, z…] 로 이어 붙인 길어야 4초 */
export type Caught = { trace: number[]; endAt: number }

type Sample = { at: number; v: Push }

/** 들쭉날쭉한 센서 간격을 20ms 한 칸으로 맞춥니다. 가진 만큼만, 길어야 4초 */
function toAxes(samples: Sample[], endAt: number): number[][] {
  const have = Math.floor((endAt - samples[0].at) / STEP_MS) + 1
  const count = Math.min(TRACE_LENGTH, have)
  const out: number[][] = [[], [], []]
  let j = 0
  for (let i = 0; i < count; i++) {
    const t = endAt - (count - 1 - i) * STEP_MS
    while (j + 1 < samples.length && samples[j + 1].at < t) j++
    const a = samples[j]
    const b = samples[j + 1] ?? a
    const k = b.at > a.at ? Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))) : 0
    out.forEach((axis, n) => axis.push(Math.round(a.v[n] + (b.v[n] - a.v[n]) * k)))
  }
  return out
}

/** 끝쪽 1초가 흔드는 움직임인지 — 폰을 집어 드는 것과 가릅니다 */
function isShaking(axes: number[][]): boolean {
  if (axes[0].length < SHAKE_WINDOW) return false
  const still = axes.map((axis) => {
    const last = axis.slice(-SHAKE_WINDOW)
    const mean = last.reduce((s, v) => s + v, 0) / last.length
    return last.map((v) => v - mean)
  })
  const loud = still[0].map((v, i) => Math.hypot(v, still[1][i], still[2][i]))
  const mean = loud.reduce((s, v) => s + v, 0) / loud.length
  if (mean < SHAKE_MEAN) return false
  let turns = 0
  let side = 0
  for (const v of loud) {
    const now = v > mean * 1.15 ? 1 : v < mean * 0.85 ? -1 : 0
    if (now && now !== side) {
      if (side) turns++
      side = now
    }
  }
  return turns >= SHAKE_TURNS
}

/**
 * 센서 값을 하나씩 넣으면, 흔든 구간이 모일 때마다 돌려줍니다.
 *
 * 한 번 잡고 끝내지 않습니다. 시작을 누르고 폰을 건네 겹쳐 쥐는 움직임도
 * 흔든 것처럼 잡혀서, 거기서 끝내면 정작 흔들 때는 듣고 있지 않았습니다.
 */
export function createShakeCatcher() {
  const samples: Sample[] = []
  let checkedAt = -Infinity
  let caughtAt = 0
  return (at: number, v: Push): Caught | null => {
    samples.push({ at, v })
    while (samples.length > 2 && samples[1].at < at - TRACE_LENGTH * STEP_MS) samples.shift()
    if (caughtAt) {
      if (at - caughtAt < TAIL_MS) return null
      // 늦게 누른 폰은 아직 덜 모였을 수 있습니다
      const axes = toAxes(samples, at)
      if (axes[0].length < MIN_LENGTH) return null
      caughtAt = 0
      return { trace: axes.flat(), endAt: at }
    }
    if (at - checkedAt < 100) return null
    checkedAt = at
    if (isShaking(toAxes(samples, at))) caughtAt = at
    return null
  }
}
