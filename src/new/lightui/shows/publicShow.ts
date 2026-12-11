import { useEffect, useState } from 'react'
import { callEvents } from '../auth/bandyApi.ts'
import type { MyShow } from './myShows.ts'

/**
 * 공연 하나를 **누구나** 읽습니다.
 *
 * 상세 화면은 「내가 만든 공연」 에서만 찾고 있었습니다. 내가 만든 공연은
 * 내 기기에만 있었으니, 예매 링크를 받은 관객 화면에서는 늘 「그 공연을
 * 찾을 수 없어요」 였습니다 — 연 적이 없는 것과 같습니다.
 */
export type ShowLoad =
  | { state: 'loading' }
  | { state: 'found'; show: MyShow }
  | { state: 'missing' }

interface ServerEvent {
  id: string
  clubId?: string
  clubName?: string
  title?: string
  startsAt?: number
  venueName?: string
  poster?: string
}

function toLocalInput(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function usePublicShow(showId: string): ShowLoad {
  const [load, setLoad] = useState<ShowLoad>({ state: 'loading' })

  useEffect(() => {
    if (!showId) {
      setLoad({ state: 'missing' })
      return
    }
    let alive = true
    const run = async () => {
      try {
        const data = await callEvents<{ event?: ServerEvent }>('get', { eventId: showId })
        if (!alive) return
        setLoad(
          data.event
            ? {
                state: 'found',
                show: {
                  id: data.event.id,
                  clubId: data.event.clubId || '',
                  clubName: data.event.clubName || '',
                  title: data.event.title || '',
                  at: toLocalInput(data.event.startsAt || 0),
                  venue: data.event.venueName || '',
                  poster: data.event.poster || undefined,
                },
              }
            : { state: 'missing' },
        )
      } catch {
        if (alive) setLoad({ state: 'missing' })
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [showId])

  return load
}
