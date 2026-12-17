import { callEvents, JoinApiError } from '../auth/bandyApi.ts'
import type { TimelineOptions } from '../timeline.ts'

/**
 * 공연 당일 타임라인의 재료 — 서는 팀과 계산 조건.
 *
 * 공연마다 서버에 남습니다. 시각은 남기지 않고, 화면이 이 재료로 다시
 * 계산합니다 (`timeline.ts`).
 */
export interface RunTeam {
  name: string
  /** 부를 곡 수 */
  songs: number
  /** 이 공연을 올린 동아리의 팀인지 */
  ours: boolean
}

/** 직접 적은 시간표의 한 줄 */
export interface RunRow {
  /** HH:MM */
  at: string
  /** HH:MM — 끝나는 시각. 없으면 빈 글자 */
  until: string
  label: string
  note: string
}

export interface RunPlan {
  teams: RunTeam[]
  options: TimelineOptions
  /** 직접 적은 시간표. 있으면 계산한 타임라인 대신 이것을 보여 줍니다 */
  schedule?: RunRow[]
}

/** 직접 적는 시간표의 줄 수 — 서버(`runPlan.js`)와 같습니다 */
export const RUN_SCHEDULE_MAX = 20

const CLOCK = /(\d{1,2}):(\d{2})/g

/**
 * 붙여 넣은 시간표를 줄로 읽습니다.
 *
 * 동아리는 시간표를 노션이나 단톡에 글로 들고 있습니다 — 「리허설 14:00 ~
 * 17:00」, 「17:30 관객 입장」. 시각이 앞에 오든 뒤에 오든 읽고, 한 줄에
 * 시각이 둘이면 뒤의 것이 끝나는 시각입니다. 「 | 」 뒤는 덧붙이는 말입니다.
 *
 * 시각을 못 찾은 줄은 `bad` 로 돌려줍니다. 조용히 버리면 적은 사람은
 * 저장된 줄 알고 있습니다.
 */
export function parseSchedule(text: string): { rows: RunRow[]; bad: string[] } {
  const rows: RunRow[] = []
  const bad: string[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const [main, ...rest] = line.split('|')
    const times = [...main.matchAll(CLOCK)]
      .map((m) => ({ h: Number(m[1]), m: Number(m[2]) }))
      .filter((t) => t.h < 24 && t.m < 60)
      .map((t) => `${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}`)
    const label = main
      .replace(CLOCK, ' ')
      .replace(/[~\-–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (times.length === 0 || !label) {
      bad.push(line)
      continue
    }
    rows.push({ at: times[0], until: times[1] ?? '', label: label.slice(0, 40), note: rest.join('|').trim().slice(0, 60) })
  }
  return { rows, bad }
}

/** 저장된 줄을 다시 고칠 수 있는 글로 */
export function scheduleText(rows: RunRow[]): string {
  return rows
    .map((r) => `${r.at}${r.until ? `-${r.until}` : ''} ${r.label}${r.note ? ` | ${r.note}` : ''}`)
    .join('\n')
}

/** 「90분」 「3시간 30분」 — 끝나는 시각이 있을 때만 */
export function rowLength(row: RunRow): string {
  if (!row.until) return ''
  const min = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5))
  const d = min(row.until) - min(row.at)
  if (d <= 0) return ''
  const h = Math.floor(d / 60)
  const m = d % 60
  return h === 0 ? `${m}분` : m === 0 ? `${h}시간` : `${h}시간 ${m}분`
}

/** 한 공연에 세울 수 있는 팀 수 — 서버(`runPlan.js`)와 같습니다 */
export const RUN_TEAMS_MAX = 12

export async function saveRunPlan(clubId: string, eventId: string, plan: RunPlan): Promise<RunPlan> {
  const data = await callEvents<{ event?: { runPlan?: RunPlan | null } }>('club-set-run-plan', {
    clubId,
    eventId,
    plan,
  })
  return data.event?.runPlan ?? plan
}

export function runPlanFailMessage(error: unknown): string {
  if (!(error instanceof JoinApiError)) {
    return '서버에 연결하지 못해 저장하지 못했습니다. 인터넷을 확인하고 다시 눌러 주세요.'
  }
  if (error.code === 'not_a_manager') return '이 동아리 운영진만 타임라인을 등록할 수 있습니다.'
  if (error.code === 'forbidden') return '다른 동아리의 공연입니다.'
  if (error.code === 'event_not_found') return '그 공연을 찾지 못했습니다.'
  if (error.code === 'invalid_run_plan') return '팀은 12팀까지, 시간표는 20줄까지입니다. 곡 수와 시간은 숫자로 입력해 주세요.'
  return '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
}
