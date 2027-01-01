import { useCallback, useEffect, useRef, useState } from 'react'
import { onCameBack, useCameBack } from '../cameBack.ts'
import { callEvents, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import type { PastedGuest } from './pastedGuests.ts'

/**
 * 운영진이 보는 예매자 — **누가 몇 장 예매했는가.**
 *
 * 이게 없을 때 운영진은 자기 공연을 누가 예매했는지 영영 몰랐습니다.
 * 예매는 관객 폰에만 남았고, 공연 당일 입구에서 명단 대신 서로의 기억을
 * 맞춰 봐야 했습니다. 서버의 `club-reservations` 는 처음부터 있었습니다.
 *
 * 기기에 베껴 두지 않습니다 — 남의 이름과 연락처라, 운영진이 아닌 사람이
 * 그 기기를 쓰게 되면 그대로 보입니다. 서버에 물어보고 화면에만 둡니다.
 */

export interface ClubReservation {
  id: string
  eventId: string
  eventTitle: string
  name: string
  phone: string
  /** 운영진이 넣은 예매자(구글 폼 등) — 전화번호 대신 뒷자리만 있습니다 */
  external?: boolean
  phoneTail?: string
  headcount: number
  payState: 'waiting' | 'reported' | 'confirmed' | 'entered' | 'cancelled'
  viaConnection: boolean
  /** 예매할 때 그 사람이 든 동아리. 우리 동아리 부원이거나 동아리가 없으면 이름이 빈 글자 */
  sourceClubId?: string
  sourceClubName?: string
  /** 예매할 때 함께 산 굿즈 · 음료 */
  addons?: { id: string; name: string; price: number; qty: number }[]
  /** 그중 예매한 뒤에 더 담아 아직 입금 확인 전인 것 */
  dueAddons?: { id: string; qty: number }[]
  startsAt: number
  createdAt: number
}

export interface ClubSummary {
  total: number
  headcount: number
  viaConnection: number
  attended: number
  cancelled: number
}

export type ClubLoad =
  | { state: 'loading' }
  | { state: 'ready'; rows: ClubReservation[]; summary: ClubSummary }
  | { state: 'error'; message: string }

const EMPTY_SUMMARY: ClubSummary = {
  total: 0,
  headcount: 0,
  viaConnection: 0,
  attended: 0,
  cancelled: 0,
}

function failMessage(error: unknown): string {
  if (error instanceof NoServerError) {
    return '서버에 연결하지 못했습니다. 인터넷을 확인하고 다시 불러오세요.'
  }
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'not_a_manager') return '이 동아리 운영진만 예매자를 볼 수 있습니다.'
  if (code === 'club_not_found') return '그 동아리를 찾지 못했습니다.'
  if (code === 'invalid_club_id') return '어느 동아리의 공연인지 알 수 없습니다.'
  return '예매자를 불러오지 못했습니다. 잠시 뒤 다시 불러오세요.'
}

/*
  예매자 명단은 읽을 때마다 그 동아리 예매 수만큼 Firestore 읽기가 듭니다.
  운영 · 예매자 · 공연 화면과 알림이 저마다 읽어서, 화면을 오갈 때마다 같은
  명단을 다시 읽었습니다. 10초 동안은 한 번 읽은 것을 같이 씁니다(1분이던
  때는 방금 들어온 예매가 늦게 보였습니다). 「다시
  불러오기」 · 입금 관리는 새로 읽고, 읽은 것을 여기에 넣어 둡니다.
*/
const FRESH_MS = 10_000
const cached = new Map<string, { at: number; data: Promise<unknown> }>()
onCameBack(() => cached.clear())

export function fetchClubReservations<T>(clubId: string, fresh = false): Promise<T> {
  const hit = cached.get(clubId)
  if (!fresh && hit && Date.now() - hit.at < FRESH_MS) return hit.data as Promise<T>
  const data = callEvents<T & { ok?: boolean; error?: string }>('club-reservations', { clubId })
  cached.set(clubId, { at: Date.now(), data })
  data.catch(() => cached.delete(clubId))
  return data
}

