import { useCallback, useEffect, useState } from 'react'
import { NoServerError } from '../auth/bandyApi.ts'
import { getSession, saveSession, pushProfile } from '../auth/kakao.ts'

/**
 * 현장에서 주고받는 프로필 카드(명함).
 *
 * 서버는 **처음부터 다 있었습니다** — 카드 저장, 공유 코드, 코드로 남의 카드
 * 보기, 교환 기록, 내가 교환한 사람 목록(`server/lib/profileCardsApi.js`,
 * 다섯 동작). 그런데 라이트 UI 에서 그 주소를 부르는 자리가 **한 군데도
 * 없었습니다.**
 *
 * 그래서 공연 당일 화면이 이랬습니다. P4 「오늘 여기 온 사람」 은 적어 둔
 * 네 사람을 보여 주고, 「오늘 남긴 연결」 도 적어 둔 숫자였습니다. P5 는
 * 휴대폰을 맞대면 NFC 를 읽어 「연결되었어요」 화면으로 가는데, **아무것도
 * 저장하지 않았습니다.** 연결은 그리기만 하고 맺는 길이 없었습니다.
 *
 * 신원은 로그인 쪽지가 아니라 **이름 + 휴대폰 번호**입니다 — 서버가 그렇게
 * 생겼습니다(카드 id 가 번호). 예매도 같은 짝을 씁니다(`shows/myTickets.ts`).
 */

const ENDPOINT = '/api/profile-cards'

interface ApiShape {
  ok?: boolean
  error?: string
  [key: string]: unknown
}

async function callCards<T extends ApiShape>(
  action: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  let res: Response
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...body }),
    })
  } catch {
    throw new NoServerError()
  }

  const text = await res.text()
  let data: ApiShape
  try {
    data = JSON.parse(text) as ApiShape
  } catch {
    throw new NoServerError()
  }

  if (!res.ok || !data.ok) {
    const code = String(data.error ?? 'server_error')
    if (code === 'server_not_configured') throw new NoServerError()
    throw new Error(code)
  }
  return data as T
}

export interface ProfileCard {
  id: string
  /** 상대에게 보여 주는 여덟 글자 — 링크와 QR 에 담깁니다 */
  shareCode: string
  ownerName: string
  nickname: string
  clubId: string
  clubName: string
  university: string
  bio: string
  interests: string[]
  /** 동의한 것만 옵니다 — 안 열어 둔 칸은 서버가 빈 글자로 지웁니다 */
  instagram: string
  phone: string
  shareInstagram: boolean
  sharePhone: boolean
  exchangeCount: number
}

export interface Exchange {
  card: ProfileCard
  eventId: string
  exchangedAt: number | null
}

/** 내 이름과 번호 — 둘 다 있어야 카드를 만들 수 있습니다 */
export function myIdentity(): { name: string; phone: string } | null {
  const me = getSession()
  if (!me) return null
  const name = (me.nickname || '').trim()
  const phone = (me.phone || '').replace(/\D/g, '')
  if (!name || phone.length < 9) return null
  return { name, phone }
}

/** 번호만 비어 있는지 — 그때는 번호만 받으면 됩니다 */
export function needsPhone(): boolean {
  const me = getSession()
  if (!me) return false
  return (me.phone || '').replace(/\D/g, '').length < 9
}

/** 적어 둔 번호를 기기와 서버 양쪽에 남깁니다 */
export function rememberPhone(phone: string) {
  const me = getSession()
  if (!me) return
  saveSession({ ...me, phone })
  pushProfile({ phone })
}

/** 그 코드로 열리는 주소 — NFC 태그·QR·링크 어디에 실어도 같습니다 */
export function cardLink(shareCode: string): string {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  return `${origin}/ui/card/${shareCode}`
}

/** 주소나 QR 에서 읽은 글자에서 코드만 뽑습니다 */
export function codeFromText(text: string): string {
  const trimmed = (text || '').trim()
  if (!trimmed) return ''
  const fromPath = trimmed.match(/\/ui\/card\/([A-Za-z0-9]{4,16})/)
  if (fromPath) return fromPath[1].toUpperCase()
  const bare = trimmed.match(/^[A-Za-z0-9]{4,16}$/)
  return bare ? trimmed.toUpperCase() : ''
}

export type CardLoad = 'loading' | 'ready' | 'none' | 'offline' | 'failed'

