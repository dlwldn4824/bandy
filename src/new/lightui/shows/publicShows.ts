import { useEffect, useState } from 'react'
import { callEvents, SHOWS_CHANGED } from '../auth/bandyApi.ts'
import { onCameBack, useCameBack } from '../cameBack.ts'

/**
 * 누구나 읽는 공연 목록.
 *
 * 홈은 적어 둔 공연(`mocks/bandyLight.ts`)만 보고 있었습니다. 데모를 끄면
 * 빈 배열이라, 동아리가 공연을 올려도 홈에는 늘 「이번 주엔 열리는 공연이
 * 없어요」 였습니다. 서버의 `list` 는 동아리를 안 적어도 전체를 주는데
 * 부르는 곳이 없었습니다.
 *
 * 로그인하지 않은 사람도 읽습니다 — 예매 링크를 받고 처음 들어온 관객이
 * 홈에서 다른 공연도 볼 수 있어야 합니다.
 */
export interface PublicShow {
  id: string
  clubId: string
  clubName: string
  title: string
  /** 밀리초 */
  startsAt: number
  venueName: string
  /** 공연장 좌표. 모르면 0 이고, 지도는 0 인 공연에 핀을 안 꽂습니다 */
  lat: number
  lng: number
  /** 좌표가 길 · 구까지만 맞는 대략 위치입니다. 지도 탭에서만 쓰고 그렇게 적어 줍니다 */
  rough: boolean
  poster: string
  price: number
  seatsLeft: number | null
  stage: string
}

interface ServerEvent {
  id: string
  clubId?: string
  clubName?: string
  title?: string
  startsAt?: number
  venueName?: string
  venueLat?: number | null
  venueLng?: number | null
  aroundLat?: number | null
  aroundLng?: number | null
  poster?: string
  price?: number
  seatsLeft?: number | null
  stage?: string
}

export type ShowsLoad =
  | { state: 'loading'; shows: PublicShow[] }
  | { state: 'ready'; shows: PublicShow[] }
  | { state: 'failed'; shows: PublicShow[] }

function toShow(e: ServerEvent): PublicShow {
  const exact = typeof e.venueLat === 'number' && typeof e.venueLng === 'number' ? { lat: e.venueLat, lng: e.venueLng } : null
  const near = typeof e.aroundLat === 'number' && typeof e.aroundLng === 'number' ? { lat: e.aroundLat, lng: e.aroundLng } : null
  return {
    id: e.id,
    clubId: e.clubId || '',
    clubName: e.clubName || '',
    title: e.title || '',
    startsAt: Number(e.startsAt || 0),
    venueName: e.venueName || '',
    lat: (exact ?? near)?.lat ?? 0,
    lng: (exact ?? near)?.lng ?? 0,
    rough: !exact && Boolean(near),
    poster: e.poster || '',
    price: Number(e.price ?? 0),
    seatsLeft: e.seatsLeft === null || e.seatsLeft === undefined ? null : Number(e.seatsLeft),
    stage: String(e.stage ?? ''),
  }
}

/*
  홈 · 지도 · 달력 · 동아리 탭 · 검색 · 티켓이 같은 목록을 각자 받았고, 탭을
  오갈 때마다 또 받았습니다. 한 번 받은 목록은 10초 동안 같이 쓰고, 받는
  중이면 그 요청을 같이 기다립니다. 10초가 지난 목록은 먼저 보여 주고
  뒤에서 새로 받습니다 — 1분씩 붙잡아 두니 남이 올린 공연이 늦게 보였습니다.
*/
const SHOWS_TTL = 10 * 1000
/** 열쇠는 「몇 건 · 지난 공연 포함 여부」 — 달력만 지난 공연까지 받습니다 */
const showsCache = new Map<string, { at: number; shows: PublicShow[] }>()
const showsInFlight = new Map<string, Promise<PublicShow[]>>()
if (typeof window !== 'undefined') {
  window.addEventListener(SHOWS_CHANGED, () => showsCache.clear())
}
// 돌아오면 옛것으로 칩니다. 지우지는 않습니다 — 새로 받는 동안 보여 줄 것입니다
onCameBack(() => showsCache.forEach((hit) => (hit.at = 0)))

