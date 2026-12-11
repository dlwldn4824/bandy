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
  logoUrl?: string
  coverUrl?: string
  instagram?: string
  youtube?: string
  videos?: { id: string; title?: string }[]
  /** 적어 둔 유튜브 채널에서 서버가 저절로 받아 온 최근 영상 */
  channelVideos?: { id: string; title?: string; publishedAt?: number | null }[]
  channelTitle?: string
  followers?: number
  followersCapped?: boolean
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

/**
 * 운영진이 고른 영상 뒤에 채널에서 받아 온 최근 영상을 붙입니다.
 *
 * 고른 것이 앞입니다 — 동아리가 「이것을 먼저 보여 주세요」 라고 정한
 * 것이고, 받아 온 것은 그 자리를 채우는 것입니다. 고른 것과 겹치는
 * 영상은 한 번만 섭니다.
 *
 * 하나도 안 고른 동아리(거의 전부)는 채널 주소 하나만 적어 두면 이
 * 자리가 최근 영상으로 찹니다. 그게 이 일의 요점입니다.
 */
function allVideos(c: ServerClub): { id: string; title?: string }[] {
  const picked = Array.isArray(c.videos) ? c.videos : []
  const seen = new Set(picked.map((v) => v.id))
  const recent = (Array.isArray(c.channelVideos) ? c.channelVideos : []).filter(
    (v) => v.id && !seen.has(v.id),
  )
  return [...picked, ...recent.map((v) => ({ id: v.id, title: v.title }))].slice(0, 8)
}

function toDetail(c: ServerClub): ClubDetail {
  const videos = allVideos(c)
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
    /*
      표지 사진이 없으면 맨 앞 대표 영상의 썸네일을 씁니다. 동아리 대부분은
      표지로 쓸 사진을 따로 안 들고 있지만 유튜브에는 공연 영상이 쌓여
      있습니다. 그 동아리 자기 영상이라 남의 그림이 섞이지 않습니다.
    */
    cover: c.coverUrl || (videos[0] ? `https://i.ytimg.com/vi/${videos[0].id}/maxresdefault.jpg` : ''),
    logo: c.logoUrl || '',
    initial: c.emblem || c.name.slice(0, 1),
    name: c.name,
    sub,
    instagram: c.instagram || '',
    youtube: c.youtube || '',
    // 센 값만 씁니다. 부원 수를 안 적은 동아리에 숫자를 지어내지 않습니다.
    stats: [
      { k: '부원', v: c.memberCount == null ? '—' : String(c.memberCount) },
      // 팔로워는 서버에 쌓이기만 하고 아무 데도 안 보이던 값입니다
      { k: '팔로워', v: c.followersCapped ? '999+' : String(c.followers ?? 0) },
      // 서버는 올해가 아니라 전체를 셉니다. 이름을 센 값에 맞춥니다
      { k: '공연', v: String(c.eventCount ?? 0) },
      { k: '교류 동아리', v: String(c.connectionCount ?? 0) },
    ],
    about: c.intro || c.tagline || '',
    videos,
    upcoming: null,
    past: [],
    pastCount: 0,
  }
}

/**
 * 서버는 링크를 주소 통째로 둡니다 (`https://instagram.com/noeul_kw`).
 * 화면은 `@아이디` 로 보여 줘야 해서 아이디만 떼어 냅니다.
 *
 * 전에는 화면이 이 값을 아이디로 여기고 앞에 주소를 또 붙였습니다 —
 * `https://www.instagram.com/https://instagram.com/noeul_kw/` 가 되어
 * 아무 데도 안 열렸습니다.
 */
export function handleOf(url: string): string {
  if (!url) return ''
  const m = url.match(/(?:instagram\.com|youtube\.com|youtu\.be)\/(?:channel\/|c\/|user\/)?@?([^/?#]+)/)
  return m ? m[1] : url.replace(/^@/, '')
}

interface ServerEvent {
  id: string
  title?: string
  startsAt?: number | null
  venueName?: string
  poster?: string
  reservedCount?: number
}

/** 「11.22 (일) · 라디오가가」 — 모르는 토막은 빼고 잇습니다 */
function eventSub(e: ServerEvent, past: boolean): string {
  const bits: string[] = []
  if (e.startsAt) {
    const d = new Date(e.startsAt)
    const day = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
    /*
      지난 공연에는 해를 붙입니다. 안 붙이면 작년 12월 공연이 「12.28」
      로만 떠서 올해 것처럼 읽힙니다 — 동아리는 같은 공연을 해마다
      하므로 그 둘이 구별이 안 됩니다.
    */
    const sameYear = d.getFullYear() === new Date().getFullYear()
    const date = `${sameYear ? '' : `${d.getFullYear()}. `}${d.getMonth() + 1}.${d.getDate()} (${day})`
    bits.push(past ? date : `${date} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
  }
  if (e.venueName) bits.push(e.venueName)
  // 관객 수는 센 값이 있을 때만. 0명을 「관객 0명」 으로 적어 두면
  // 아무도 안 온 공연처럼 보입니다 — 세기 전일 뿐입니다.
  if (past && e.reservedCount) bits.push(`관객 ${e.reservedCount}명`)
  return bits.join(' · ')
}

/**
 * 동아리가 올린 공연을 다가오는 것과 지난 것으로 가릅니다.
 *
 * 전에는 둘 다 빈 배열로 박혀 있었습니다. 공연을 올려도 동아리
 * 페이지에는 「아직 올라온 공연 기록이 없어요」 가 그대로 떴습니다.
 */
async function loadEvents(clubId: string) {
  const res = await fetch('/api/club-events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'list', clubId, includePast: true, limit: 100 }),
  })
  const data = JSON.parse(await res.text()) as { ok?: boolean; events?: ServerEvent[] }
  if (!data.ok || !Array.isArray(data.events)) return { upcoming: null, past: [], pastCount: 0 }

  const now = Date.now()
  const sorted = [...data.events].sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0))
  const ahead = sorted.filter((e) => (e.startsAt || 0) >= now)
  const done = sorted.filter((e) => (e.startsAt || 0) < now).reverse()

  const next = ahead[0]
  return {
    upcoming: next
      ? { id: next.id, thumb: next.poster || '', title: next.title || '', sub: eventSub(next, false) }
      : null,
    past: done
      .slice(0, 6)
      // 포스터를 안 들고 오면 지난 공연이 글자 줄로만 남습니다
      .map((e) => ({ id: e.id, thumb: e.poster || '', title: e.title || '', sub: eventSub(e, true) })),
    pastCount: done.length,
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
        if (!data.ok || !data.club) {
          setLoad({ state: 'missing' })
          return
        }
        // 동아리를 먼저 세웁니다. 공연을 기다리느라 이름까지 늦게 뜨면
        // 멀쩡한 동아리가 한참 빈 화면으로 보입니다.
        setLoad({ state: 'found', club: toDetail(data.club) })

        const shows = await loadEvents(clubId).catch(() => null)
        if (!alive || !shows) return
        setLoad((prev) =>
          prev.state === 'found' ? { state: 'found', club: { ...prev.club, ...shows } } : prev
        )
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
