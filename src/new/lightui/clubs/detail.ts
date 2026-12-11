import { useEffect, useState } from 'react'
import type { ClubDetail } from '../../mocks/bandyLight.ts'

/**
 * 서버에 등록된 동아리 하나를 읽어 상세 화면 모양으로 옮깁니다.
 *
 * 상세 화면은 적어 둔 아홉 곳만 알고 있었습니다. 그래서 실제로 등록한
 * 동아리를 누르면 「아직 밴디에 등록하지 않은 동아리예요」 가 떴습니다 —
 * 등록한 사람이 자기 동아리를 보고 그 말을 들었습니다.
 */
export type ClubLoad =
  | { state: 'loading' }
  | { state: 'found'; club: ClubDetail }
  | { state: 'missing' }

interface ServerClub {
  id: string
  name: string
  university?: string
  category?: string
  tagline?: string
  intro?: string
  memberCount?: number | null
  foundedYear?: number | null
  emblem?: string
  instagram?: string
  connectionCount?: number
  eventCount?: number
}

const LABELS: Record<string, string> = {
  band: '밴드',
  dance: '댄스',
  acappella: '아카펠라',
  theater: '연극·뮤지컬',
  film: '영화·영상',
  art: '미술·디자인',
  photo: '사진',
  it: 'IT·개발',
}

function toDetail(c: ServerClub): ClubDetail {
  // 「광운대학교 · 밴드 · 2008년 창단」 — 모르는 토막은 빼고 잇습니다.
  // 창단을 「모르겠어요」 로 둔 동아리에 「null년 창단」 이 뜨던 자리입니다.
  const sub = [
    c.university || null,
    c.category ? LABELS[c.category] || null : null,
    c.foundedYear ? `${c.foundedYear}년 창단` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return {
    // 표지 사진을 올리는 길이 아직 없습니다. 적어 둔 포스터 벽을 깔면
    // 남의 공연 포스터가 이 동아리 것처럼 보입니다.
    cover: '',
    initial: c.emblem || c.name.slice(0, 1),
    name: c.name,
    sub,
    instagram: c.instagram || '',
    // 센 값만 씁니다. 부원 수를 안 적은 동아리에 숫자를 지어내지 않습니다.
    stats: [
      { k: '부원', v: c.memberCount == null ? '—' : String(c.memberCount) },
      { k: '올해 공연', v: String(c.eventCount ?? 0) },
      { k: '교류 동아리', v: String(c.connectionCount ?? 0) },
    ],
    about: c.intro || c.tagline || '',
    upcoming: null,
    past: [],
    pastCount: 0,
  }
}

export function useClubDetail(clubId: string): ClubLoad {
  const [load, setLoad] = useState<ClubLoad>({ state: 'loading' })

  useEffect(() => {
    if (!clubId) {
      setLoad({ state: 'missing' })
      return
    }
    let alive = true
    const run = async () => {
      try {
        const res = await fetch('/api/clubs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get', clubId }),
        })
        // API 가 없으면 SPA 폴백이 HTML 을 돌려줍니다 — 파싱이 터집니다
        const data = JSON.parse(await res.text()) as { ok?: boolean; club?: ServerClub }
        if (!alive) return
        setLoad(data.ok && data.club ? { state: 'found', club: toDetail(data.club) } : { state: 'missing' })
      } catch {
        if (alive) setLoad({ state: 'missing' })
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [clubId])

  return load
}
