import { useEffect, useSyncExternalStore } from 'react'
import { callJoins, hasAuthToken } from './bandyApi.ts'
import { useMembership } from './membership.ts'

/**
 * 내가 운영하는 **모든** 동아리에 기다리는 참여 신청.
 *
 * 「들어온 신청」 화면은 지금 보고 있는 동아리 것만 읽습니다. 동아리를 둘
 * 운영하는 사람이 노을을 보고 있으면 Melodic 에 들어온 신청은 어디에도 안
 * 떴습니다. 알림(홈의 종)과 운영 화면 맨 위의 안내가 이 목록을 같이 씁니다.
 */
export interface WaitingJoin {
  id: string
  clubId: string
  clubName: string
  /** 신청한 사람 이름 */
  name: string
  at: string
}

/** 받아 준 신청 — 알림의 「지난 알림」 에 남습니다 */
export interface JoinedOne {
  id: string
  clubId: string
  clubName: string
  name: string
  /** 받은 때 */
  at: string
}

interface Club {
  clubId: string
  clubName: string
}

let rows: WaitingJoin[] = []
let joined: JoinedOne[] = []
let loadedKey = ''
let loadedAt = 0
let latest: Club[] = []
const listeners = new Set<() => void>()

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const get = () => rows
const getJoined = () => joined

async function load(clubs: Club[]) {
  const key = clubs.map((c) => c.clubId).join(',')
  loadedKey = key
  loadedAt = Date.now()
  if (!key || !hasAuthToken()) {
    if (rows.length > 0 || joined.length > 0) {
      rows = []
      joined = []
      listeners.forEach((fn) => fn())
    }
    return
  }
  const next: WaitingJoin[] = []
  const done: JoinedOne[] = []
  for (const club of clubs) {
    try {
      const data = await callJoins<{
        requests?: {
          id: string
          state?: string
          userName?: string
          at?: string
          decidedAt?: string
        }[]
      }>('inbox', { clubId: club.clubId })
      for (const r of data.requests ?? []) {
        if (r.state === 'approved') {
          done.push({
            id: r.id,
            clubId: club.clubId,
            clubName: club.clubName,
            name: r.userName || '이름 없음',
            at: r.decidedAt || r.at || '',
          })
          continue
        }
        if (r.state !== 'pending') continue
        next.push({
          id: r.id,
          clubId: club.clubId,
          clubName: club.clubName,
          name: r.userName || '이름 없음',
          at: r.at ?? '',
        })
      }
    } catch {
      /* 못 읽은 동아리는 건너뜁니다 — 다른 동아리 것은 그대로 보여 줍니다 */
    }
  }
  // 그 사이에 동아리 구성이 바뀌었으면 늦게 온 답은 버립니다
  if (loadedKey !== key) return
  rows = next.sort((a, b) => b.at.localeCompare(a.at))
  // 지난 알림은 서른 건까지 — 오래된 것은 「부원」 명단에서 봅니다
  joined = done.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30)
  listeners.forEach((fn) => fn())
}

/** 신청을 받거나 거절한 뒤에 부릅니다 — 처리한 줄이 알림에 남지 않게 */
export function refreshManagedJoins() {
  void load(latest)
}

const STALE = 30 * 1000

export function useManagedJoins(): WaitingJoin[] {
  const { memberships } = useMembership()
  const all = useSyncExternalStore(subscribe, get, get)
  const key = memberships
    .filter((m) => m.role === 'manager')
    .map((m) => m.clubId)
    .join(',')

  useEffect(() => {
    latest = memberships
      .filter((m) => m.role === 'manager')
      .map((m) => ({ clubId: m.clubId, clubName: m.clubName }))
    if (key !== loadedKey || Date.now() - loadedAt > STALE) void load(latest)
    /*
      이 훅은 홈에서 두 군데가 씁니다. 둘 다 돌아올 때마다 불러서 운영
      동아리마다 신청함이 두 번씩 나갔습니다. 방금(30초 안) 읽었으면
      건너뜁니다 — 처음 부른 쪽이 loadedAt 을 바로 적어서 다른 쪽은 쉽니다.
      받거나 거절한 뒤에는 refreshManagedJoins 가 따로 다시 읽습니다.
    */
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt > STALE) void load(latest)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
    // 동아리 구성이 바뀔 때만 다시 묻습니다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return all
}

/** 받아 준 신청 — `useManagedJoins` 가 읽어 둔 것을 같이 씁니다 */
export function useJoinedLately(): JoinedOne[] {
  return useSyncExternalStore(subscribe, getJoined, getJoined)
}
