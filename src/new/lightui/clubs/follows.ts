import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { callJoins, hasAuthToken, NoServerError } from '../auth/bandyApi.ts'

/**
 * 팔로우한 동아리.
 *
 * 전에는 화면마다 `useState([])` 로 들고 있었습니다. 누르면 색이 바뀌고,
 * 나갔다 오면 없었습니다 — 눌린 적이 없는 것과 구별이 안 됐습니다.
 *
 * 부원과 다릅니다. 부원은 승인을 받고 운영 화면이 열립니다. 팔로우는
 * 소식만 받는 것이라 누구 허락도 필요 없습니다.
 */
export interface FollowedClub {
  clubId: string
  clubName: string
}

const listeners = new Set<() => void>()
let following: FollowedClub[] = []
let loaded = false

function emit() {
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const snapshot = () => following

/** 로그인하지 않았으면 팔로우도 없습니다 — 기기에만 남기면 다음 기기에서 사라집니다 */
export async function loadFollows(force = false) {
  if (!hasAuthToken()) {
    following = []
    loaded = true
    emit()
    return
  }
  if (loaded && !force) return
  try {
    const data = await callJoins<{ clubs?: FollowedClub[] }>('following')
    following = Array.isArray(data.clubs) ? data.clubs : []
    loaded = true
    emit()
  } catch (e) {
    if (!(e instanceof NoServerError)) console.warn('[follows] 조회 실패', e)
  }
}

export function useFollows() {
  const list = useSyncExternalStore(subscribe, snapshot, snapshot)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    void loadFollows()
  }, [])

  const isFollowing = useCallback(
    (clubId: string) => list.some((c) => c.clubId === clubId),
    [list],
  )

  /**
   * 누른 자리에서 바로 색이 바뀌게 해 두고, 서버가 거절하면 되돌립니다.
   * 왕복을 기다리면 눌렸는지 모르고 두 번 누릅니다.
   */
  const toggle = useCallback(
    async (clubId: string, clubName: string) => {
      if (!hasAuthToken()) return { ok: false as const, reason: 'signin' as const }
      const was = following.some((c) => c.clubId === clubId)
      const before = following

      following = was
        ? following.filter((c) => c.clubId !== clubId)
        : [{ clubId, clubName }, ...following]
      emit()
      setBusy(clubId)

      try {
        await callJoins(was ? 'unfollow' : 'follow', { clubId, clubName })
        return { ok: true as const }
      } catch (e) {
        following = before
        emit()
        if (e instanceof NoServerError) return { ok: false as const, reason: 'offline' as const }
        return { ok: false as const, reason: 'failed' as const }
      } finally {
        setBusy(null)
      }
    },
    [],
  )

  return { following: list, isFollowing, toggle, busy, signedIn: hasAuthToken() }
}
