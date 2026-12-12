/** 함께 여는 동아리 한 곳. 밴디에 등록된 동아리면 `clubId` 가 있습니다 */
export interface CoHost {
  clubId: string
  clubName: string
}

/** 공연 화면 · 티켓에 적는 한 줄 — 「노을 · 멜로딕」 */
export function hostLine(hostName: string, coHosts: CoHost[] | undefined): string {
  return [hostName, ...(coHosts ?? []).map((c) => c.clubName)].filter(Boolean).join(' · ')
}
