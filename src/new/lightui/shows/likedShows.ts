import { useEffect, useState } from 'react'
import { callEvents } from '../auth/bandyApi.ts'
import { DEMO } from '../demo.ts'
import { mapShows } from '../../mocks/bandyLight.ts'

/**
 * 찜해 둔 공연을 공연 하나하나로 되돌립니다.
 *
 * 찜은 공연 id 만 기기에 남습니다 (`lightui/likes.ts`). 그래서 「찜한
 * 공연 3」 이라고 세어 놓고도 그 셋이 무슨 공연인지 아는 데가 없었습니다.
 * 서버 목록을 한 번 읽어 그 id 들만 골라 냅니다 — 공연마다 따로 묻지
 * 않습니다.
 */
export interface LikedShow {
  id: string
  title: string
  sub: string
  poster: string
  startsAt: number
}

interface ServerEvent {
  id: string
  title?: string
  startsAt?: number | null
  venueName?: string
  poster?: string
}

export type LikedLoad =
  | { state: 'loading' }
  | { state: 'done'; shows: LikedShow[]; missing: number }

const DAY = ['일', '월', '화', '수', '목', '금', '토']

/** `11.22 (일) 19:00 · 라디오가가` — 모르는 토막은 빼고 잇습니다 */
function sub(startsAt: number, venue?: string): string {
  const bits: string[] = []
  if (startsAt) {
    const d = new Date(startsAt)
    const p = (n: number) => String(n).padStart(2, '0')
    bits.push(
      `${d.getMonth() + 1}.${d.getDate()} (${DAY[d.getDay()]}) ${p(d.getHours())}:${p(d.getMinutes())}`,
    )
  }
  if (venue) bits.push(venue)
  return bits.join(' · ')
}

/** 적어 둔 공연 — 데모에서만. 홈의 하트는 이것들에 붙습니다 */
function fromMock(id: string): LikedShow | null {
  const show = mapShows.find((s) => s.id === id)
  if (!show) return null
  return {
    id: show.id,
    title: show.title,
    sub: `${show.date} · ${show.venue}`,
    poster: show.poster ?? '',
    startsAt: new Date(show.at).getTime() || 0,
  }
}

/**
 * @param ids 찜해 둔 공연 id. 순서는 찜한 순서입니다
 *
 * `missing` 은 찜은 해 뒀는데 지금 목록에서 못 찾은 수입니다 — 지워진
 * 공연이거나 서버가 안 닿는 때입니다. 0 이 아니면 화면이 그렇게 말합니다.
 */
export function useLikedShows(ids: string[]): LikedLoad {
  const [load, setLoad] = useState<LikedLoad>({ state: 'loading' })
  const key = ids.join(',')

  useEffect(() => {
    const wanted = key ? key.split(',') : []
    if (wanted.length === 0) {
      setLoad({ state: 'done', shows: [], missing: 0 })
      return
    }
    let alive = true
    setLoad({ state: 'loading' })
    const run = async () => {
      let found: LikedShow[] = []
      try {
        const data = await callEvents<{ events?: ServerEvent[] }>('list', {
          includePast: true,
          limit: 300,
        })
        const byId = new Map((data.events ?? []).map((e) => [e.id, e]))
        found = wanted
          .map((id) => byId.get(id))
          .filter((e): e is ServerEvent => Boolean(e))
          .map((e) => ({
            id: e.id,
            title: e.title || '공연',
            sub: sub(e.startsAt || 0, e.venueName),
            poster: e.poster || '',
            startsAt: e.startsAt || 0,
          }))
      } catch {
        // 서버가 안 닿아도 화면은 떠야 합니다 — 적어 둔 것이 있으면 그게 보입니다
        found = []
      }
      if (!alive) return
      if (DEMO) {
        const have = new Set(found.map((s) => s.id))
        const mock = wanted
          .filter((id) => !have.has(id))
          .map(fromMock)
          .filter((s): s is LikedShow => s !== null)
        found = [...found, ...mock]
      }
      // 가까운 공연 먼저. 날짜를 모르는 것은 뒤로
      const shows = [...found].sort((a, b) => (a.startsAt || Infinity) - (b.startsAt || Infinity))
      setLoad({ state: 'done', shows, missing: wanted.length - shows.length })
    }
    void run()
    return () => {
      alive = false
    }
  }, [key])

  return load
}
