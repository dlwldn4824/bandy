import { useCallback, useEffect, useState } from 'react'
import { getAuthToken, JoinApiError, NoServerError } from '../auth/bandyApi.ts'

/**
 * 공연 당일 공지.
 *
 * S19 의 「공지 쓰기」 는 올린 글을 화면 상태에만 담았습니다. 새로 고치면
 * 사라졌고, 시트에는 「올리면 참여 동아리 모두에게 알림이 갑니다」 라고
 * 적혀 있었습니다 — 아무 데도 안 갔습니다. 공연 당일에 집합 시간을 바꿔
 * 올리고 화면을 닫으면 그걸로 끝인 자리였습니다.
 *
 * 이제 `/api/show-notices` 에 남습니다 (server/lib/showNoticesApi.js).
 * 알림을 보내는 길은 아직 없으므로 화면 글자도 거기에 맞췄습니다.
 */

const ENDPOINT = '/api/show-notices'

interface ApiShape {
  ok?: boolean
  error?: string
  [key: string]: unknown
}

async function callNotices<T extends ApiShape>(
  action: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const token = getAuthToken()

  let res: Response
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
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
    throw new JoinApiError(code, null)
  }
  return data as T
}

export interface ShowNotice {
  id: string
  title: string
  body: string
  /** 올린 동아리 이름 */
  by: string
  pinned: boolean
  createdAt: number
}

/** 「2분 전」 처럼 — 공연 당일에는 시계보다 이게 읽힙니다 */
export function sinceText(ms: number): string {
  if (!ms) return ''
  const gap = Math.max(0, Date.now() - ms)
  const min = Math.floor(gap / 60000)
  if (min < 1) return '방금'
  if (min < 60) return `${min}분 전`
  const hour = Math.floor(min / 60)
  if (hour < 24) return `${hour}시간 전`
  return `${Math.floor(hour / 24)}일 전`
}

const ERRORS: Record<string, string> = {
  invalid_event_id: '어느 공연인지 모르겠습니다.',
  event_not_found: '그 공연을 찾지 못했습니다.',
  invalid_title: '제목을 한 줄 입력해 주세요.',
  not_a_manager: '이 공연을 올린 동아리의 운영진만 공지를 올릴 수 있습니다.',
  unauthorized: '로그인하고 다시 해 주세요.',
  forbidden: '이 공지는 삭제할 수 없습니다.',
}

export function noticeErrorText(error: unknown): string {
  if (error instanceof NoServerError) return '서버에 연결하지 못했습니다. 잠시 뒤에 다시 해 주세요.'
  if (error instanceof JoinApiError) return ERRORS[error.code] ?? '올리지 못했습니다.'
  return '올리지 못했습니다.'
}

export type NoticesState = 'loading' | 'ready' | 'offline' | 'failed'

/**
 * 한 공연의 공지.
 *
 * 읽기는 누구나 — 참여 동아리 부원이 들어와 봐야 하는 글입니다. 쓰기는
 * 서버가 그 공연을 올린 동아리의 운영진인지 봅니다.
 */
export function useShowNotices(showId: string) {
  const [notices, setNotices] = useState<ShowNotice[]>([])
  const [state, setState] = useState<NoticesState>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!showId) {
      setState('ready')
      setNotices([])
      return
    }
    try {
      const data = await callNotices<{ notices?: ShowNotice[] }>('list', { eventId: showId })
      setNotices(Array.isArray(data.notices) ? data.notices : [])
      setState('ready')
    } catch (err) {
      setState(err instanceof NoServerError ? 'offline' : 'failed')
    }
  }, [showId])

  useEffect(() => {
    void load()
  }, [load])

  const add = useCallback(
    async (title: string, body: string, pinned = false) => {
      if (!title.trim()) return false
      setBusy(true)
      setError('')
      try {
        await callNotices('add', { eventId: showId, title, body, pinned })
        await load()
        return true
      } catch (err) {
        setError(noticeErrorText(err))
        return false
      } finally {
        setBusy(false)
      }
    },
    [showId, load],
  )

  const remove = useCallback(
    async (noticeId: string) => {
      setBusy(true)
      setError('')
      try {
        await callNotices('remove', { eventId: showId, noticeId })
        await load()
        return true
      } catch (err) {
        setError(noticeErrorText(err))
        return false
      } finally {
        setBusy(false)
      }
    },
    [showId, load],
  )

  return { notices, state, busy, error, add, remove, reload: load }
}
