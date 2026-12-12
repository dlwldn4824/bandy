import { useMemo } from 'react'
import { useClubDirectory } from './directory.ts'

/**
 * 동아리 로고를 id 로 찾습니다.
 *
 * 동아리 페이지(S4)는 로고를 그리는데 **목록은 이름 첫 글자만** 그렸습니다 —
 * 마이의 「내 동아리」, 동아리 탭의 내 동아리와 팔로우한 동아리. 로고를 올린
 * 사람 눈에는 올린 것이 아무 데도 안 보입니다.
 *
 * 소속(`membership`)과 팔로우(`clubFollows`)는 둘 다 **id 와 이름만** 들고
 * 있습니다. 로고는 동아리 문서에 있고, 동아리 목록(`/api/clubs` 의 `list`)이
 * 그것을 같이 줍니다. 그래서 목록을 한 번 읽어 두고 id 로 찾습니다 —
 * 동아리마다 따로 묻지 않습니다.
 *
 * 못 찾으면 빈 값입니다. 그때는 부르는 쪽이 첫 글자를 그립니다.
 */
export function useClubLogos(): (clubId: string) => string {
  const clubs = useClubDirectory()
  const byId = useMemo(() => {
    const map = new Map<string, string>()
    clubs.forEach((c) => {
      if (c.logo) map.set(c.id, c.logo)
    })
    return map
  }, [clubs])

  return (clubId: string) => byId.get(clubId) ?? ''
}
