import { callEvents, JoinApiError } from '../auth/bandyApi.ts'
import { getMembership } from '../auth/membership.ts'

/**
 * 공연에 딸린 것 — 굿즈 · 음료와 앵콜 곡 투표.
 *
 * 무엇을 파는지는 동아리가 공연마다 적습니다. 서버의 공연 문서에 같이
 * 살고(`shop` · `encore`), 공연 정보와는 따로 고칩니다(`club-set-extras`).
 */

export type ShopKind = 'goods' | 'drink'

export interface ShopItem {
  id: string
  kind: ShopKind
  name: string
  price: number
  /** 준비한 수량. 안 적었으면 `null` 입니다 — 0 은 「다 나감」 이라 뜻이 다릅니다 */
  stock: number | null
  /** 올린 그림 주소. 없으면 빈 글자 */
  image: string
}

export interface Encore {
  on: boolean
  /** 투표 후보 — 셋리스트에서 뺀 곡을 지운 것 */
  songs: string[]
  /** 셋리스트의 곡 전부 (운영진 화면이 곡마다 「제외」 를 보여 줍니다) */
  all: string[]
  /** 운영진이 뺀 곡 */
  excluded: string[]
  /** 운영진이 결과를 공개했는지 — 공개하면 투표는 마감되고 곡별 결과가 티켓에 표시됩니다 */
  revealed: boolean
}

export interface EncoreTally {
  rows: { song: string; count: number }[]
  total: number
}

/** 투표율 — 입장한 예매 가운데 표를 던진 예매 */
export interface Turnout {
  voted: number
  entered: number
}

export function turnoutRate(t: Turnout | null): number {
  return t && t.entered > 0 ? Math.min(100, Math.round((t.voted / t.entered) * 100)) : 0
}

export const SHOP_MAX = 30
export const KIND_LABEL: Record<ShopKind, string> = { goods: '굿즈', drink: '음료' }

export const won = (n: number) => (n > 0 ? `${n.toLocaleString('ko-KR')}원` : '무료')

/** 서버에서 온 값을 그대로 믿지 않고 모양을 맞춥니다 */
export function shopFrom(value: unknown): ShopItem[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .filter((x) => typeof x.name === 'string' && x.name !== '')
    .map((x) => ({
      id: String(x.id ?? ''),
      kind: x.kind === 'drink' ? 'drink' : 'goods',
      name: String(x.name),
      price: Number(x.price) > 0 ? Number(x.price) : 0,
      stock: x.stock === null || x.stock === undefined ? null : Math.max(0, Number(x.stock) || 0),
      image: typeof x.image === 'string' ? x.image : '',
    }))
}

const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter((s): s is string => typeof s === 'string' && s !== '') : []

export function encoreFrom(value: unknown): Encore {
  const v = (value ?? {}) as { on?: unknown; songs?: unknown; all?: unknown; excluded?: unknown; revealed?: unknown }
  const songs = strings(v.songs)
  const all = strings(v.all)
  return {
    on: v.on === true && songs.length >= 2,
    songs,
    all: all.length > 0 ? all : songs,
    excluded: strings(v.excluded),
    revealed: v.revealed === true,
  }
}

type Saved = { event?: { shop?: unknown; encore?: unknown } }

/** 보낸 칸만 고칩니다 */
export async function saveExtras(
  showId: string,
  patch: { shop?: ShopItem[]; encore?: { on: boolean; excluded?: string[]; revealed?: boolean } },
): Promise<{ shop: ShopItem[]; encore: Encore }> {
  const clubId = getMembership()?.clubId ?? ''
  if (!clubId) throw new Error('no_club')
  const data = await callEvents<Saved>('club-set-extras', { clubId, eventId: showId, ...patch })
  return { shop: shopFrom(data.event?.shop), encore: encoreFrom(data.event?.encore) }
}

export async function loadEncoreTally(
  showId: string,
): Promise<EncoreTally & { turnout: Turnout | null; encore: Encore }> {
  const clubId = getMembership()?.clubId ?? ''
  if (!clubId) throw new Error('no_club')
  const data = await callEvents<{ tally?: EncoreTally; turnout?: Turnout; encore?: unknown }>('club-encore-tally', {
    clubId,
    eventId: showId,
  })
  return { ...(data.tally ?? { rows: [], total: 0 }), turnout: data.turnout ?? null, encore: encoreFrom(data.encore) }
}

export interface EncoreState {
  encore: Encore
  entered: boolean
  vote: string
  /** 곡별 집계 — 운영진이 결과를 공개한 뒤에만 옵니다 */
  tally: EncoreTally | null
  /** 투표율 — 표를 던졌거나 결과가 공개된 뒤에 옵니다 */
  turnout: Turnout | null
}

type Who = { eventId: string; name: string; phone: string }

function stateFrom(data: Partial<EncoreState>): EncoreState {
  return {
    encore: encoreFrom(data.encore),
    entered: data.entered === true,
    vote: typeof data.vote === 'string' ? data.vote : '',
    tally: data.tally ?? null,
    turnout: data.turnout ?? null,
  }
}

export async function loadEncoreState(who: Who): Promise<EncoreState> {
  return stateFrom(await callEvents<Partial<EncoreState>>('encore-state', who))
}

export async function voteEncore(who: Who, song: string): Promise<EncoreState> {
  return stateFrom(await callEvents<Partial<EncoreState>>('encore-vote', { ...who, song }))
}

export function extrasFailMessage(error: unknown): string {
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'encore_needs_songs') return '투표를 켜려면 셋리스트에 곡이 두 곡 이상 남아 있어야 합니다.'
  if (code === 'not_a_manager' || code === 'forbidden') return '운영진만 수정할 수 있습니다.'
  if (code === 'encore_closed') return '투표가 종료됐습니다.'
  if (code === 'not_entered') return '입장 확인이 끝난 티켓만 투표할 수 있습니다.'
  if (code === 'invalid_song') return '후보가 바뀌었습니다. 화면을 다시 열어 주세요.'
  if (code === 'rate_limited') return '잠시 뒤 다시 눌러 주세요.'
  return '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
}
