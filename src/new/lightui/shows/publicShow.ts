import { useEffect, useState } from 'react'
import { callEvents } from '../auth/bandyApi.ts'
import type { MyShow } from './myShows.ts'

/**
 * 공연 하나를 누구나 읽습니다.
 *
 * 상세 화면은 「내가 만든 공연」 에서만 찾고 있었습니다. 내가 만든 공연은
 * 내 기기에만 있었으니, 예매 링크를 받은 관객 화면에서는 늘 「그 공연을
 * 찾을 수 없어요」 였습니다.
 */
export type ShowLoad =
  | { state: 'loading' }
  | { state: 'found'; show: MyShow; sale: ShowSale }
  | { state: 'missing' }

interface ServerEvent {
  id: string
  clubId?: string
  clubName?: string
  title?: string
  startsAt?: number
  venueName?: string
  poster?: string
  description?: string
  venueAddress?: string
  doorsAt?: string
  price?: number
  capacity?: number
  seatsLeft?: number | null
  stage?: string
}

/**
 * 예매 화면이 쓰는 값 — 공연마다 다릅니다.
 *
 * 전에는 예매 화면이 목에서 가격을 읽었습니다. 공연이 뭐든 15,000원에
 * 수수료가 붙었고, 무료 공연도 그렇게 떴습니다. 돈을 받는 화면에
 * 적힌 숫자가 공연과 다르면 그건 그냥 틀린 것입니다.
 */
export interface ShowSale {
  price: number
  capacity: number
  seatsLeft: number | null
  stage: string
  /** 공연 설명 — 셋리스트가 여기 들어옵니다 */
  description: string
  venueAddress: string
  doorsAt: string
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
                sale: {
                  price: Number(data.event.price ?? 0),
                  capacity: Number(data.event.capacity ?? 0),
                  seatsLeft:
                    data.event.seatsLeft === null || data.event.seatsLeft === undefined
                      ? null
                      : Number(data.event.seatsLeft),
                  stage: String(data.event.stage ?? ''),
                  description: data.event.description || '',
                  venueAddress: data.event.venueAddress || '',
                  doorsAt: data.event.doorsAt || '',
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
