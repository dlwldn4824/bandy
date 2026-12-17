import { useCallback, useEffect, useMemo, useState } from 'react'
import { callConnections, hasAuthToken, JoinApiError, NoServerError } from '../auth/bandyApi.ts'
import { useRemembered } from '../local/remember.ts'

/**
 * 교류 — 동아리가 다른 동아리에게 손을 내미는 자리.
 *
 * 서버(`server/lib/clubConnectionsApi.js`)에는 신청·받은함·응답·물리기가
 * 다 있었는데 화면이 아무것도 안 불렀습니다. 그래서 앱 안에서는 교류를
 * 맺을 길이 **아예 없었습니다** — 노을과 멜로딕이 실제로 해 온 연합공연이
 * 밴디 안에서는 일어날 수가 없었습니다.
 *
 * 교류는 사람 대 사람이 아니라 **동아리 대 동아리**입니다. 한 사람이 여러
 * 동아리의 운영진일 수 있어서, 부르는 쪽은 언제나 「어느 동아리로」 를
 * 같이 넘깁니다. 서버가 그 동아리의 운영진인지 쪽지로 확인합니다.
 */

export interface ClubConnection {
  id: string
  fromClubId: string
  fromClubName: string
  toClubId: string
  toClubName: string
  status: 'pending' | 'accepted' | 'declined'
  message: string
  requesterName: string
  requesterContact: string
  /** 신청하며 적은 「같이 한 공연」. 없으면 `null` */
  sharedShow?: SharedShow | null
  createdAt: number | null
  respondedAt: number | null
}

/** 전에 같이 한 공연 — 이름과 언제였는지 (「2025.12」 처럼 적은 글 그대로) */
export interface SharedShow {
  title: string
  when: string
}

/** 「Encore · 2025.12」 */
export function sharedShowLine(show: SharedShow | null | undefined): string {
  if (!show?.title) return ''
  return show.when ? `${show.title} · ${show.when}` : show.title
}

/** 교류 신청에 적는 한마디 — 서버가 요구하는 가장 짧은 길이 */
export const MESSAGE_MIN = 10
export const MESSAGE_MAX = 600

interface InboxResponse {
  received?: ClubConnection[]
  sent?: ClubConnection[]
  /** 서버가 같이 보내는 것들 — 호출 도우미가 요구하는 모양입니다 */
  [key: string]: unknown
}

/** 맺어진 교류 한 줄 — 어느 동아리와, 언제부터 */
export interface Partner {
  /** 연결 문서의 id — 끊을 때 씁니다 */
  connectionId: string
  clubId: string
  clubName: string
  since: number | null
  /** 상대가 먼저 손을 내밀었는가 */
  incoming: boolean
  /** 신청할 때 적은 「같이 한 공연」 */
  sharedShow: SharedShow | null
}

function partnerOf(conn: ClubConnection, myClubId: string): Partner {
  const incoming = conn.toClubId === myClubId
  return {
    connectionId: conn.id,
    clubId: incoming ? conn.fromClubId : conn.toClubId,
    clubName: (incoming ? conn.fromClubName : conn.toClubName) || '이름 없는 동아리',
    since: conn.respondedAt ?? conn.createdAt,
    incoming,
    sharedShow: conn.sharedShow ?? null,
  }
}

/** 서버가 돌려준 까닭을 화면에 쓰는 말로 */
export function exchangeErrorText(code: string): string {
  switch (code) {
    case 'invalid_manage_code':
      return '이 동아리의 운영진만 교류를 신청할 수 있습니다.'
    case 'already_connected':
      return '이미 교류 중인 동아리입니다.'
    case 'already_requested':
      return '이미 신청이 응답을 기다리고 있습니다.'
    case 'not_open_to_exchange':
      return '이 동아리는 지금 교류 신청을 받지 않습니다.'
    case 'message_too_short':
      return `한마디를 ${MESSAGE_MIN}자 이상 적어 주세요.`
    case 'same_club':
      return '우리 동아리에는 신청할 수 없습니다.'
    case 'club_not_found':
      return '아직 밴디에 등록하지 않은 동아리입니다.'
    case 'rate_limited':
      return '신청이 너무 잦습니다. 조금 뒤에 다시 눌러 주세요.'
    default:
      return '보내지 못했습니다. 조금 뒤에 다시 눌러 주세요.'
  }
}