/** 서버가 한 번에 받는 수 (clubEventsApi.js 의 EXTERNAL_MAX) */
const ADD_CHUNK = 100

/**
 * 밴디 밖에서 받은 예매자를 이 공연 명단에 넣습니다. 이미 넣은 사람은 서버가
 * 건너뛰므로 같은 명단을 다시 붙여도 늘지 않습니다.
 */
export async function addGuests(clubId: string, eventId: string, guests: PastedGuest[]) {
  const sum = { added: 0, already: 0, full: 0 }
  for (let i = 0; i < guests.length; i += ADD_CHUNK) {
    const r = await callEvents<{ ok?: boolean; error?: string; added?: number; already?: number; full?: number }>(
      'club-add-guests',
      { clubId, eventId, guests: guests.slice(i, i + ADD_CHUNK) },
    )
    sum.added += r.added ?? 0
    sum.already += r.already ?? 0
    sum.full += r.full ?? 0
  }
  cached.delete(clubId)
  return sum
}

/** 운영진이 넣은 예매자를 명단에서 지웁니다 */
export async function removeGuest(clubId: string, reservationId: string) {
  await callEvents('club-remove-guest', { clubId, reservationId })
  cached.delete(clubId)
}

/**
 * 한 공연의 예매자. 서버는 동아리 단위로 돌려주므로 공연으로 거릅니다
 * (`eventId` 를 비워 두면 그 동아리 공연 전부).
 */
export function useClubReservations(clubId: string, eventId = '') {
  const [load, setLoad] = useState<ClubLoad>({ state: 'loading' })
  const [tick, setTick] = useState(0)
  const back = useCameBack()
  const seenBack = useRef(back)

  useEffect(() => {
    // 돌아와서 다시 받는 것은 조용히 — 보던 명단을 「불러오는 중」 으로 지우지 않습니다
    const quiet = seenBack.current !== back
    seenBack.current = back
    if (!clubId) {
      setLoad({ state: 'error', message: '어느 동아리의 공연인지 알 수 없습니다.' })
      return
    }
    let alive = true
    if (!quiet) setLoad({ state: 'loading' })
    const run = async () => {
      try {
        const data = await fetchClubReservations<{
          reservations?: ClubReservation[]
          summary?: Partial<ClubSummary>
        }>(clubId, tick > 0)
        if (!alive) return
        const all = data.reservations ?? []
        const rows = eventId ? all.filter((r) => r.eventId === eventId) : all
        /**
         * 서버가 준 합은 **동아리 전체**의 합입니다. 한 공연만 보고 있을
         * 때 그 숫자를 그대로 쓰면, 이 공연 예매가 3건인데 머리 위에
         * 「17명」 이 떠 있습니다. 거른 줄에서 다시 셉니다.
         */
        const summary: ClubSummary = eventId
          ? {
              total: rows.filter((r) => r.payState !== 'cancelled').length,
              headcount: rows
                .filter((r) => r.payState !== 'cancelled')
                .reduce((sum, r) => sum + (r.headcount || 1), 0),
              viaConnection: rows.filter(
                (r) => r.viaConnection && r.payState !== 'cancelled',
              ).length,
              attended: rows.filter((r) => r.payState === 'entered').length,
              cancelled: rows.filter((r) => r.payState === 'cancelled').length,
            }
          : { ...EMPTY_SUMMARY, ...(data.summary ?? {}) }
        setLoad({ state: 'ready', rows, summary })
      } catch (e) {
        if (alive) {
          setLoad((cur) =>
            quiet && cur.state === 'ready' ? cur : { state: 'error', message: failMessage(e) },
          )
        }
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [clubId, eventId, tick, back])

  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { load, reload }
}
