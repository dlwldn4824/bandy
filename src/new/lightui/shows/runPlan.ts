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

export interface RunPlan {
  teams: RunTeam[]
  options: TimelineOptions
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
    return '서버에 연결하지 못해 저장하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.'
  }
  if (error.code === 'not_a_manager') return '이 동아리 운영진만 타임라인을 짤 수 있어요.'
  if (error.code === 'forbidden') return '다른 동아리의 공연이에요.'
  if (error.code === 'event_not_found') return '그 공연을 찾지 못했어요.'
  if (error.code === 'invalid_run_plan') return '팀은 12팀까지, 곡 수와 시간은 숫자로 적어 주세요.'
  return '저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.'
}
