import { useMyReservations, type Reservation } from '../tickets/reservations.ts'
import { useRemembered } from '../local/remember.ts'
import { useRole } from '../auth/role.ts'
import { useManagedJoins, useJoinedLately } from '../auth/managedJoins.ts'
import { getSession } from '../auth/kakao.ts'
import { notifications as n } from '../../mocks/bandyLight.ts'
import { DEMO } from '../demo.ts'
import { P } from '../paths.ts'
import { useEffect } from 'react'
import { callJoins, hasAuthToken } from '../auth/bandyApi.ts'
import { useNewBookings } from './bookings.ts'
import { useMembership } from '../auth/membership.ts'
import { sharedShowLine, useExchange } from '../clubs/exchange.ts'

/**
 * 알림 목록 — 알림 화면과 홈의 종 아이콘이 같이 씁니다.
 *
 * 알림을 서버에서 받아 오는 길은 아직 없습니다. 그래서 실제로 쓰는 사람의
 * 알림 화면은 늘 비어 있었습니다. 지금은 **내 예매에서 알 수 있는 것**
 * (예매가 확정됐는지, 공연이 내일인지, 오늘인지)과 **내가 운영하는 동아리에
 * 들어온 참여 신청**을 알림으로 만듭니다. 지어낸 소식은 없습니다.
 *
 * 읽었는지는 **계정에** 남깁니다(서버 `notice-read`). 전에는 기기에만 적어서,
 * 한 기기에서 읽고 다른 기기로 들어오면 같은 알림이 다시 새것으로 떴습니다.
 * 기기에도 사본을 두어 서버가 안 될 때도 읽은 것은 읽은 것으로 보입니다.
 * 알림 화면을 열었다 나가면 읽은 것으로 칩니다.
 */

export interface Notice {
  key: string
  initial: string
  title: string
  sub: string
  /** 누르면 가는 곳. 갈 곳이 없는 알림도 있습니다 */
  to?: string
  /** 어느 동아리 일인지 — 누르면 그 동아리로 바꾼 뒤에 갑니다 */
  clubId?: string
  unread: boolean
}

const DAY = 24 * 60 * 60 * 1000

