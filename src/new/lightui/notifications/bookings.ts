import { useEffect, useState } from 'react'
import { hasAuthToken } from '../auth/bandyApi.ts'
import { fetchClubReservations } from '../tickets/clubReservations.ts'
import { useMembership } from '../auth/membership.ts'
import { useCameBack } from '../cameBack.ts'
import { P } from '../paths.ts'
import type { Notice } from './feed.ts'

/**
 * 새 예매 — 운영하는 동아리 공연에 최근 사흘 안에 들어온 예매.
 *
 * 운영진은 예매가 늘었는지 운영 화면을 열어 세어 봐야 알았습니다. 서버의
 * 예매자 명단(`club-reservations`)을 읽어 알림으로 만듭니다. 취소한 예매는
 * 뺍니다. 명단은 기기에 남기지 않습니다 — 남의 이름과 연락처입니다.
 */
const RECENT = 3 * 24 * 60 * 60 * 1000
const MAX = 30

interface Row {
  id: string
  eventId: string
  eventTitle: string
  name: string
  headcount: number
  payState: string
  createdAt: number
}

export function useNewBookings(): Omit<Notice, 'unread'>[] {
  const { memberships } = useMembership()
  const clubIds = memberships.filter((m) => m.role === 'manager').map((m) => m.clubId)
  const key = clubIds.join(',')
  const [rows, setRows] = useState<Omit<Notice, 'unread'>[]>([])
  const back = useCameBack()

  useEffect(() => {
    if (!key || !hasAuthToken()) {
      setRows([])
      return
    }
    let alive = true
    const since = Date.now() - RECENT
    void Promise.all(
      key.split(',').map((clubId) =>
        fetchClubReservations<{ reservations?: Row[] }>(clubId)
          .then((d) => (d.reservations ?? []).map((r) => ({ ...r, clubId })))
          .catch(() => []),
      ),
    ).then((lists) => {
      if (!alive) return
      const fresh = lists
        .flat()
        .filter((r) => r.payState !== 'cancelled' && Number(r.createdAt) >= since)
        .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
        .slice(0, MAX)
      setRows(
        fresh.map((r) => ({
          key: `bk:${r.id}`,
          initial: (r.name || '·').slice(0, 1),
          title: `${r.name}님이 예매했습니다`,
          sub: `${r.eventTitle || '공연'} · ${r.headcount || 1}매`,
          to: P.showGuests(r.eventId),
          clubId: r.clubId,
        })),
      )
    })
    return () => {
      alive = false
    }
  }, [key, back])

  return rows
}
