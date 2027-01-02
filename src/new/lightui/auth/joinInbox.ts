import { useEffect, useSyncExternalStore } from 'react'
import { useClubJoin, hydrateClubJoin, type ClubJoinRequest } from './clubJoin.ts'
import { joinRequests, me, type JoinRequest } from '../../mocks/bandyLight.ts'
import { useIsDemoClub } from '../clubs/owner.ts'
import { useMembership } from './membership.ts'
import { callJoins, hasAuthToken, NoServerError } from './bandyApi.ts'
import { refreshManagedJoins } from './managedJoins.ts'
import { refreshMembers } from './members.ts'

/**
 * 들어온 신청함 — 우리 동아리로 들어온 참여 신청.
 *
 * `clubJoin.ts` 는 **내가 보낸** 신청이고 이쪽은 **받는 쪽**입니다. 지금까지
 * 받는 화면이 없어서, 신청을 보낸 사람은 영영 승인되지 않았습니다.
 *
 * 거절도 반드시 알립니다. 조용히 사라지면 보낸 사람은 고장 난 줄 알고 다시
 * 보냅니다 — 그래서 까닭 없이는 거절되지 않게 두었습니다. 서버도 같은 것을
 * 막습니다(`reason_required`) — 화면에만 두면 깨집니다.
 *
 * 서버가 붙어 있으면 **다른 사람이 보낸 신청**이 여기 뜹니다. 받아 주면 그
 * 사람의 기기에 소속이 생기고, 이 기기에는 아무것도 생기지 않습니다.
 * 안 붙어 있으면 예전처럼 이 기기가 보낸 한 줄과 적어 둔 세 줄만 보입니다.
 */

const KEY = 'bandy.lightui.joinInbox'
const listeners = new Set<() => void>()

function read(): JoinRequest[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as JoinRequest[]
  } catch {
    /* 사생활 보호 모드 등 */
  }
  return joinRequests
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

