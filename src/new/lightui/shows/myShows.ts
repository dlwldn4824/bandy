import { useEffect, useState, useSyncExternalStore } from 'react'
import { useMembership, getMembership, getMemberships } from '../auth/membership.ts'
import { callEvents, NoServerError, JoinApiError } from '../auth/bandyApi.ts'
import { setStage, type SetStage } from './stage.ts'
import { shrink } from '../photos.ts'
import type { ShopItem } from './extras.ts'

/**
 * 우리가 만든 공연. 서버에 남습니다.
 *
 * 한동안 기기에만 적었습니다. 그래서 공연을 올린 사람 폰에서만 보이고,
 * 관객도 같은 동아리 부원도 영원히 못 봤습니다. 링크를 보내면 상대
 * 화면에는 「공연을 찾을 수 없어요」 가 떴고, 브라우저 기록을 지우면
 * 공연이 통째로 사라졌습니다.
 *
 * 기기에 베껴 두는 건 그대로 둡니다. 들어오자마자 그릴 것이 있어야
 * 목록이 한 번 비었다가 차지 않습니다. 참은 서버 쪽입니다.
 */

export interface MyShow {
  id: string
  clubId: string
  /** 우리 동아리 이름 — 만들 때의 이름을 그대로 둡니다 */
  clubName: string
  title: string
  /** `YYYY-MM-DDTHH:mm` */
  at: string
  venue: string
  /** 올려 둔 포스터 주소. 없으면 비어 있습니다 */
  poster?: string
}

interface ServerEvent {
  id: string
  clubId?: string
  clubName?: string
  title?: string
  startsAt?: number
  venueName?: string
  poster?: string
}

const KEY = 'bandy.lightui.myShows'
const listeners = new Set<() => void>()

