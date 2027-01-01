/**
 * 동아리마다 다음 공연과 가장 최근에 끝난 공연.
 *
 * 팔로우한 동아리 줄이 다음 공연만 찾아서, 공연을 막 끝낸 동아리는 포스터 자리가
 * 비고 「예정된 공연 없음」 만 적혔습니다. 다음 공연이 없으면 지난 공연을 보여 줍니다.
 * 시작하고 12시간까지는 아직 「다음 공연」 입니다 (목록 · 홈과 같은 기준).
 */
export function showsByClub<T extends { clubId: string; startsAt: number }>(shows: T[], now = Date.now()) {
  const edge = now - 12 * 60 * 60 * 1000
  const next = new Map<string, T>()
  const last = new Map<string, T>()
  for (const s of shows) {
    if (!s.clubId || !s.startsAt) continue
    const map = s.startsAt >= edge ? next : last
    const had = map.get(s.clubId)
    // 다음 공연은 가장 이른 것, 지난 공연은 가장 늦은 것
    if (!had || (map === next ? s.startsAt < had.startsAt : s.startsAt > had.startsAt)) map.set(s.clubId, s)
  }
  return { next, last }
}