function agoOf(at: string): string {
  const min = Math.floor((Date.now() - new Date(at).getTime()) / 60_000)
  if (min < 1) return '방금'
  if (min < 60) return `${min}분 전`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}시간 전`
  return `${Math.floor(hr / 24)}일 전`
}

/**
 * 이 기기에서 보낸 참여 신청을 목록의 한 줄로 만듭니다.
 *
 * 서버가 안 붙은 환경에서만 씁니다. 그때는 받는 쪽을 만들어도 「진짜로
 * 승인되는지」 를 볼 방법이 이 한 줄밖에 없습니다. 목 세 줄과 섞이면
 * 헷갈리니 어느 것이 진짜인지 화면에 적습니다.
 *
 * 생성 신청은 넣지 않습니다 — 그건 동아리가 아니라 밴디가 확인합니다.
 */
function localRow(r: ClubJoinRequest): JoinRequest {
  return {
    // 자리표를 쓰지 않습니다 — approveJoin 이 이 id 로 맞춰 봅니다
    id: r.id,
    initial: me.initial,
    name: me.name,
    sub: '이 기기에서 보낸 신청',
    school: r.school,
    // 이 줄의 school 은 신청한 동아리의 학교라, 견줄 것도 같은 값입니다
    clubSchool: r.school,
    ago: agoOf(r.at),
    state: r.state,
    why: r.reason,
  }
}

function set(id: string, patch: Partial<JoinRequest>) {
  current = current.map((r) => (r.id === id ? { ...r, ...patch } : r))
  publish()
}

/* ───────────────────────── 서버 ───────────────────────── */

interface ServerRequest {
  id: string
  clubId: string
  school: string
  clubSchool?: string
  userName: string
  userInitial: string
  /** 신청한 사람 프로필의 실명 — 운영진은 이것을 보고 받습니다 */
  realName?: string
  /** 초대 링크의 부원 코드가 맞았으면 그 코드 */
  code?: string
  state: 'pending' | 'approved' | 'rejected'
  reason: string
  at: string
  invitedRole?: 'manager' | 'member'
}

/** 서버에서 읽어 온 줄들. 어느 것이 서버 줄인지 id 로 가립니다. */
let serverRows: JoinRequest[] = []
let serverIds = new Set<string>()
let serverSnapshot: JoinRequest[] = serverRows
let askedFor = ''

const serverListeners = new Set<() => void>()

function publishServer(rows: JoinRequest[]) {
  serverRows = rows
  serverSnapshot = rows
  serverIds = new Set(rows.map((r) => r.id))
  serverListeners.forEach((fn) => fn())
}

function subscribeServer(fn: () => void) {
  serverListeners.add(fn)
  return () => {
    serverListeners.delete(fn)
  }
}

function fromServer(r: ServerRequest): JoinRequest {
  return {
    id: r.id,
    initial: r.userInitial || (r.userName ? r.userName.slice(0, 1) : '?'),
    // 실명이 이름 자리에 — 받을지 정하는 단서는 닉네임이 아니라 실명입니다
    name: r.realName || r.userName || '이름 없음',
    ...(r.realName && r.userName && r.userName !== r.realName ? { nick: r.userName } : {}),
    ...(r.code ? { byLink: true } : {}),
    sub: r.school || '',
    school: r.school || '',
    clubSchool: r.clubSchool || '',
    ago: agoOf(r.at),
    state: r.state,
    why: r.reason || undefined,
    invitedRole: r.invitedRole === 'manager' ? 'manager' : 'member',
  }
}

async function hydrateInbox(clubId: string) {
  if (!clubId || !hasAuthToken()) return
  try {
    const data = await callJoins<{ requests: ServerRequest[] }>('inbox', { clubId })
    publishServer(data.requests.map(fromServer))
  } catch (e) {
    if (e instanceof NoServerError) return
    // 운영진이 아니면 403 입니다 — 남의 동아리 신청함은 열리지 않습니다
    if (e instanceof Error && 'code' in e && e.code === 'not_manager') return
    console.warn('[joinInbox] 서버 조회 실패', e)
  }
}

export function useJoinInbox() {
  const stored = useSyncExternalStore(subscribe, get, get)
  const fromApi = useSyncExternalStore(subscribeServer, () => serverSnapshot, () => serverSnapshot)
  const { membership, isManager } = useMembership()
  const clubId = isManager ? (membership?.clubId ?? '') : ''

  useEffect(() => {
    if (!clubId) return
    // 같은 동아리를 화면마다 다시 묻지 않습니다 (S18·S26·S27 이 같이 씁니다)
    if (askedFor !== clubId) {
      askedFor = clubId
      void hydrateInbox(clubId)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void hydrateInbox(clubId)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [clubId])

  // 적어 둔 세 건은 멜로딕으로 들어온 신청입니다
  const demo = useIsDemoClub()
  const mock = demo || stored !== joinRequests ? stored : []
  const mine = useClubJoin()
  /**
   * 서버가 붙어 있으면 내 신청을 여기 끼우지 않습니다 — 신청함에 자기
   * 신청이 또 떠 있으면 어느 줄이 남의 것인지 알 수 없습니다. 안 붙어
   * 있을 때만, 눌러서 확인할 수 있는 유일한 줄로 맨 위에 둡니다.
   */
  const joined = mine && mine.kind === 'join' && !mine.server
  const all = [...fromApi, ...(joined ? [localRow(mine)] : []), ...mock]

  const serverDecide = (
    id: string,
    state: 'approved' | 'rejected',
    reason?: string,
    role?: 'manager' | 'member',
  ) => {
    const done = async () => {
      try {
        await callJoins('decide', {
          requestId: id,
          state,
          ...(reason ? { reason } : {}),
          ...(role ? { role } : {}),
        })
        await hydrateInbox(clubId)
        // 처리한 신청이 알림에 남지 않게 합니다
        refreshManagedJoins()
        // 받은 사람이 명단에 바로 보이게 — 서버가 부원을 적은 뒤에 읽습니다
        if (state === 'approved') refreshMembers()
      } catch (e) {
        if (e instanceof NoServerError) return
        console.warn('[joinInbox] 서버 반영 실패', e)
        // 틀린 상태로 남지 않게 다시 읽습니다
        void hydrateInbox(clubId)
      }
    }
    // 화면은 바로 바뀌고, 참은 서버에서 다시 읽어 맞춥니다
    publishServer(serverRows.map((r) => (r.id === id ? { ...r, state, why: reason } : r)))
    void done()
  }

  return {
    all,
    /** 이 기기가 보낸 신청의 id. 서버가 없을 때 그 줄만 소속을 만듭니다 */
    mineId: joined ? mine.id : null,
    pending: all.filter((r) => r.state === 'pending'),
    done: all.filter((r) => r.state !== 'pending'),
    /**
     * 받을 때 역할을 고릅니다. 전에는 무조건 부원이라, 다음 집행부를
     * 받는 것과 신입을 받는 것이 화면에서 똑같아 보였습니다.
     */
    accept(id: string, role: 'manager' | 'member' = 'member') {
      if (serverIds.has(id)) return serverDecide(id, 'approved', undefined, role)
      set(id, { state: 'approved' })
      // 서버 줄이 아니면 내 신청일 수 있습니다 — 그쪽도 맞춰 둡니다
      void hydrateClubJoin()
    },
    /** 까닭 없이는 거절되지 않습니다 */
    reject(id: string, why: string) {
      if (!why.trim()) return false
      if (serverIds.has(id)) {
        serverDecide(id, 'rejected', why.trim())
        return true
      }
      set(id, { state: 'rejected', why: why.trim() })
      return true
    },
  }
}
