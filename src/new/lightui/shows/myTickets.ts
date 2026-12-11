import { useEffect, useState } from 'react'
import { callEvents } from '../auth/bandyApi.ts'
import { getSession } from '../auth/kakao.ts'

/**
 * 내가 예매한 것을 서버에서 받아 옵니다.
 *
 * 전에는 이 화면이 적어 둔 다섯 장만 들고 있었습니다. 그것도 데모
 * 계정에만 보여 줬으니, 진짜로 예매한 사람은 **빈 목록**을 봤습니다.
 * 예매는 됐는데 「내 티켓」 이 비어 있으면 안 된 것으로 읽습니다.
 *
 * 서버는 **이름과 번호**로 찾습니다 (`my-reservations`). 로그인을 안 봅니다 —
 * 계정 없이 예매하는 길을 열어 두었기 때문입니다. 그래서 둘 다 있어야
 * 부를 수 있고, 없으면 조용히 빈 목록입니다.
 */

export interface ServerTicket {
  id: string
  eventId: string
  eventTitle: string
  clubName: string
  headcount: number
  status: string
  payState: string
  startsAt: number
  poster?: string
  venueName?: string
}

type Load =
  | { state: 'off' }
  | { state: 'loading' }
  | { state: 'done'; tickets: ServerTicket[] }

export function useMyTickets(): Load {
  const [load, setLoad] = useState<Load>({ state: 'off' })

  const session = getSession()
  const name = session?.nickname ?? ''
  const phone = session?.phone ?? ''

  useEffect(() => {
    // 이름과 번호가 둘 다 있어야 찾을 수 있습니다
    if (!name.trim() || (phone || '').replace(/\D/g, '').length < 9) {
      setLoad({ state: 'off' })
      return
    }
    let alive = true
    setLoad({ state: 'loading' })
    const run = async () => {
      try {
        const data = await callEvents<{ reservations?: ServerTicket[] }>('my-reservations', {
          name,
          phone,
        })
        if (alive) setLoad({ state: 'done', tickets: data.reservations ?? [] })
      } catch {
        // 서버가 안 닿아도 화면은 떠야 합니다 — 적어 둔 것이 있으면 그게 보입니다
        if (alive) setLoad({ state: 'off' })
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [name, phone])

  return load
}

const DAY = ['일', '월', '화', '수', '목', '금', '토']

/** `11.22 (일) 19:00 · 라디오가가` 모양으로 */
export function whenText(startsAt: number, venue?: string): string {
  if (!startsAt) return ''
  const d = new Date(startsAt)
  const p = (n: number) => String(n).padStart(2, '0')
  const head = `${p(d.getMonth() + 1)}.${p(d.getDate())} (${DAY[d.getDay()]}) ${p(d.getHours())}:${p(d.getMinutes())}`
  return venue ? `${head} · ${venue}` : head
}

/** 오늘 하는 공연인지 — 당일이면 티켓 대신 공연 화면으로 보냅니다 */
export function isToday(startsAt: number): boolean {
  if (!startsAt) return false
  const a = new Date(startsAt)
  const b = new Date()
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}