function fetchShows(limit: number, past: boolean): Promise<PublicShow[]> {
  const key = `${limit}${past ? '+past' : ''}`
  const going = showsInFlight.get(key)
  if (going) return going
  const p = callEvents<{ events?: ServerEvent[] }>('list', past ? { limit, includePast: true } : { limit })
    .then((data) => {
      const shows = (data.events || []).map(toShow)
      showsCache.set(key, { at: Date.now(), shows })
      return shows
    })
    .finally(() => showsInFlight.delete(key))
  showsInFlight.set(key, p)
  return p
}

function freshShows(key: string): PublicShow[] | null {
  const hit = showsCache.get(key)
  return hit && Date.now() - hit.at < SHOWS_TTL ? hit.shows : null
}

/** `past` 를 주면 지난 공연까지 받습니다 (최근 것부터 `limit` 건). 달력이 지난 달을 그릴 때 씁니다 */
export function usePublicShows(limit = 60, past = false): ShowsLoad {
  const back = useCameBack()
  const key = `${limit}${past ? '+past' : ''}`
  const [load, setLoad] = useState<ShowsLoad>(() => {
    const cached = showsCache.get(key)?.shows
    return cached ? { state: 'ready', shows: cached } : { state: 'loading', shows: [] }
  })

  useEffect(() => {
    if (freshShows(key)) return
    let alive = true
    const run = async () => {
      try {
        const shows = await fetchShows(limit, past)
        if (!alive) return
        setLoad({ state: 'ready', shows })
      } catch {
        // 못 읽었을 때 「공연이 없어요」 라고 하면 거짓말이 됩니다.
        // 화면이 상태를 보고 다르게 말할 수 있게 구분해 둡니다.
        // 보여 주던 목록이 있으면 그대로 둡니다
        if (alive) setLoad((cur) => (cur.state === 'ready' ? cur : { state: 'failed', shows: [] }))
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [limit, past, key, back])

  return load
}

/** 이번 주(오늘부터 7일) 안에 열리는 것만 */
export function thisWeek(shows: PublicShow[], now = Date.now()): PublicShow[] {
  const end = now + 7 * 24 * 60 * 60 * 1000
  return shows.filter((s) => s.startsAt >= now - 12 * 60 * 60 * 1000 && s.startsAt <= end)
}

/**
 * 아직 안 끝난 공연을 가까운 날 순으로.
 *
 * 홈이 「이번 주」 만 보고 있어서, 공연이 2주 뒤에 있으면 올라와 있는데도
 * 「없어요」 였습니다. 이번 주가 비면 이 목록의 앞쪽을 대신 보여 줍니다.
 */
export function upcoming(shows: PublicShow[], now = Date.now()): PublicShow[] {
  return shows
    .filter((s) => s.startsAt >= now - 12 * 60 * 60 * 1000)
    .sort((a, b) => a.startsAt - b.startsAt)
}

/** '12/26' 꼴로 */
export function shortDate(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/**
 * 서버 공연을 지도·달력이 쓰는 모양으로 옮깁니다.
 *
 * 좌표(`lat`·`lng`)는 서버가 주소로 찾아 둔 값입니다. 못 찾은 공연은
 * **0 으로 둡니다.** 아무 값이나 넣으면 엉뚱한 곳에 핀이 꽂혀서, 그걸
 * 보고 찾아간 사람은 공연장이 아닌 데에 서 있게 됩니다. 핀을 못 꽂는
 * 것보다 틀린 데 꽂는 쪽이 나쁩니다. 지도는 좌표가 0 인 것을 걸러 내고,
 * 달력은 좌표를 안 쓰니 그대로 섭니다.
 */
export interface BrowseShow {
  id: string
  title: string
  venue: string
  region: string
  date: string
  lat: number
  lng: number
  rough?: boolean
  poster?: string
  at: string
  when: 'today' | 'week' | 'later'
  genre: string
  free: boolean
  real: boolean
}

function localAt(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']

export function toBrowseShow(s: PublicShow, now = Date.now()): BrowseShow {
  const d = new Date(s.startsAt)
  const day = 24 * 60 * 60 * 1000
  const today = new Date(now)
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate()
  return {
    id: s.id,
    title: s.title,
    venue: s.venueName,
    region: '',
    date: `${d.getMonth() + 1}.${d.getDate()} (${WEEKDAY[d.getDay()]}) ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
    lat: s.lat,
    lng: s.lng,
    rough: s.rough,
    poster: s.poster || undefined,
    at: localAt(s.startsAt),
    when: sameDay ? 'today' : s.startsAt <= now + 7 * day ? 'week' : 'later',
    genre: s.clubName,
    free: s.price === 0,
    real: true,
  }
}
