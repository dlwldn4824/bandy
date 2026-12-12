import { useDayApplications, type ApplicationRow } from '../venues/days.ts'

/**
 * 공연장 빈 날에 보낸 지원.
 *
 * 여기 있던 것은 **기기 안 저장**이었습니다. 머리말에 그렇게 적혀 있었습니다 —
 * 「받는 쪽과 이으려면 서버가 있어야 합니다」. 그래서 동아리가 아무리 눌러도
 * 공연장 쪽 목록은 늘지 않았고, 폰을 바꾸면 보낸 지원이 사라졌습니다.
 *
 * 지금은 서버에 보냅니다 (`venues/days.ts`). 이 파일은 부르는 쪽을 그대로
 * 두려고 남겨 둔 겉모양입니다 — `mine` · `applied` · `apply` · `cancel` 의
 * 이름과 쓰는 법이 전과 같습니다.
 */

export interface Application {
  /** OpenDay.id */
  dayId: string
  clubId: string
  /** 어느 공연으로 서는지 */
  showTitle: string
  /** 공연장이 어떻게 답했는지 — 전에는 들고 있지 못한 값입니다 */
  status: ApplicationRow['status']
  at: string
}

export function useApplications() {
  const { mine, appliedTo, apply, withdraw, state, busy, canSend } = useDayApplications()

  const rows: Application[] = mine.map((a) => ({
    dayId: a.dayId,
    clubId: a.clubId,
    showTitle: a.showTitle,
    status: a.status,
    at: a.at,
  }))

  return {
    mine: rows,
    /** 서버를 아직 못 읽었는지 — 「보낸 게 없어요」 와 구별해야 합니다 */
    state,
    busy,
    canSend,
    applied: appliedTo,
    /**
     * 지원을 보냅니다. 공연은 id 까지 주면 서버가 그 공연에서 제목을 읽습니다 —
     * 제목만 주면 남의 공연 이름을 적어 보낼 수 있습니다.
     */
    apply: (dayId: string, show: string | { id?: string; title: string }) =>
      apply(dayId, typeof show === 'string' ? { title: show } : show),
    cancel: (dayId: string) => withdraw(dayId),
  }
}
