import { useEffect, useSyncExternalStore } from 'react'
import { clubMembers, me, type ClubMember } from '../../mocks/bandyLight.ts'
import { getSession } from './kakao.ts'
import { useIsDemoClub } from '../clubs/owner.ts'
import { useMembership } from './membership.ts'
import { callJoins, hasAuthToken, NoServerError } from './bandyApi.ts'

/**
 * 부원과 권한.
 *
 * 운영진은 고르는 값이 아니라 **기존 운영진이 올려 주는** 값입니다. 첫 한 명은
 * 동아리를 만들 때 사람이 확인하고(`clubJoin.ts`), 그 뒤로는 그 사람이 넘깁니다.
 *
 * 올리고 내리는 데 규칙이 하나 있습니다 — **운영진은 0명이 될 수 없습니다.**
 * 대학 동아리는 집행부가 해마다 바뀌는데, 마지막 운영진이 졸업하면서 그냥
 * 나가 버리면 공연도 못 올리고 정산도 못 받는 동아리가 남습니다. 서버도 같은
 * 것을 막습니다(`last_manager`) — 화면에만 두면 깨집니다.
 *
 * 명단은 서버(`/api/club-joins members`)가 참입니다. 안 붙어 있으면 예전처럼
 * 이 기기에 적어 둔 것만으로 돕니다.
 */

const KEY = 'bandy.lightui.members'
const listeners = new Set<() => void>()

