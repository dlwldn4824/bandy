import { useCallback, useEffect, useState } from 'react'
import { callEvents, hasAuthToken, NoServerError } from '../auth/bandyApi.ts'

/**
 * 방명록.
 *
 * 「남기기」 가 `navigate(P.live(showId))` 뿐이었습니다. 공연장에서 적은
 * 말이 한 글자도 안 남았습니다 — 뒤로 가는 단추에 「남기기」 라고 적어
 * 둔 것과 같았습니다. 아래 「남겨진 말」 에 서 있던 줄들도 적어 둔
 * 값이어서, 내가 적은 것은 거기에도 안 끼었습니다.
 *
 * 이제 서버(`eventGuestbook`)에 남습니다. 읽는 건 누구나, 적는 건
 * 로그인한 사람만 — 이름을 몸통에서 받아 쓰면 남의 이름으로 적을 수
 * 있어서 서버가 `users` 줄에서 읽습니다.
 */

export interface GuestbookEntry {
  id: string
  eventId: string
  name: string
  initial: string
  text: string
  anonymous: boolean
  /** 이름을 밝힌 줄만. 차단은 사람 단위라 id 가 있어야 합니다 */
  authorId: string
  at: number
}

/** 적을 수 있는 가장 긴 길이 — 서버와 같은 값입니다 */
export const GUESTBOOK_MAX = 300

export async function addGuestbookEntry(
  eventId: string,
  text: string,
  anonymous: boolean,
): Promise<GuestbookEntry> {
  const data = await callEvents<{ entry?: GuestbookEntry }>('guestbook-add', {
    eventId,
    text,
    anonymous,
  })
  if (!data.entry) throw new Error('no_entry')
  return data.entry
}

/** 「11월 22일 20:14」 */
export function entryWhen(at: number): string {
  if (!at) return ''
  const d = new Date(at)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${hh}:${mm}`
}

/**
 * 못 남긴 까닭을 사람 말로.
 *
 * 「다시 해 주세요」 만 띄우면, 다시 해도 안 되는 경우에 할 수 있는 게
 * 없습니다. 로그인이 없어서 막힌 것은 다시 눌러서 풀리지 않습니다.
 */
export function guestbookFailMessage(error: unknown): string {
  if (error instanceof NoServerError) {
    return '서버에 연결되지 않아 남기지 못했습니다. 입력한 내용은 그대로 있습니다.'
  }
  const code = error instanceof Error ? error.message : ''
  if (code === 'unauthorized') return '로그인하면 방명록을 남길 수 있습니다.'
  if (code === 'event_not_found') return '이 공연을 찾을 수 없습니다.'
  if (code === 'event_not_open') return '아직 열리지 않은 공연이라 방명록을 남길 수 없습니다.'
  if (code === 'rate_limited') return '너무 자주 남겼습니다. 잠시 뒤에 다시 해 주세요.'
  return '남기지 못했습니다. 입력한 내용은 그대로 있으니 잠시 뒤 다시 눌러 주세요.'
}

export function useGuestbook(eventId: string) {
  const [entries, setEntries] = useState<GuestbookEntry[] | null>(null)
  const [offline, setOffline] = useState(false)

  const reload = useCallback(async () => {
    if (!eventId) {
      setEntries([])
      return
    }
    try {
      const data = await callEvents<{ entries?: GuestbookEntry[] }>('guestbook-list', { eventId })
      setEntries(data.entries ?? [])
      setOffline(false)
    } catch (e) {
      setEntries([])
      setOffline(e instanceof NoServerError)
    }
  }, [eventId])

  useEffect(() => {
    void reload()
  }, [reload])

  return {
    entries: entries ?? [],
    loading: entries === null,
    offline,
    /** 로그인하지 않았으면 적을 수 없습니다 — 그 자리에서 말해 줍니다 */
    canWrite: hasAuthToken(),
    reload,
  }
}
