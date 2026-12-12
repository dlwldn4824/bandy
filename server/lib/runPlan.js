/**
 * 공연 당일 타임라인의 재료 — 서는 팀과 계산 조건.
 *
 * 타임라인 화면은 적어 둔 견본 라인업(멜로딕 · 렉사 · 하모닉 · 손아름)으로
 * 계산하고 있었습니다. 어느 동아리의 어느 공연을 열어도 그 네 팀이 섰고,
 * 조건을 바꿔도 화면을 나가면 사라졌습니다.
 *
 * 저장하는 것은 재료뿐입니다. 시각은 화면이 재료로 다시 계산합니다
 * (`src/new/lightui/timeline.ts`). 계산한 결과를 저장하면 계산 규칙을
 * 고쳤을 때 옛 시각이 남습니다.
 */

/** 한 공연에 세울 수 있는 팀 수 */
export const RUN_TEAMS_MAX = 12

/** 분 단위 조건들. 이름은 화면의 `TimelineOptions` 와 같습니다 */
const MINUTE_KEYS = [
  'minutesPerSong',
  'talkMinutes',
  'changeMinutes',
  'rehearsalMinutes',
  'doorsBefore',
  'breakEvery',
  'breakMinutes',
  'bufferPerTeam',
]

function wholeNumber(value, max) {
  const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10)
  if (!Number.isFinite(n) || n < 0) return null
  return Math.min(Math.floor(n), max)
}

function clockText(value) {
  const m = /^(\d{2}):(\d{2})$/.exec(typeof value === 'string' ? value : '')
  if (!m) return null
  return Number(m[1]) < 24 && Number(m[2]) < 60 ? m[0] : null
}

/**
 * 받은 값을 저장할 모양으로 다듬습니다. 모양이 틀리면 `null` 입니다.
 *
 * 이름이 빈 팀은 버립니다. 팀이 하나도 안 남아도 받습니다 — 다 지우고
 * 처음부터 다시 적는 길이 있어야 합니다.
 */
export function cleanRunPlan(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (!Array.isArray(raw.teams) || raw.teams.length > RUN_TEAMS_MAX) return null

  const teams = []
  for (const team of raw.teams) {
    if (!team || typeof team !== 'object') return null
    const name = String(team.name ?? '').trim().slice(0, 40)
    if (!name) continue
    const songs = wholeNumber(team.songs, 40)
    if (songs === null) return null
    teams.push({ name, songs, ours: team.ours === true })
  }

  const from = raw.options && typeof raw.options === 'object' ? raw.options : null
  if (!from) return null
  const startAt = clockText(from.startAt)
  if (!startAt) return null
  const options = { startAt }
  for (const key of MINUTE_KEYS) {
    const n = wholeNumber(from[key], 240)
    if (n === null) return null
    options[key] = n
  }

  return { teams, options }
}

/** 저장된 값을 내보낼 때. 없거나 모양이 틀리면 `null` */
export function runPlanOrNull(saved) {
  return cleanRunPlan(saved)
}
