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

/** 교류 동아리 줄에 같이 내려오는 것 — 함께 연 공연과 서로의 공연 예매 수 */
interface SharedHistory {
  together?: { id: string; title: string; startsAt: number | null }[]
  togetherCount?: number
  visits?: number
  visitsBack?: number
}

interface ServerClub {
  id: string
  name: string
  university?: string
  category?: string
  tagline?: string
  intro?: string
  verified?: boolean
  memberCount?: number | null
  foundedYear?: number | null
  emblem?: string
  logoUrl?: string
  coverUrl?: string
  instagram?: string
  youtube?: string
  videos?: { id: string; title?: string }[]
  followers?: number
  /** 만들 때 적은 대략의 인원 — 「규모 약 N명」 으로만 씁니다 */
  declaredSize?: number | null
  /** 만들 때 묻지 않아 비어 있는 항목 */
  missing?: string[]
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

/** 교류 동아리 한 줄 — 「한양대학교 · 밴드」 */
function connectedRow(c: ServerClub & SharedHistory) {
  const counted = typeof c.togetherCount === 'number' || typeof c.visits === 'number'
  return {
    id: c.id,
    name: c.name,
    initial: c.emblem || c.name.slice(0, 1),
    ...(c.logoUrl ? { logo: c.logoUrl } : {}),
    sub: [c.university || null, c.category ? LABELS[c.category] || null : null]
      .filter(Boolean)
      .join(' · '),
    ...(counted
      ? {
          shared: {
            shows: (c.together ?? []).map((e) => e.title).filter(Boolean),
            showCount: c.togetherCount ?? 0,
            visits: c.visits ?? 0,
            visitsBack: c.visitsBack ?? 0,
          },
        }
      : {}),
  }
}

function toDetail(c: ServerClub, connected: (ServerClub & SharedHistory)[] = []): ClubDetail {
  // 「광운대학교 · 밴드 · 2008년 창단」 — 모르는 토막은 빼고 잇습니다.
  // 창단을 「모르겠어요」 로 둔 동아리에 「null년 창단」 이 뜨던 자리입니다.
  const sub = [
    c.university || null,
    c.category ? LABELS[c.category] || null : null,
    c.foundedYear ? `${c.foundedYear}년 창단` : null,
    // 운영진이 적은 대략의 인원입니다. 실제 부원 수는 아래 「부원」 칸입니다
    c.declaredSize ? `규모 약 ${c.declaredSize}명` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return {
    /*
      표지 사진이 없으면 맨 앞 대표 영상의 썸네일을 씁니다. 동아리 대부분은
      표지로 쓸 사진을 따로 안 들고 있지만 유튜브에는 공연 영상이 쌓여
      있습니다. 그 동아리 자기 영상이라 남의 그림이 섞이지 않습니다.
    */
    cover: c.coverUrl || (c.videos?.[0] ? `https://i.ytimg.com/vi/${c.videos[0].id}/maxresdefault.jpg` : ''),
    logo: c.logoUrl || '',
    initial: c.emblem || c.name.slice(0, 1),
    name: c.name,
    verified: c.verified === true && !!c.university,
    ...(c.university && c.verified !== true ? { schoolUnverified: c.university } : {}),
    ...(c.missing?.length ? { missing: c.missing } : {}),
    sub,
    instagram: c.instagram || '',
    youtube: c.youtube || '',
    // 센 값만 씁니다. 부원 수를 안 적은 동아리에 숫자를 지어내지 않습니다.
    stats: [
      // 실제로 가입한 사람 수 — 적어 둔 규모와 섞지 않습니다
      { k: '부원', v: c.memberCount == null ? '—' : String(c.memberCount) },
      // 팔로워는 서버에 쌓이기만 하고 아무 데도 안 보이던 값입니다
      { k: '팔로워', v: c.followersCapped ? '999+' : String(c.followers ?? 0) },
      // 서버는 올해가 아니라 전체를 셉니다. 이름을 센 값에 맞춥니다
      { k: '공연', v: String(c.eventCount ?? 0) },
      /*
        센 값(`connectionCount`)이 아니라 **목록 길이**를 씁니다. 숫자는
        수락·거절 때 다시 집계되는 값이라, 그 사이에 지워진 동아리가
        있으면 목록보다 커집니다 — 「교류 동아리 3」 아래에 두 곳만
        뜨면 보는 사람은 하나가 빠진 줄 압니다.
      */
      { k: '교류 동아리', v: String(connected.length) },
    ],
    /*
      한 줄 소개와 소개는 따로 섭니다. 전에는 소개가 있으면 한 줄 소개를
      버렸습니다(`intro || tagline`) — 둘 다 적은 동아리는 한 줄 소개가
      어디에도 안 보였습니다.
    */
    tagline: c.tagline || '',
    about: c.intro || '',
    videos: Array.isArray(c.videos) ? c.videos : [],
    connected: connected.map(connectedRow),
    upcoming: null,
    upcomingAll: [],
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
  if (!data.ok || !Array.isArray(data.events))
    return { upcoming: null, upcomingAll: [], past: [], pastCount: 0 }

  const now = Date.now()
  const sorted = [...data.events].sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0))
  const ahead = sorted.filter((e) => (e.startsAt || 0) >= now)
  const done = sorted.filter((e) => (e.startsAt || 0) < now).reverse()

  const next = ahead[0]
  const card = (e: ServerEvent, past: boolean) => ({
    id: e.id,
    thumb: e.poster || '',
    title: e.title || '',
    sub: eventSub(e, past),
  })
  return {
    upcoming: next ? card(next, false) : null,
    // 하나만 돌려주면 화면이 「다가오는 공연 1」 이라고 적습니다 — 전부 줍니다
    upcomingAll: ahead.map((e) => card(e, false)),
    // 포스터를 안 들고 오면 지난 공연이 글자 줄로만 남습니다
    // 전부 줍니다. 몇 개를 먼저 보일지는 화면이 정합니다 (「더보기」)
    past: done.map((e) => card(e, true)),
    pastCount: done.length,
  }
}

/**
 * 동아리 id 에서 학교와 이름을 되돌립니다.
 *
 * 서버는 id 를 `slugify(`${학교}-${이름}`)` 으로 만듭니다 — `광운대학교-노을`.
 * 등록 전 동아리 페이지에는 그 id 밖에 없습니다. 그래서 거기서 「우리
 * 동아리예요」 를 누른 사람에게 이름을 다시 받아 적게 했습니다. 한 글자만
 * 달라도 다른 동아리가 생기는 자리라, 알고 있는 값을 되돌려 채워 줍니다.
 *
 * 되돌릴 단서가 없으면(`melodic` 처럼 영문 id) 비웁니다 — 지어내서
 * 채우면 엉뚱한 이름으로 등록됩니다.
 *
 * @param mySchool 세션에 있는 내 학교. id 가 이 학교로 시작하면 그것이 참입니다
 *   — 학교 이름에 띄어쓰기가 있으면(`서울 과학기술대학교`) id 안에서도
 *   `-` 가 되어, 첫 `-` 로만 끊으면 학교가 「서울」 이 됩니다.
 */
export function clubIdParts(clubId: string, mySchool = ''): { school: string; name: string } {
  let id = ''
  try {
    id = decodeURIComponent(clubId || '')
  } catch {
    id = clubId || ''
  }
  if (!id) return { school: '', name: '' }

  const unslug = (v: string) => v.replace(/-+/g, ' ').trim()
  const mine = mySchool.trim().toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-')
  if (mine && id.toLowerCase().startsWith(`${mine}-`)) {
    return { school: mySchool.trim(), name: unslug(id.slice(mine.length + 1)) }
  }

  // 학교 이름으로 끝나는 토막이 앞에 있으면 거기서 끊습니다
  const cut = id.indexOf('-')
  const head = cut > 0 ? id.slice(0, cut) : ''
  if (head && /(대학교|대학|학교|대)$/.test(head)) {
    return { school: head, name: unslug(id.slice(cut + 1)) }
  }

  // 영문 id 는 사람이 적은 이름이 아니라 우리가 붙인 것입니다
  return { school: '', name: /^[a-z0-9-]+$/i.test(id) ? '' : unslug(id) }
}

/** @param reread 바뀌면 한 번 더 읽습니다 — 팔로우한 뒤 팔로워 수를 다시 받으려고 */
export function useClubDetail(clubId: string, reread = 0): ClubLoad {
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
        const data = JSON.parse(await res.text()) as {
          ok?: boolean
          club?: ServerClub
          /** 수락된 교류 상대 — 서버가 같이 내줍니다 */
          connectedClubs?: (ServerClub & SharedHistory)[]
        }
        if (!alive) return
        if (!data.ok || !data.club) {
          setLoad({ state: 'missing' })
          return
        }
        // 동아리를 먼저 세웁니다. 공연을 기다리느라 이름까지 늦게 뜨면
        // 멀쩡한 동아리가 한참 빈 화면으로 보입니다.
        setLoad({
          state: 'found',
          club: toDetail(data.club, Array.isArray(data.connectedClubs) ? data.connectedClubs : []),
        })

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
  }, [clubId, reread])

  return load
}
