import { useEffect, useState } from 'react'
import { callEvents } from '../auth/bandyApi.ts'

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
  return {
    id: e.id,
    clubId: e.clubId || '',
    clubName: e.clubName || '',
    title: e.title || '',
    startsAt: Number(e.startsAt || 0),
    venueName: e.venueName || '',
    poster: e.poster || '',
    price: Number(e.price ?? 0),
    seatsLeft: e.seatsLeft === null || e.seatsLeft === undefined ? null : Number(e.seatsLeft),
    stage: String(e.stage ?? ''),
  }
}

export function usePublicShows(limit = 60): ShowsLoad {
  const [load, setLoad] = useState<ShowsLoad>({ state: 'loading', shows: [] })

  useEffect(() => {
    let alive = true
    const run = async () => {
      try {
        const data = await callEvents<{ events?: ServerEvent[] }>('list', { limit })
        if (!alive) return
        setLoad({ state: 'ready', shows: (data.events || []).map(toShow) })
      } catch {
        // 못 읽었을 때 「공연이 없어요」 라고 하면 거짓말이 됩니다.
        // 화면이 상태를 보고 다르게 말할 수 있게 구분해 둡니다.
        if (alive) setLoad({ state: 'failed', shows: [] })
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [limit])

  return load
}

/** 이번 주(오늘부터 7일) 안에 열리는 것만 */
export function thisWeek(shows: PublicShow[], now = Date.now()): PublicShow[] {
  const end = now + 7 * 24 * 60 * 60 * 1000
  return shows.filter((s) => s.startsAt >= now - 12 * 60 * 60 * 1000 && s.startsAt <= end)
}

/** '12/26' 꼴로 */
export function shortDate(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