function dayStart(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function clock(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 「12.12 받음」 — 날짜를 모르면 비웁니다 */
function joinedDay(iso: string): string {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const d = new Date(ms)
  return `${d.getMonth() + 1}.${d.getDate()} 받음`
}

/** 내 예매에서 알림을 만듭니다. 취소한 예매와 아직 못 올린 사본은 뺍니다 */
export function noticesFrom(items: Reservation[], now: number): Omit<Notice, 'unread'>[] {
  const today: Omit<Notice, 'unread'>[] = []
  const tomorrow: Omit<Notice, 'unread'>[] = []
  const confirmed: Omit<Notice, 'unread'>[] = []

  for (const r of items) {
    if (r.pending || r.payState === 'cancelled') continue
    const initial = (r.clubName || r.eventTitle || '·').slice(0, 1)
    const to = P.ticket(r.eventId)
    const days = r.startsAt ? Math.round((dayStart(r.startsAt) - dayStart(now)) / DAY) : null

    if (days === 0 && r.payState !== 'entered') {
      today.push({
        key: `d0:${r.eventId}`,
        initial,
        title: '오늘 공연입니다',
        sub: `${r.eventTitle} · ${clock(r.startsAt)} 시작`,
        to,
      })
    }
    if (days === 1) {
      tomorrow.push({
        key: `d1:${r.eventId}`,
        initial,
        title: '공연이 내일입니다',
        sub: `${r.eventTitle} · ${clock(r.startsAt)} 시작`,
        to,
      })
    }
    // 지난 공연의 확정 소식은 다시 꺼내지 않습니다
    if (r.payState === 'confirmed' && (days === null || days >= 0)) {
      confirmed.push({
        key: `ok:${r.eventId}`,
        initial,
        title: '예매가 확정됐습니다',
        sub: `${r.eventTitle} · 티켓에서 QR 을 확인하실 수 있습니다`,
        to,
      })
    }
  }
  return [...today, ...tomorrow, ...confirmed]
}

const DEMO_TO: Record<string, string> = {
  joins: P.joinRequests,
  proposal: P.proposal('1'),
  ticket: P.ticket('glow'),
  show: P.show('glow'),
}

const NONE: string[] = []

/*
  서버의 읽음 목록은 한 번 불러오면 다시 묻지 않습니다 — 홈의 종과 알림 화면이
  같이 이 훅을 씁니다. 읽음을 적을 때 서버도 새 목록을 돌려줍니다.
*/
let serverRead: Promise<string[]> | null = null
function loadServerRead(): Promise<string[]> {
  if (!hasAuthToken()) return Promise.resolve([])
  serverRead ??= callJoins<{ read?: string[] }>('notice-read', { add: [] })
    .then((d) => d.read ?? [])
    .catch(() => {
      serverRead = null
      return []
    })
  return serverRead
}

export function useNoticeFeed() {
  const { isManager } = useRole()
  const { items } = useMyReservations()
  const [read, setRead] = useRemembered<string[]>('notiRead', NONE)
  // 다른 기기에서 읽은 것을 합칩니다
  useEffect(() => {
    let alive = true
    void loadServerRead().then((keys) => {
      if (!alive || keys.length === 0) return
      setRead([...new Set([...read, ...keys])].slice(-300))
    })
    return () => {
      alive = false
    }
    // 처음 한 번만 — 읽음이 바뀔 때마다 서버에 다시 묻지 않습니다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /*
    적어 둔 알림은 데모에서만 섭니다. 「입금이 확인됐어요」 「공연이
    내일이에요」 는 멜로딕 것이라, 실제로 쓰는 사람에게 보여 주면 있지도 않은
    예매를 확인하러 갑니다. 알림마다 누구에게 갈 수 있는지(`who`)로 거릅니다.
  */
  const signedUp = getSession() !== null
  const canSee = (who: 'all' | 'manager' | 'ticket') => {
    if (!signedUp) return true
    if (who === 'manager') return isManager
    if (who === 'ticket') return false
    return true
  }
  const demo = (rows: { initial: string; title: string; sub: string; to?: string; who: 'all' | 'manager' | 'ticket' }[]) =>
    rows
      .filter((i) => canSee(i.who))
      .map((i) => ({ key: i.title, initial: i.initial, title: i.title, sub: i.sub, to: i.to ? DEMO_TO[i.to] : undefined }))

  const mark = (rows: Omit<Notice, 'unread'>[], fresh: boolean): Notice[] =>
    rows.map((i) => ({ ...i, unread: fresh && !read.includes(i.key) }))

  /*
    참여 신청 — 받아 주기 전까지 남습니다. 동아리를 둘 운영하면 보고 있지 않은
    쪽 신청도 여기 표시됩니다.
  */
  const waiting = useManagedJoins()
  const joins: Omit<Notice, 'unread'>[] = waiting.map((w) => ({
    key: `join:${w.id}`,
    initial: w.name.slice(0, 1),
    title: `${w.name}님이 참여를 신청했습니다`,
    sub: `${w.clubName} · 들어온 신청에서 승인하실 수 있습니다`,
    to: P.joinRequests,
    clubId: w.clubId,
  }))

  /*
    받은 교류 신청 · 공동 공연 확인 요청 — 수락하거나 거절하기 전까지 남습니다.
    교류 화면을 열어 봐야만 온 줄 알았습니다. 보고 있는 동아리의 것만 읽습니다.
  */
  const { membership } = useMembership()
  const exchange = useExchange(!DEMO && isManager ? membership?.clubId : undefined)
  const asks: Omit<Notice, 'unread'>[] = exchange.pendingReceived.map((c) => ({
    // 거절된 뒤 다시 온 신청은 새 알림입니다 — 받은 때를 같이 적습니다
    key: `exchange:${c.id}:${c.createdAt ?? ''}`,
    initial: c.fromClubName.slice(0, 1),
    title: c.sharedShow
      ? `${c.fromClubName}에서 공동 공연 확인을 요청했습니다`
      : `${c.fromClubName}에서 교류를 신청했습니다`,
    sub: [c.sharedShow ? sharedShowLine(c.sharedShow) : c.toClubName, '교류에서 수락하실 수 있습니다'].filter(Boolean).join(' · '),
    to: P.connections,
    clubId: c.toClubId,
  }))

  // 새 예매 — 운영하는 동아리 공연에 최근 들어온 것 (bookings.ts)
  const bookings = useNewBookings()
  const today = mark(DEMO ? demo(n.today) : [...joins, ...asks, ...bookings, ...noticesFrom(items, Date.now())], true)
  /*
    지난 알림 — 받아 준 부원. 신청을 받고 나면 알림에서 사라져서, 누가 언제
    들어왔는지 다시 볼 곳이 없었습니다. 받은 신청은 서버에 남아 있어 그것을 읽습니다.
  */
  const joinedLately = useJoinedLately()
  const joinedRows: Omit<Notice, 'unread'>[] = joinedLately.map((j) => ({
    key: `joined:${j.id}`,
    initial: j.name.slice(0, 1),
    title: `${j.name}님이 부원이 되었습니다`,
    sub: [j.clubName, joinedDay(j.at)].filter(Boolean).join(' · '),
    to: P.clubMembers,
    clubId: j.clubId,
  }))
  /*
    받은 지 이레가 안 된 부원은 읽기 전까지 「새로 들어온 부원」 입니다 — 다른
    운영진이 받아 줬어도 나는 몰랐을 수 있습니다. 홈 맨 위와 종의 숫자에 같이
    들어갑니다. 더 오래된 것은 지난 알림에만 남습니다.
  */
  const WEEK = 7 * DAY
  const week: Notice[] = DEMO
    ? mark(demo(n.thisWeek), false)
    : joinedRows.map((row, i) => {
        const at = Date.parse(joinedLately[i]?.at ?? '')
        const recent = Number.isFinite(at) && Date.now() - at < WEEK
        return { ...row, unread: recent && !read.includes(row.key) }
      })
  const newMembers = week.filter((i) => i.unread && i.key.startsWith('joined:'))
  const unread = [...today, ...week].filter((i) => i.unread).map((i) => i.key)

  return {
    today,
    week,
    /** 아직 안 본 새 부원 — 홈 맨 위에 표시됩니다 */
    newMembers,
    /** 수락을 기다리는 교류 신청 · 공동 공연 확인 요청 — 홈 맨 위의 운영 줄에 표시됩니다 */
    exchangeAsks: exchange.pendingReceived,
    /** 안 읽은 알림 수 — 홈의 종 아이콘에 붙습니다 */
    unreadCount: unread.length,
    unreadKeys: unread,
    /** 읽은 것으로 적습니다 — 기기와 계정 둘 다. 오래된 것부터 버려 300개까지만 둡니다 */
    markRead: (keys: string[]) => {
      if (keys.length === 0) return
      setRead([...new Set([...read, ...keys])].slice(-300))
      if (hasAuthToken()) {
        serverRead = callJoins<{ read?: string[] }>('notice-read', { add: keys })
          .then((d) => d.read ?? [])
          .catch(() => {
            serverRead = null
            return []
          })
      }
    },
  }
}