/** 교류 신청 — 보내는 동아리와 받는 동아리를 둘 다 적습니다 */
export async function requestExchange(params: {
  fromClubId: string
  toClubId: string
  message: string
  requesterName?: string
  sharedShow?: SharedShow
}): Promise<ClubConnection> {
  const data = await callConnections<{ connection?: ClubConnection }>('request', {
    fromClubId: params.fromClubId,
    toClubId: params.toClubId,
    message: params.message,
    ...(params.requesterName ? { requesterName: params.requesterName } : {}),
    ...(params.sharedShow?.title ? { sharedShow: params.sharedShow } : {}),
  })
  if (!data.connection) throw new JoinApiError('server_error')
  return data.connection
}

export type ExchangeState = 'off' | 'loading' | 'ready'

/**
 * 한 동아리의 교류 — 받은 신청, 보낸 신청, 맺어진 곳.
 *
 * 서버가 안 붙은 환경(로컬·쪽지 없음)에서는 `state` 가 `off` 입니다. 그때
 * 비어 있는 목록을 「교류가 없다」 로 말하면 안 됩니다 — 못 물어본 것과
 * 없는 것은 다릅니다.
 */
export function useExchange(clubId: string | undefined) {
  const [state, setState] = useState<ExchangeState>('loading')
  const [received, setReceived] = useState<ClubConnection[]>([])
  const [sent, setSent] = useState<ClubConnection[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  /**
   * 어디까지 봤는지 — 알림을 서버에서 받아 오는 길이 아직 없어서 받은함에
   * 안 본 표시를 둡니다.
   *
   * 기기에 남깁니다. 본 신청이 들어올 때마다 다시 새 것으로 뜨면 표시가
   * 아무 뜻도 없어집니다.
   */
  const [seenRaw, setSeenRaw] = useRemembered(`exchangeSeen.${clubId ?? ''}`, '')

  const load = useCallback(async () => {
    if (!clubId || !hasAuthToken()) {
      setState('off')
      return
    }
    try {
      const data = await callConnections<InboxResponse>('inbox', { clubId })
      setReceived(Array.isArray(data.received) ? data.received : [])
      setSent(Array.isArray(data.sent) ? data.sent : [])
      setState('ready')
    } catch (e) {
      if (e instanceof NoServerError) {
        setState('off')
        return
      }
      // 이 동아리 운영진이 아니면 받은함은 안 열립니다 — 조용히 접습니다
      setState('off')
      if (!(e instanceof JoinApiError)) console.warn('[exchange] 조회 실패', e)
    }
  }, [clubId])

  useEffect(() => {
    setState('loading')
    void load()
  }, [load])

  const act = useCallback(
    async (key: string, run: () => Promise<unknown>) => {
      setBusy(key)
      setError(null)
      try {
        await run()
        await load()
        return true
      } catch (e) {
        if (e instanceof JoinApiError) setError(exchangeErrorText(e.code))
        else if (e instanceof NoServerError)
          setError('서버에 연결하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.')
        else setError(exchangeErrorText('server_error'))
        return false
      } finally {
        setBusy(null)
      }
    },
    [load],
  )

  const respond = useCallback(
    (connectionId: string, decision: 'accept' | 'decline') =>
      act(connectionId, () => callConnections('respond', { clubId, connectionId, decision })),
    [act, clubId],
  )

  /** 보낸 신청 물리기 · 맺은 교류 끊기 — 서버의 같은 동작입니다 */
  const withdraw = useCallback(
    (connectionId: string) =>
      act(connectionId, () => callConnections('withdraw', { clubId, connectionId })),
    [act, clubId],
  )

  const request = useCallback(
    (toClubId: string, message: string, requesterName?: string, sharedShow?: SharedShow) => {
      if (!clubId) return Promise.resolve(false)
      return act(`request:${toClubId}`, () =>
        requestExchange({ fromClubId: clubId, toClubId, message, requesterName, sharedShow }),
      )
    },
    [act, clubId],
  )

  const pendingReceived = useMemo(
    () => received.filter((c) => c.status === 'pending'),
    [received],
  )
  const pendingSent = useMemo(() => sent.filter((c) => c.status === 'pending'), [sent])
  const declinedSent = useMemo(() => sent.filter((c) => c.status === 'declined'), [sent])

  const partners = useMemo(() => {
    if (!clubId) return []
    return [...received, ...sent]
      .filter((c) => c.status === 'accepted')
      .map((c) => partnerOf(c, clubId))
      .sort((a, b) => (b.since ?? 0) - (a.since ?? 0))
  }, [received, sent, clubId])

  const seen = useMemo(() => new Set(seenRaw.split(',').filter(Boolean)), [seenRaw])
  const unreadCount = pendingReceived.filter((c) => !seen.has(c.id)).length

  const markSeen = useCallback(() => {
    const ids = pendingReceived.map((c) => c.id)
    if (ids.every((id) => seen.has(id))) return
    setSeenRaw(Array.from(new Set([...seen, ...ids])).join(','))
  }, [pendingReceived, seen, setSeenRaw])

  return {
    state,
    received,
    sent,
    pendingReceived,
    pendingSent,
    declinedSent,
    partners,
    unreadCount,
    markSeen,
    busy,
    error,
    clearError: () => setError(null),
    respond,
    withdraw,
    request,
    reload: load,
  }
}

/**
 * 우리 동아리와 저 동아리 사이가 지금 어디쯤인가.
 *
 * 동아리 페이지에서 단추 하나를 고르는 데 씁니다 — 신청할 수 있는지,
 * 답을 기다리는지, 이미 맺었는지, 아니면 상대가 먼저 보내 놓았는지.
 */
export type Standing =
  | { kind: 'none' }
  | { kind: 'connected'; connectionId: string }
  | { kind: 'sent'; connectionId: string }
  | { kind: 'incoming'; connectionId: string }
  | { kind: 'declined'; connectionId: string }

export function standingWith(
  exchange: { received: ClubConnection[]; sent: ClubConnection[] },
  otherClubId: string,
): Standing {
  const touching = [...exchange.received, ...exchange.sent].filter(
    (c) => c.fromClubId === otherClubId || c.toClubId === otherClubId,
  )
  const accepted = touching.find((c) => c.status === 'accepted')
  if (accepted) return { kind: 'connected', connectionId: accepted.id }
  const incoming = exchange.received.find(
    (c) => c.status === 'pending' && c.fromClubId === otherClubId,
  )
  if (incoming) return { kind: 'incoming', connectionId: incoming.id }
  const mine = exchange.sent.find((c) => c.status === 'pending' && c.toClubId === otherClubId)
  if (mine) return { kind: 'sent', connectionId: mine.id }
  /*
    거절당한 뒤에도 다시 신청할 수 있습니다 — 한 번 거절이 영구 차단이
    되면, 학기가 바뀌어 운영진이 다 바뀐 동아리에도 영원히 못 겁니다.
    대신 보낸 쪽에는 「거절되었어요」 를 그대로 보여 줍니다.

    **우리가 보낸 것**만 봅니다. 받은 신청을 우리가 거절했거나 맺었던
    교류를 우리가 끊은 자리에서도 같은 문서가 `declined` 로 남는데,
    그걸 두고 「지난 신청은 받아들여지지 않았어요」 라고 하면 보낸 적도
    없는 신청이 거절당한 것처럼 읽힙니다.
  */
  const refused = exchange.sent.find((c) => c.status === 'declined' && c.toClubId === otherClubId)
  if (refused) return { kind: 'declined', connectionId: refused.id }
  return { kind: 'none' }
}

/** 「11월 22일」 — 맺은 날짜를 짧게 */
export function exchangeDate(at: number | null): string {
  if (!at) return ''
  const d = new Date(at)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return `${sameYear ? '' : `${d.getFullYear()}년 `}${d.getMonth() + 1}월 ${d.getDate()}일`
}