/** `2026-12-13T19:00` 과 밀리초 사이. 서버는 숫자로, 화면은 글자로 다룹니다 */
function toLocalInput(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

function fromServer(e: ServerEvent): MyShow {
  return {
    id: e.id,
    clubId: e.clubId || '',
    clubName: e.clubName || '',
    title: e.title || '',
    at: toLocalInput(e.startsAt || 0),
    venue: e.venueName || '',
    poster: e.poster || undefined,
  }
}

function read(): MyShow[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as MyShow[]
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return []
}

let current = read()
let snapshot = current

function publish() {
  snapshot = current
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* 저장이 막혀도 이번 세션 동안은 동작합니다 */
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const get = () => snapshot

function myClubId() {
  return getMembership()?.clubId ?? ''
}

/** 만든 공연 하나. 베껴 둔 것에서 찾습니다 */
export function getMyShow(id: string): MyShow | null {
  return snapshot.find((show) => show.id === id) ?? null
}

let loadedFor = ''

/**
 * 우리 동아리 공연을 서버에서 받아 옵니다.
 *
 * includePast 를 줍니다. 안 주면 서버가 지난 공연을 빼고 주는데, 그건
 * 관객이 보는 목록의 규칙입니다. 공연 관리는 운영진이 자기가 한 일을
 * 보는 자리라, 끝난 공연이 거기서 사라지면 안 됩니다.
 *
 * 실제로 Melodic 은 올린 공연 넷이 다 지난 것이어서, 공연 관리가
 * 「아직 올린 공연이 없어요」로 떴습니다. 노을은 앞으로 올 공연이 하나
 * 있어서 그것만 보였습니다. 정산도 후기도 끝난 뒤에 하는 일인데
 * 끝나자마자 목록에서 빠졌습니다.
 */
export async function loadMyShows(force = false) {
  const clubId = myClubId()
  if (!clubId) return
  if (loadedFor === clubId && !force) return
  try {
    const data = await callEvents<{ events?: ServerEvent[] }>('list', {
      clubId,
      includePast: true,
    })
    const mine = (data.events ?? []).map(fromServer).filter((s) => s.clubId === clubId)
    // 동아리를 둘 운영하면 둘 다 들고 있어야 하니, 다른 동아리 것은 그대로 둡니다
    current = [...current.filter((s) => s.clubId !== clubId), ...mine]
    loadedFor = clubId
    publish()
  } catch (e) {
    if (!(e instanceof NoServerError)) console.warn('[myShows] 조회 실패', e)
  }
}

/**
 * 포스터 한 장을 올리고 주소를 받습니다.
 *
 * 브라우저에서 먼저 줄입니다. 요즘 폰 사진은 한 장에 5MB 가 넘는데,
 * 서버리스 함수가 받을 수 있는 몸통이 그만큼 넉넉하지 않습니다. 긴 변
 * 1400px JPEG 면 포스터를 화면에 띄우기에 넉넉합니다.
 */
export async function uploadPoster(file: File): Promise<string> {
  const clubId = myClubId()
  if (!clubId) throw new Error('no_club')
  const dataUrl = await shrink(file)
  const data = await callEvents<{ poster?: string }>('club-poster-upload', { clubId, dataUrl })
  if (!data.poster) throw new Error('no_url')
  return data.poster
}

/**
 * 포스터가 안 올라간 까닭을 사람 말로.
 *
 * 「다시 골라 주세요」 만 띄우면, 다시 골라도 안 되는 경우에 할 수 있는
 * 게 없습니다. 저장소가 아직 안 켜진 것은 고르는 사람 잘못이 아닙니다.
 */
export function posterFailMessage(error: unknown): string {
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'storage_not_configured') {
    return '포스터 보관함이 아직 준비되지 않았습니다. 포스터 없이 먼저 만들 수 있습니다.'
  }
  if (code === 'image_too_large') return '사진이 너무 큽니다. 다른 사진을 선택해 주세요.'
  if (code === 'not_an_image') return '사진 파일이 아닙니다. 이미지 파일을 선택해 주세요.'
  if (code === 'not_a_manager') return '운영진만 포스터를 올릴 수 있습니다.'
  return '포스터를 올리지 못했습니다. 잠시 뒤 다시 선택해 주세요.'
}


/**
 * 서버가 돌려준 공연 하나를 베껴 둔 것에 반영합니다.
 *
 * 공연을 고친 뒤에 쓰는 자리입니다. 안 고치면 공연 상태 화면과 목록이
 * 옛 제목·옛 공연장을 들고 있다가, 다시 받아 올 때까지 안 바뀝니다.
 */
export function noteServerEvent(event: {
  id: string
  clubId?: string
  clubName?: string
  title?: string
  startsAt?: number
  venueName?: string
  poster?: string
}) {
  const show = fromServer(event)
  current = [...current.filter((s) => s.id !== show.id), show]
  publish()
}

export async function createShow(draft: {
  title: string
  at: string
  venue: string
  poster?: string
  /** 이미 끝난 공연을 기록으로 올릴 때 함께 적는 것들 */
  venueAddress?: string
  description?: string
  setlist?: string
  /** 한 장 값 · 좌석 수. 비우면 무료 · 제한 없음 (서버 기본값) */
  price?: number
  capacity?: number
  /** 함께 여는 동아리 (연합 공연). 없으면 보내지 않습니다 */
  coHosts?: { clubId: string; clubName: string }[]
  /** 굿즈 · 음료. 적은 것이 없으면 보내지 않습니다 */
  shop?: ShopItem[]
  /**
   * 처음 단계. 보통은 초안이고, **지난 공연은 'closed'** 입니다 —
   * 초안으로 두면 우리만 보여서 동아리 페이지에 안 뜹니다.
   *
   * 고칠 때는 보내지 않습니다. 서버는 새로 만들 때만 이 값을 봅니다.
   */
  stage?: SetStage
}): Promise<MyShow> {
  const m = getMembership()
  const clubId = m?.clubId ?? ''
  if (!clubId) throw new Error('no_club')

  const data = await callEvents<{ event?: ServerEvent }>('club-upsert-event', {
    clubId,
    clubName: m?.clubName ?? '',
    title: draft.title,
    startsAt: draft.at ? new Date(draft.at).getTime() : 0,
    venueName: draft.venue,
    venueAddress: draft.venueAddress ?? '',
    description: draft.description ?? '',
    ...(draft.setlist ? { setlist: draft.setlist } : {}),
    ...(draft.price ? { price: draft.price } : {}),
    ...(draft.capacity ? { capacity: draft.capacity } : {}),
    ...(draft.coHosts?.length ? { coHosts: draft.coHosts } : {}),
    ...(draft.shop?.length ? { shop: draft.shop } : {}),
    poster: draft.poster ?? '',
    stage: draft.stage ?? 'draft',
  })
  if (!data.event) throw new Error('no_event')

  const show = fromServer(data.event)
  current = [...current.filter((s) => s.id !== show.id), show]
  publish()

  /**
   * 만들자마자 파는 게 아닙니다. 적어 두지 않으면 단계가 「예매 중」 으로
   * 시작하는데, 그러면 갖춘 것도 없는 공연이 곧바로 둘러보기에 섭니다 —
   * 「공연을 만들면 곧바로 끝」 이던 그 문제입니다.
   *
   * 지난 공연은 올리는 순간 이미 끝난 공연이라 'closed' 로 들어옵니다.
   */
  setStage(show.id, draft.stage ?? 'draft')
  return show
}

/**
 * 올려 둔 공연을 고칩니다.
 *
 * 만드는 길만 있고 고치는 길이 없었습니다. 공연명을 잘못 적거나 일시가
 * 바뀌면 공연을 하나 더 만들어야 했고, 그러면 같은 공연이 둘 서서 관객이
 * 어느 쪽에 예매해야 하는지 알 수 없었습니다.
 *
 * 단계는 건드리지 않습니다 — 제목만 고쳤는데 마감이 풀리면 안 됩니다
 * (서버도 같은 규칙입니다).
 */
export async function updateShow(
  id: string,
  draft: { title: string; at: string; venue: string; poster?: string },
): Promise<MyShow> {
  const m = getMembership()
  const clubId = m?.clubId ?? ''
  if (!clubId) throw new Error('no_club')

  const data = await callEvents<{ event?: ServerEvent }>('club-upsert-event', {
    clubId,
    clubName: m?.clubName ?? '',
    eventId: id,
    title: draft.title,
    startsAt: draft.at ? new Date(draft.at).getTime() : 0,
    venueName: draft.venue,
    poster: draft.poster ?? '',
  })
  if (!data.event) throw new Error('no_event')

  const show = fromServer(data.event)
  current = [...current.filter((s) => s.id !== show.id), show]
  publish()
  return show
}

/** 공연을 못 지운 까닭 — 예매가 걸려 있으면 몇 건인지까지 */
export class ShowHasReservations extends Error {
  count: number
  constructor(count: number) {
    super('has_reservations')
    this.name = 'ShowHasReservations'
    this.count = count
  }
}

/**
 * 공연을 내립니다.
 *
 * 서버는 `deleteShow` 를 기다리고 있었는데 **부르는 화면이 하나도
 * 없었습니다.** 올린 공연을 내릴 길이 없어서, 잘못 만든 공연이 둘러보기에
 * 영원히 서 있었습니다.
 *
 * 표가 팔린 공연은 서버가 막습니다 — 지우면 그 표가 가리킬 공연이
 * 없어집니다. 몇 건이 걸렸는지를 들고 던지니, 화면이 그 수를 적고
 * 「마감」 으로 보낼 수 있습니다.
 */
export async function deleteShow(id: string) {
  const clubId = myClubId()
  if (!clubId) return
  try {
    await callEvents('club-delete-event', { clubId, eventId: id })
  } catch (e) {
    if (e instanceof JoinApiError && e.code === 'has_reservations') {
      const count = typeof e.detail === 'number' ? e.detail : 0
      throw new ShowHasReservations(count)
    }
    throw e
  }
  current = current.filter((s) => s.id !== id)
  publish()
}

/**
 * 만든 공연 하나 — 베껴 둔 것에 없으면 서버에서 받아 온 뒤 다시 찾습니다.
 *
 * `getMyShow` 만 보던 공연 상태 화면은, 운영 탭을 거치지 않고 주소로 바로 열거나
 * 다른 운영진이 만든 공연을 처음 열면 「그 공연을 찾을 수 없습니다」 로 끝났습니다.
 * 받아 오는 동안에는 `loading` 이 참이라, 없다는 말을 먼저 띄우지 않습니다.
 */
export function useMyShow(id: string): { show: MyShow | null; loading: boolean } {
  const all = useSyncExternalStore(subscribe, get, get)
  const show = all.find((s) => s.id === id) ?? null
  const [loading, setLoading] = useState(!show)

  useEffect(() => {
    let live = true
    void (async () => {
      await loadMyShows()
      // 지금 보고 있는 동아리 것이 아닐 수 있습니다 — 내가 운영하는 다른 동아리 공연이면 그것도 받아 둡니다
      if (id && !getMyShow(id)) {
        try {
          const data = await callEvents<{ event?: ServerEvent }>('get', { eventId: id })
          const owner = data.event?.clubId
          const mine = getMemberships().some((m) => m.clubId === owner && m.role === 'manager')
          if (data.event && mine) noteServerEvent(data.event)
        } catch (e) {
          if (!(e instanceof NoServerError)) console.warn('[myShows] 공연 하나 조회 실패', e)
        }
      }
      if (live) setLoading(false)
    })()
    return () => {
      live = false
    }
  }, [id])

  return { show, loading }
}

export function useMyShows() {
  const all = useSyncExternalStore(subscribe, get, get)
  const { membership } = useMembership()
  const clubId = membership?.clubId ?? myClubId()

  useEffect(() => {
    void loadMyShows()
  }, [clubId])

  return all.filter((show) => show.clubId === clubId)
}
