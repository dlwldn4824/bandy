import { useEffect, useSyncExternalStore } from 'react'
import { useMembership, getMembership } from '../auth/membership.ts'
import { callEvents, NoServerError, JoinApiError } from '../auth/bandyApi.ts'
import { setStage } from './stage.ts'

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

/** 우리 동아리 공연을 서버에서 받아 옵니다 */
export async function loadMyShows(force = false) {
  const clubId = myClubId()
  if (!clubId) return
  if (loadedFor === clubId && !force) return
  try {
    const data = await callEvents<{ events?: ServerEvent[] }>('list', { clubId })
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
    return '포스터 보관함이 아직 준비되지 않았어요. 포스터 없이 먼저 만들 수 있어요.'
  }
  if (code === 'image_too_large') return '사진이 너무 커요. 다른 사진으로 골라 주세요.'
  if (code === 'not_an_image') return '사진 파일이 아니에요. 사진으로 골라 주세요.'
  if (code === 'not_a_manager') return '운영진만 포스터를 올릴 수 있어요.'
  return '포스터를 올리지 못했어요. 잠시 뒤 다시 골라 주세요.'
}

function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const max = 1400
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('no_canvas'))
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('not_an_image'))
    }
    img.src = url
  })
}

export async function createShow(draft: {
  title: string
  at: string
  venue: string
  poster?: string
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
    poster: draft.poster ?? '',
  })
  if (!data.event) throw new Error('no_event')

  const show = fromServer(data.event)
  current = [...current.filter((s) => s.id !== show.id), show]
  publish()

  /**
   * 만들자마자 파는 게 아닙니다. 적어 두지 않으면 단계가 「예매 중」 으로
   * 시작하는데, 그러면 갖춘 것도 없는 공연이 곧바로 둘러보기에 섭니다 —
   * 「공연을 만들면 곧바로 끝」 이던 그 문제입니다.
   */
  setStage(show.id, 'draft')
  return show
}

export async function deleteShow(id: string) {
  const clubId = myClubId()
  if (!clubId) return
  await callEvents('club-delete-event', { clubId, eventId: id })
  current = current.filter((s) => s.id !== id)
  publish()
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
