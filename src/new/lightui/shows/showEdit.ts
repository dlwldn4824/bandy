import { useEffect, useState } from 'react'
import { callEvents, JoinApiError } from '../auth/bandyApi.ts'
import { noteServerEvent } from './myShows.ts'
import { encoreFrom, shopFrom, type Encore, type ShopItem } from './extras.ts'

/**
 * 올려 둔 공연을 고칩니다.
 *
 * 고치는 길이 아예 없었습니다. 공연을 올린 뒤에 포스터가 나오거나
 * 공연장이 바뀌거나 셋리스트가 정해져도 적어 둘 데가 없어서, 운영진은
 * 공연을 지우고 다시 만들었습니다 — 예매가 들어온 공연에서는 그마저
 * 못 하고, 받은 예매가 통째로 사라졌습니다.
 *
 * **서버는 매번 공연 문서 전체를 다시 적습니다**(`buildEventPayload` →
 * `set(payload, { merge: true })`). 그래서 폼에 칸이 없는 값까지 그대로
 * 돌려보내야 합니다. 제목만 고쳐 보내면 가격이 0원이 되고 분류가 바뀝니다.
 *
 * **단계는 보내지 않습니다.** 단계는 `club-set-stage` 로만 옮깁니다 —
 * 제목을 고쳤다고 예매가 닫히면 안 됩니다.
 */

export interface ShowDraft {
  title: string
  /** `YYYY-MM-DDTHH:mm` — 브라우저 datetime-local 이 쓰는 모양 */
  at: string
  /** 입장 시각 `19:00`. 공연 시작보다 먼저 문을 엽니다 */
  doorsAt: string
  venueName: string
  venueAddress: string
  /** 입력 칸의 값이라 글자입니다. 비운 것과 0원이 다릅니다 */
  price: string
  capacity: string
  /** 공연 소개. 줄바꿈으로 적습니다 (2000자) */
  description: string
  /** 셋리스트 — 한 줄에 한 곡 (3000자) */
  setlist: string
  /** 올라간 포스터 주소. 없으면 빈 값 */
  poster: string
  /** 함께 여는 동아리 (연합 공연) */
  coHosts: { clubId: string; clubName: string }[]
  /** 굿즈 · 음료 — 「공연 만들기」 에서 적는 것과 같은 칸 */
  shop: ShopItem[]
}

/** 폼에 칸이 없는 값 — 그대로 돌려보내야 지워지지 않습니다 */
export interface ShowKeep {
  clubId: string
  category: string
  tags: string[]
  status: string
}

export type EditLoad =
  | { state: 'loading' }
  | {
      state: 'found'
      draft: ShowDraft
      keep: ShowKeep
      stage: string
      clubName: string
      /** 앵콜 곡 투표 — 정보와 따로 저장됩니다(누르는 즉시) */
      encore: Encore
    }
  | { state: 'missing' }

interface ServerEvent {
  id: string
  clubId?: string
  clubName?: string
  title?: string
  startsAt?: number
  doorsAt?: string
  venueName?: string
  venueAddress?: string
  price?: number
  capacity?: number
  description?: string
  setlist?: string
  poster?: string
  category?: string
  tags?: string[]
  status?: string
  stage?: string
  coHosts?: { clubId: string; clubName: string }[]
  shop?: unknown
  encore?: unknown
}

/** `2026-12-13T19:00` 과 밀리초 사이. 서버는 숫자로, 칸은 글자로 다룹니다 */
function toLocalInput(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 「5,000」 이라고 적어도 받습니다 — 숫자만 남깁니다 */
export function numberOf(value: string): number {
  const digits = value.replace(/[^0-9]/g, '')
  if (!digits) return 0
  return Number(digits)
}

export function useShowEdit(eventId: string): EditLoad {
  const [load, setLoad] = useState<EditLoad>({ state: 'loading' })

  useEffect(() => {
    if (!eventId) {
      setLoad({ state: 'missing' })
      return
    }
    let alive = true
    const run = async () => {
      try {
        const data = await callEvents<{ event?: ServerEvent }>('get', { eventId })
        if (!alive) return
        const e = data.event
        if (!e) {
          setLoad({ state: 'missing' })
          return
        }
        setLoad({
          state: 'found',
          draft: {
            title: e.title || '',
            at: toLocalInput(e.startsAt || 0),
            doorsAt: e.doorsAt || '',
            venueName: e.venueName || '',
            venueAddress: e.venueAddress || '',
            // 0원은 「무료」 입니다. 칸에 0 을 박아 두면 값을 적으려고
            // 0 을 지우는 손이 한 번 더 갑니다.
            price: e.price ? String(e.price) : '',
            capacity: e.capacity ? String(e.capacity) : '',
            description: e.description || '',
            setlist: e.setlist || '',
            poster: e.poster || '',
            coHosts: Array.isArray(e.coHosts) ? e.coHosts : [],
            shop: shopFrom(e.shop),
          },
          keep: {
            clubId: e.clubId || '',
            category: e.category || '',
            tags: Array.isArray(e.tags) ? e.tags : [],
            status: e.status || '',
          },
          stage: e.stage || '',
          clubName: e.clubName || '',
          encore: encoreFrom(e.encore),
        })
      } catch {
        if (alive) setLoad({ state: 'missing' })
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [eventId])

  return load
}

export async function saveShow(eventId: string, draft: ShowDraft, keep: ShowKeep) {
  const data = await callEvents<{ event?: ServerEvent }>('club-upsert-event', {
    eventId,
    clubId: keep.clubId,
    category: keep.category,
    tags: keep.tags,
    status: keep.status,
    title: draft.title.trim(),
    startsAt: draft.at ? new Date(draft.at).getTime() : 0,
    doorsAt: draft.doorsAt.trim(),
    venueName: draft.venueName.trim(),
    venueAddress: draft.venueAddress.trim(),
    price: numberOf(draft.price),
    capacity: numberOf(draft.capacity),
    description: draft.description.slice(0, 2000),
    setlist: draft.setlist.slice(0, 3000),
    poster: draft.poster,
    coHosts: draft.coHosts,
    // 이름 없는 줄은 서버도 버립니다. 보내지 않으면 적어 둔 것이 그대로 남습니다
    shop: draft.shop.filter((item) => item.name.trim() !== ''),
  })
  if (!data.event) throw new Error('no_event')
  // 베껴 둔 것도 같이 고칩니다 — 안 고치면 공연 상태 화면에 옛 제목이 남습니다
  noteServerEvent(data.event)
  return data.event
}

/** 저장이 안 된 까닭을 사람 말로 */
export function saveFailMessage(error: unknown): string {
  const code = error instanceof JoinApiError ? error.code : ''
  if (code === 'invalid_title') return '공연명을 입력해 주세요.'
  if (code === 'invalid_starts_at') return '공연 일시를 골라 주세요.'
  if (code === 'forbidden' || code === 'not_a_manager') {
    return '이 공연을 고칠 수 있는 건 주최 동아리 운영진입니다.'
  }
  if (code === 'event_not_found') return '그 공연이 더 이상 없습니다.'
  return '고친 내용을 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
}
