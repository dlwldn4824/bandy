/**
 * 센서 값에서 「흔든 구간」 을 잘라 냅니다. 화면도 서버도 모르는 셈만 둡니다 —
 * `scripts/shake/simulate.mjs` 가 이 코드를 그대로 돌려 성공률을 잽니다.
 */

/** 1초에 50칸, 3초 — `server/lib/shakeMatch.js` 의 RATE · TRACE_LENGTH 와 같은 값 */
const STEP_MS = 20
const TRACE_LENGTH = 150
/** 가만히 둔 폰의 가속도 (0.1m/s²) */
const GRAVITY = 98
/**
 * 흔들었다고 볼 구간 1초, 그 안의 평균 세기, 오르내린 횟수.
 * 세기는 회전(도/초), 회전 센서가 없으면 중력을 뺀 가속도(0.1m/s²)로 봅니다.
 */
const SHAKE_WINDOW = 50
const SHAKE_MEAN = { turn: 40, push: 14 }
const SHAKE_TURNS = 4
/**
 * 흔들림을 잡은 뒤에도 더 듣는 시간.
 *
 * 잡자마자 끝내면 먼저 누른 폰의 기록이 끝난 뒤에야 늦게 누른 폰의 기록이
 * 시작돼, 같이 흔들고도 견줄 구간이 없었습니다.
 */
const TAIL_MS = 1000

/** 회전 빠르기(도/초)와 가속도(0.1m/s²)의 크기. 없는 센서는 null */
export type Reading = { turn: number | null; push: number | null }
/** 서버로 보내는 기록. 없는 센서는 빈 배열 */
export type Caught = { turn: number[]; push: number[]; endAt: number }

type Sample = { at: number; v: number }

/** 들쭉날쭉한 센서 간격을 20ms 한 칸으로 맞춥니다. 가진 만큼만, 길어야 3초 */
function toTrace(samples: Sample[], endAt: number): number[] {
  if (samples.length === 0) return []
  const have = Math.floor((endAt - samples[0].at) / STEP_MS) + 1
  const count = Math.min(TRACE_LENGTH, have)
  const out: number[] = []
  let j = 0
  for (let i = 0; i < count; i++) {
    const t = endAt - (count - 1 - i) * STEP_MS
    while (j + 1 < samples.length && samples[j + 1].at < t) j++
    const a = samples[j]
    const b = samples[j + 1] ?? a
    const k = b.at > a.at ? Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))) : 0
    out.push(Math.round(a.v + (b.v - a.v) * k))
  }
  return out
}

/** 끝쪽 1초가 흔드는 움직임인지 — 폰을 집어 드는 것과 가릅니다 */
function isShaking(loud: number[], enough: number): boolean {
  if (loud.length < SHAKE_WINDOW) return false
  const last = loud.slice(-SHAKE_WINDOW)
  const mean = last.reduce((s, v) => s + v, 0) / last.length
  if (mean < enough) return false
  let turns = 0
  let side = 0
  for (const v of last) {
    const now = v > mean * 1.15 ? 1 : v < mean * 0.85 ? -1 : 0
    if (now && now !== side) {
      if (side) turns++
      side = now
    }
  }
  return turns >= SHAKE_TURNS
}

/** 센서 값을 하나씩 넣으면, 흔든 구간이 다 모였을 때 돌려줍니다 */
export function createShakeCatcher() {
  const turns: Sample[] = []
  const pushes: Sample[] = []
  let checkedAt = -Infinity
  let caughtAt = 0

  const keep = (samples: Sample[], at: number, v: number | null) => {
    if (v !== null) samples.push({ at, v })
    while (samples.length > 2 && samples[1].at < at - TRACE_LENGTH * STEP_MS) samples.shift()
  }
  // 회전 센서가 없는데 null 대신 0 만 주는 브라우저도 없는 것으로 봅니다
  const canTurn = () => turns.some((s) => s.v > 0)

  return (at: number, { turn, push }: Reading): Caught | null => {
    keep(turns, at, turn)
    keep(pushes, at, push)
    if (caughtAt) {
      if (at - caughtAt < TAIL_MS) return null
      return { turn: canTurn() ? toTrace(turns, at) : [], push: toTrace(pushes, at), endAt: at }
    }
    if (at - checkedAt < 100) return null
    checkedAt = at
    const shaking = canTurn()
      ? isShaking(toTrace(turns, at), SHAKE_MEAN.turn)
      : isShaking(toTrace(pushes, at).map((v) => Math.abs(v - GRAVITY)), SHAKE_MEAN.push)
    if (shaking) caughtAt = at
    return null
  }
}
