import { useEffect, useState } from 'react'
import { DEMO } from '../demo.ts'
import { knownClubs, type KnownClub } from '../../mocks/auth.ts'

/**
 * 등록된 동아리 목록 — 가입에서 「우리 동아리 찾기」 가 읽는 자리.
 *
 * 전에는 적어 둔 아홉 곳만 보여 줬습니다. 그래서 **밴디가 생성 신청을
 * 승인해 줘도 그 동아리에는 아무도 들어올 수 없었습니다** — 참여 신청은
 * 목록에서 고른 동아리로만 보낼 수 있으니까요. 승인된 동아리가 서버
 * 목록(`/api/clubs` 의 `list`)에 올라가고, 이 훅이 그것을 읽습니다.
 *
 * 적어 둔 아홉 곳은 남겨 둡니다. 서버가 안 붙은 환경에서 화면이 비면
 * 「등록된 동아리가 아직 없어요」 만 뜨고, 그러면 고장으로 읽힙니다.
 */

interface ServerClub {
  id: string
  name: string
  university: string
  memberCount: number | null
  foundedYear: number | null
  /** 올린 로고. 없으면 빈 값입니다 */
  logoUrl?: string
  category?: string
  tagline?: string
  tags?: string[]
  eventCount?: number
  /** 받아들여진 교류 수 — 서버가 세어 둡니다 */
  connectionCount?: number
  /** 학교 메일로 인증했는가 */
  verified?: boolean
  createdAt?: number
}

function toKnown(c: ServerClub): KnownClub {
  return {
    id: c.id,
    name: c.name,
    school: c.university || null,
    // 서버 목록에는 참여 코드가 없습니다 — 코드로는 서버에 따로 묻습니다 (`find-code`)
    code: '',
    // 모르는 값은 비워 둡니다. 0 을 넣으면 화면이 「부원 0명」 이라고 말합니다.
    ...(c.memberCount ? { members: c.memberCount } : {}),
    ...(c.foundedYear ? { since: String(c.foundedYear) } : {}),
    // 서버가 주고 있었는데 여기서 버리고 있었습니다 — 화면은 첫 글자만 그렸습니다
    ...(c.logoUrl ? { logo: c.logoUrl } : {}),
    ...(c.category ? { category: c.category } : {}),
    // 소개 한 줄과 태그 — 「재즈」 「록」 처럼 동아리가 적어 둔 말로도 찾게
    ...(c.tagline || c.tags?.length ? { words: [c.tagline ?? '', ...(c.tags ?? [])].join(' ') } : {}),
    ...(c.eventCount ? { events: c.eventCount } : {}),
    // 서버가 주는데 버리고 있었습니다 — 추천 줄이 「교류 N곳」 을 적을 근거입니다
    ...(c.connectionCount ? { connections: c.connectionCount } : {}),
    ...(c.verified ? { verified: true } : {}),
    ...(c.tags?.length ? { tags: c.tags } : {}),
    ...(c.createdAt ? { joinedAt: c.createdAt } : {}),
  }
}

function merge(server: KnownClub[]): KnownClub[] {
  const ids = new Set(server.map((c) => c.id))
  const names = new Set(server.map((c) => `${c.name}/${c.school ?? ''}`))
  // 서버 것을 먼저 — 같은 동아리가 양쪽에 있으면 서버 쪽이 참입니다
  // 적어 둔 아홉 곳은 데모에서만 섞습니다. 배포된 곳에서 섞으면 받아 줄
  // 운영진이 없는 동아리로 신청이 갑니다.
  if (!DEMO) return server
  return [...server, ...knownClubs.filter((c) => !ids.has(c.id) && !names.has(`${c.name}/${c.school ?? ''}`))]
}

/**
 * 한 번 읽어 두고 화면끼리 같이 씁니다 — 거른 기준별로 따로.
 *
 * 하나로 두었더니, 학교로 거른 목록을 받은 뒤에 전체를 보려 해도 그
 * 학교 것만 나왔습니다.
 */
const cache = new Map<string, KnownClub[]>()

/**
 * 동아리 목록.
 *
 * @param university 학교를 알면 넘깁니다. 서버가 그 학교만 읽어 옵니다 —
 *   전에는 늘 모음 전체를 읽어 왔고, 동아리가 늘수록 느려지고 요금이
 *   올랐습니다.
 */
export function useClubDirectoryLoad(
  university?: string,
  /** 참이면 서버에 묻지 않습니다. 전체 목록이 필요할 때만 읽으려는 화면이 씁니다 */
  skip = false,
): {
  clubs: KnownClub[]
  loading: boolean
} {
  const key = university || '*'
  const [clubs, setClubs] = useState<KnownClub[]>(cache.get(key) ?? (DEMO ? knownClubs : []))
  const [loading, setLoading] = useState(!cache.has(key))

  useEffect(() => {
    if (skip) return
    const hit = cache.get(key)
    if (hit) {
      setClubs(hit)
      setLoading(false)
      return
    }
    let alive = true
    setLoading(true)
    const load = async () => {
      try {
        const res = await fetch('/api/clubs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            university ? { action: 'list', university } : { action: 'list' },
          ),
        })
        // API 가 없으면 SPA 폴백이 HTML 을 돌려줍니다 — 파싱이 터집니다
        const data = JSON.parse(await res.text()) as { ok?: boolean; clubs?: ServerClub[] }
        if (!data.ok || !Array.isArray(data.clubs)) return
        const merged = merge(data.clubs.map(toKnown))
        cache.set(key, merged)
        if (alive) setClubs(merged)
      } catch {
        // 서버가 안 붙었으면 적어 둔 곳만 보여 줍니다
      } finally {
        if (alive) setLoading(false)
      }
    }
    void load()
    return () => {
      alive = false
    }
  }, [key, university, skip])

  return { clubs, loading }
}

/**
 * 「다 읽어 봤는데 없다」 와 「아직 읽는 중」 은 다릅니다.
 *
 * 목록만 돌려줬더니, 읽어 오기 전의 빈 배열과 정말 없는 것이 구별되지
 * 않았습니다. 그래서 노을이 있는 광운대학교 학생에게도 「첫 번째 밴드가
 * 되어 보세요」 가 한 번 번쩍였습니다. 묻는 중인지 알아야 하는 화면은
 * `useClubDirectoryLoad` 를 씁니다.
 */
export function useClubDirectory(university?: string): KnownClub[] {
  return useClubDirectoryLoad(university).clubs
}