/** 내 명함 — 없으면 `card` 가 null 입니다 */
export function useMyCard() {
  const [card, setCard] = useState<ProfileCard | null>(null)
  const [state, setState] = useState<CardLoad>('loading')

  const reload = useCallback(async () => {
    const me = myIdentity()
    if (!me) {
      setCard(null)
      setState('none')
      return
    }
    try {
      const data = await callCards<{ card: ProfileCard | null }>('my-card', me)
      setCard(data.card ?? null)
      setState(data.card ? 'ready' : 'none')
    } catch (e) {
      setCard(null)
      setState(e instanceof NoServerError ? 'offline' : 'failed')
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const save = useCallback(
    async (patch: {
      nickname?: string
      bio?: string
      interests?: string[]
      instagram?: string
      shareInstagram?: boolean
      sharePhone?: boolean
      clubId?: string
    }) => {
      const me = myIdentity()
      if (!me) return { ok: false as const, reason: 'no_identity' as const }
      try {
        const data = await callCards<{ card: ProfileCard }>('upsert', { ...me, ...patch })
        setCard(data.card)
        setState('ready')
        return { ok: true as const }
      } catch (e) {
        return {
          ok: false as const,
          reason: e instanceof NoServerError ? ('offline' as const) : 'failed',
        }
      }
    },
    [],
  )

  return { card, state, reload, save }
}

/** 내가 교환한 사람들 — 「오늘 남긴 연결」 이 여기서 옵니다 */
export function useMyExchanges() {
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const [state, setState] = useState<CardLoad>('loading')

  const reload = useCallback(async () => {
    const me = myIdentity()
    if (!me) {
      setExchanges([])
      setState('none')
      return
    }
    try {
      const data = await callCards<{ exchanges: Exchange[] }>('my-exchanges', me)
      setExchanges(Array.isArray(data.exchanges) ? data.exchanges : [])
      setState('ready')
    } catch (e) {
      setExchanges([])
      setState(e instanceof NoServerError ? 'offline' : 'failed')
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return { exchanges, state, reload }
}

/** 코드로 상대 카드 보기 */
export async function readCard(shareCode: string) {
  try {
    const data = await callCards<{ card: ProfileCard }>('get-by-code', { shareCode })
    return { ok: true as const, card: data.card }
  } catch (e) {
    return { ok: false as const, reason: reasonOf(e) }
  }
}

/** 교환하기 — 내 카드가 있어야 합니다 (서버도 같은 것을 봅니다) */
export async function exchangeWith(shareCode: string, eventId = '') {
  const me = myIdentity()
  if (!me) return { ok: false as const, reason: 'no_identity' }
  try {
    const data = await callCards<{ card: ProfileCard; alreadyExchanged?: boolean }>('exchange', {
      ...me,
      shareCode,
      eventId,
    })
    return { ok: true as const, card: data.card, again: data.alreadyExchanged === true }
  } catch (e) {
    return { ok: false as const, reason: reasonOf(e) }
  }
}

function reasonOf(e: unknown): string {
  if (e instanceof NoServerError) return 'offline'
  return e instanceof Error ? e.message : 'failed'
}

/** 왜 안 됐는지 — 화면이 그대로 보여 줄 수 있는 말로 */
export const CARD_ERRORS: Record<string, string> = {
  offline: '지금은 서버에 연결이 안 됩니다. 잠시 뒤에 다시 눌러 주세요.',
  no_identity: '이름과 휴대폰 번호를 먼저 적어 주세요.',
  card_required: '내 명함을 먼저 만들어야 교환할 수 있습니다.',
  card_taken: '이 휴대폰 번호로 다른 이름의 명함이 이미 있습니다. 처음 만든 이름으로 적어 주세요.',
  card_not_found: '그 코드로 된 명함이 없습니다. 코드를 다시 확인해 주세요.',
  self_exchange: '내 명함입니다.',
  invalid_share_code: '코드를 적어 주세요.',
  invalid_identity: '이름과 휴대폰 번호를 먼저 적어 주세요.',
  rate_limited: '잠깐 사이에 너무 많이 눌렀습니다. 조금 뒤에 다시 해 주세요.',
  failed: '안 됐습니다. 다시 눌러 주세요.',
}

export function cardErrorText(reason: string | undefined): string {
  if (!reason) return CARD_ERRORS.failed
  return CARD_ERRORS[reason] ?? CARD_ERRORS.failed
}