function read(): ClubMember[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as ClubMember[]
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return clubMembers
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

/**
 * 오늘 만든 동아리의 부원 목록 — 나 하나입니다.
 *
 * 이름은 **로그인한 사람**에게서 읽습니다. 목의 「이지우」 를 쓰면 진짜
 * 계정으로 동아리를 만든 사람이 자기 명단에서 남의 이름을 봅니다 —
 * 티켓에서 고친 것과 같은 자리입니다 (clubs/owner.ts).
 */
function aloneRow(): ClubMember[] {
  const who = getSession()
  return [
    {
      id: 'me',
      initial: who?.initial ?? me.initial,
      name: who?.nickname ?? me.name,
      ...(who?.realName ? { realName: who.realName } : {}),
      sub: '동아리를 만든 사람',
      role: 'manager',
      joined: '방금',
      me: true,
    },
  ]
}

/* ───────────────────────── 서버 ───────────────────────── */

interface ServerMember {
  id: string
  userId: string
  initial: string
  name: string
  realName?: string
  sub: string
  role: 'manager' | 'member'
  joined: string
  me?: boolean
  title?: string
}

let serverRows: ClubMember[] | null = null
let serverSnapshot: ClubMember[] | null = serverRows
let askedFor = ''
/** 마지막으로 읽은 때 — 화면을 열 때마다 묻되, 연달아 두 번은 안 묻습니다 */
let askedAt = 0
const serverListeners = new Set<() => void>()

function publishServer(rows: ClubMember[] | null) {
  serverRows = rows
  serverSnapshot = rows
  serverListeners.forEach((fn) => fn())
}

function subscribeServer(fn: () => void) {
  serverListeners.add(fn)
  return () => {
    serverListeners.delete(fn)
  }
}

/**
 * 신청을 받아 준 뒤에 부릅니다.
 *
 * 받자마자 명단을 읽으면 서버가 부원을 적기 전이라 옛 명단이 왔고, 그 뒤로는
 * 다시 읽지 않아서 받은 사람이 「부원」 화면에 안 보였습니다.
 */
export function refreshMembers() {
  if (askedFor) void hydrateMembers(askedFor)
}

async function hydrateMembers(clubId: string) {
  if (!clubId || !hasAuthToken()) return
  askedAt = Date.now()
  try {
    const data = await callJoins<{ members: ServerMember[] }>('members', { clubId })
    publishServer(
      data.members.map((m) => ({
        id: m.userId || m.id,
        initial: m.initial || (m.name ? m.name.slice(0, 1) : '?'),
        name: m.name || '이름 없음',
        ...(m.realName ? { realName: m.realName } : {}),
        sub: m.sub || (m.role === 'manager' ? '운영진' : '부원'),
        role: m.role,
        joined: m.joined || '',
        ...(m.me ? { me: true } : {}),
        ...(m.title ? { title: m.title } : {}),
      })),
    )
  } catch (e) {
    if (e instanceof NoServerError) return
    console.warn('[members] 서버 조회 실패', e)
  }
}

/**
 * 나가기 전에 서버가 세어 주는 것 — 동아리가 같이 닫히는가.
 *
 * 부원이 나 하나면 나가는 순간 동아리도 닫힙니다(`leave`). 그 사실을
 * 누르기 전에 알려 줘야 해서, 동아리 이름과 올려 둔 공연 개수를 미리
 * 받아 옵니다. 서버가 안 붙어 있으면 null 이고, 화면은 명단만 보고
 * 「나 혼자인가」 를 판단합니다.
 */
export interface LeavePlan {
  clubId: string
  clubName: string
  /** 나가면 동아리도 같이 닫힙니다 */
  closesClub: boolean
  eventCount: number
  /** 부원이 남았는데 운영진이 나뿐 — 넘길 사람을 먼저 골라야 합니다 */
  handOverFirst: boolean
}

export async function fetchLeavePlan(clubId: string): Promise<LeavePlan | null> {
  if (!clubId || !hasAuthToken()) return null
  try {
    const data = await callJoins<{ plan: LeavePlan }>('leave-preview', { clubId })
    return data.plan
  } catch (e) {
    if (!(e instanceof NoServerError)) console.warn('[members] 나가기 미리 보기 실패', e)
    return null
  }
}

export function useMembers() {
  const stored = useSyncExternalStore(subscribe, get, get)
  const fromApi = useSyncExternalStore(subscribeServer, () => serverSnapshot, () => serverSnapshot)
  const { membership, inClub } = useMembership()
  const clubId = inClub ? (membership?.clubId ?? '') : ''

  useEffect(() => {
    if (!clubId) return
    if (askedFor !== clubId) {
      // 다른 동아리의 명단을 잠깐이라도 이 동아리 것처럼 보여 주지 않습니다
      if (askedFor) publishServer(null)
      askedFor = clubId
      void hydrateMembers(clubId)
    } else if (Date.now() - askedAt > 3000) {
      // 화면을 열 때마다 다시 읽습니다. 방금 받은 사람이 바로 보여야 합니다
      void hydrateMembers(clubId)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void hydrateMembers(clubId)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [clubId])

  /**
   * 적어 둔 다섯은 멜로딕 부원입니다. 다른 동아리로 들어온 사람에게
   * 남의 부원을 보여 주면 거기서 운영진을 올릴 수도 있게 됩니다.
   */
  const demo = useIsDemoClub()
  const local = demo || stored !== clubMembers ? stored : aloneRow()
  // 서버가 돌려준 명단이 있으면 그것이 참입니다
  const members = fromApi ?? local
  const managers = members.filter((m) => m.role === 'manager')
  const onServer = fromApi !== null

  /** 서버에 역할을 알립니다. 실패하면 다시 읽어 틀린 상태로 남지 않게 합니다. */
  const tellRole = (userId: string, role: 'manager' | 'member') => {
    const send = async () => {
      try {
        await callJoins('set-role', { clubId, userId, role })
      } catch (e) {
        if (!(e instanceof NoServerError)) console.warn('[members] 역할 반영 실패', e)
      }
      await hydrateMembers(clubId)
    }
    void send()
  }

  return {
    members,
    managers,
    /** 운영진이 한 명뿐이면 그 사람이 사라질 때 동아리가 잠깁니다 */
    alone: managers.length === 1,

    /**
     * 직책을 적습니다 — 비워 보내면 지워집니다. 권한은 안 바뀝니다.
     * 실명을 같이 보내면 명단에 실명도 적습니다(본인이 안 적은 부원 채우기).
     */
    setTitle(id: string, title: string, realName?: string) {
      const next = title.trim().slice(0, 12)
      const name = realName === undefined ? undefined : realName.trim().slice(0, 20)
      if (onServer) {
        publishServer(
          members.map((m) =>
            m.id === id
              ? { ...m, title: next || undefined, ...(name !== undefined ? { realName: name || undefined } : {}) }
              : m,
          ),
        )
        const send = async () => {
          try {
            await callJoins('set-title', {
              clubId,
              userId: id,
              title: next,
              ...(name !== undefined ? { realName: name } : {}),
            })
          } catch (e) {
            if (!(e instanceof NoServerError)) console.warn('[members] 직책 반영 실패', e)
          }
          await hydrateMembers(clubId)
        }
        void send()
        return
      }
      current = current.map((m) => (m.id === id ? { ...m, title: next || undefined } : m))
      publish()
    },

    promote(id: string) {
      if (onServer) {
        publishServer(members.map((m) => (m.id === id ? { ...m, role: 'manager' as const } : m)))
        tellRole(id, 'manager')
        return
      }
      current = current.map((m) => (m.id === id ? { ...m, role: 'manager' as const } : m))
      publish()
    },

    /** 마지막 운영진은 내릴 수 없습니다 */
    demote(id: string) {
      if (managers.length <= 1) return false
      if (onServer) {
        publishServer(members.map((m) => (m.id === id ? { ...m, role: 'member' as const } : m)))
        tellRole(id, 'member')
        return true
      }
      current = current.map((m) => (m.id === id ? { ...m, role: 'member' as const } : m))
      publish()
      return true
    },

    /**
     * 부원을 내보냅니다 — 운영진은 여기서 못 뺍니다 (먼저 운영진에서 뺍니다).
     *
     * 초대 링크로 오면 승인 없이 부원이 되므로, 모르는 사람이 들어왔을 때
     * 뺄 길이 있어야 합니다. 내보낸 사람은 같은 링크로 와도 신청으로 남습니다.
     */
    remove(id: string) {
      const target = members.find((m) => m.id === id)
      if (!target || target.role === 'manager') return false
      if (onServer) {
        publishServer(members.filter((m) => m.id !== id))
        const send = async () => {
          try {
            await callJoins('remove-member', { clubId, userId: id })
          } catch (e) {
            if (!(e instanceof NoServerError)) console.warn('[members] 내보내기 실패', e)
          }
          await hydrateMembers(clubId)
        }
        void send()
        return true
      }
      current = current.filter((m) => m.id !== id)
      publish()
      return true
    },

    /**
     * 받아 준 신청자를 부원 목록에 넣습니다 (S27 에서 부릅니다).
     * 역할은 언제나 부원입니다 — 운영진은 사람이 따로 올립니다.
     *
     * 서버가 붙어 있으면 **서버가 넣습니다** (승인할 때 부원 문서가 생깁니다).
     * 여기서 또 넣으면 서버에 없는 사람이 명단에 섞입니다.
     */
    add(m: { id: string; initial: string; name: string; sub: string }) {
      if (onServer) {
        void hydrateMembers(clubId)
        return
      }
      if (current.some((x) => x.id === m.id)) return
      const now = new Date()
      current = [
        ...current,
        {
          ...m,
          role: 'member' as const,
          joined: `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`,
        },
      ]
      publish()
    },

    /**
     * **내 운영진 자리 넘기기** — 고른 사람을 올리고 나는 부원으로 내려갑니다.
     *
     * 「운영진으로 올리기」 와 「부원으로 돌아가기」 를 사람이 차례로 누르게
     * 두면 두 가지가 틀어집니다. 중간에 그만두면 운영진이 둘인 채로 남고,
     * 순서를 바꿔 내가 먼저 내려가면 운영진이 0명인 때가 생겨 서버가
     * 막습니다(`last_manager`). 순서가 정해져 있는 일이라 한 번에 합니다.
     *
     * 나가는 것이 아닙니다 — 나는 부원으로 남습니다. 동아리에서 아예
     * 나가는 길은 마이에 따로 있습니다(`hand-over-and-leave`).
     */
    handOverSeat(toId: string) {
      const mine = members.find((m) => m.me)
      if (!mine || mine.id === toId) return false

      if (onServer) {
        publishServer(
          members.map((m) =>
            m.id === toId
              ? { ...m, role: 'manager' as const }
              : m.me
                ? { ...m, role: 'member' as const }
                : m,
          ),
        )
        const send = async () => {
          try {
            // 올리고 나서 내려갑니다. 반대로 하면 가운데에 운영진이 0명인 때가 생깁니다
            await callJoins('set-role', { clubId, userId: toId, role: 'manager' })
            await callJoins('set-role', { clubId, userId: mine.id, role: 'member' })
          } catch (e) {
            if (!(e instanceof NoServerError)) console.warn('[members] 자리 넘기기 실패', e)
          }
          await hydrateMembers(clubId)
        }
        void send()
        return true
      }

      current = current.map((m) =>
        m.id === toId
          ? { ...m, role: 'manager' as const }
          : m.me
            ? { ...m, role: 'member' as const }
            : m,
      )
      publish()
      return true
    },

    /** 넘기고 나가기 — 한 명을 올리고 나를 뺍니다 */
    handOverAndLeave(toId: string) {
      if (onServer) {
        const send = async () => {
          try {
            await callJoins('hand-over-and-leave', { clubId, toUserId: toId })
          } catch (e) {
            if (!(e instanceof NoServerError)) console.warn('[members] 넘기기 실패', e)
          }
          // 나간 뒤에는 명단을 볼 권한이 없습니다 — 비워 두고 다시 묻지 않습니다
          publishServer(null)
          askedFor = ''
        }
        void send()
        return
      }
      current = current
        .map((m) => (m.id === toId ? { ...m, role: 'manager' as const } : m))
        .filter((m) => !m.me)
      publish()
    },
  }
}
