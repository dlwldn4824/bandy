import { useSyncExternalStore } from 'react'
import { makeJoinCode, setMembership, refreshMembership, type Membership } from './membership.ts'
import { callJoins, hasAuthToken, NoServerError, JoinApiError } from './bandyApi.ts'
import { getSession } from './kakao.ts'

/**
 * 동아리 참여 · 생성 신청.
 *
 * 운영진인지 자동으로 알아낼 방법이 없습니다. 「이 사람이 멜로딕 운영진이다」
 * 를 증명해 주는 외부 신원이 없어서, 학교 이메일로도 *그 학교 학생* 까지만
 * 증명됩니다. 그래서 첫 한 명만 사람이 확인하고 나머지는 그 사람이 올립니다.
 *
 *   있는 동아리  → 참여 신청 → 그 동아리 운영진이 받아 주면 부원
 *                  (초대 링크로 왔으면 승인 없이 바로 부원)
 *                  (초대 링크의 부원 코드가 맞으면 받아 주기를 기다리지 않고 바로 부원)
 *   없는 동아리  → 등록하면 그 자리에서 내 동아리고 내가 운영자
 *
 * 등록에 기다리는 단계가 있었습니다. 밴디가 확인해 주기를 기다리는 건데,
 * 확인 수단이 「공식 인스타 계정에서 코드를 밴디로 보내기」 라 실제로는
 * 아무도 못 끝냈습니다. 지금은 바로 끝나고, 학교 딱지만 따로 받습니다.
 *
 * 신청은 **서버에 쌓입니다** (`/api/club-joins`). 전에는 기기 안에만 쌓여서
 * 신청을 보낸 사람과 받는 사람이 같은 기기일 때만 가입이 끝까지 돌았습니다 —
 * 다른 두 사람이 각자 폰으로 들어오면 서로의 신청이 보이지 않았습니다.
 *
 * 로그인 쪽지가 없거나 서버가 안 붙은 환경에서는 예전처럼 기기 안에서만
 * 돕니다. 화면 흐름은 끊기지 않고, 대신 다른 기기에서는 안 보입니다.
 */

const KEY = 'bandy.lightui.clubJoin'

/**
 * 신청의 종류.
 *
 * 전에는 'create' 도 있었습니다 — 동아리 등록을 밴디가 확인해 주기를
 * 기다리는 줄입니다. 등록이 그 자리에서 끝나게 되면서 없어졌습니다.
 */
export type JoinKind = 'join'

export interface ClubJoinRequest {
  /** 받는 쪽(들어온 신청함)의 줄과 맞춰 보는 값 */
  id: string
  kind: JoinKind
  /** 있는 동아리에 들어갈 때만 */
  clubId?: string
  clubName: string
  school: string
  at: string
  /** 생성 신청일 때 확인용으로 주는 코드 */
  code?: string
  state: 'pending' | 'approved' | 'rejected'
  /** 거절일 때 — 조용히 끝나면 고장 난 줄 압니다 */
  reason?: string
  /** 서버에 쌓인 신청인지 — 아니면 이 기기에만 있는 것입니다 */
  server?: boolean
  /** 신청하려고 보니 이미 부원이었습니다 — 새로 든 것이 아닙니다 */
  already?: boolean
}

const listeners = new Set<() => void>()

function read(): ClubJoinRequest | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as Partial<ClubJoinRequest>
    // id 가 생기기 전에 저장된 기기 — 맞춰 볼 줄이 없으니 자기 것하고만 맞습니다
    return { id: 'own', ...saved } as ClubJoinRequest
  } catch {
    return null
  }
}

let current = read()
let snapshot = current

function publish() {
  snapshot = current
  listeners.forEach((fn) => fn())
}

function save() {
  try {
    if (current) localStorage.setItem(KEY, JSON.stringify(current))
    else localStorage.removeItem(KEY)
  } catch {
    /* 저장이 막혀도 이번 화면에서는 보입니다 */
  }
  publish()
}

/* ───────────────────────── 서버 ───────────────────────── */

interface ServerRequest {
  id: string
  kind: JoinKind
  clubId: string
  clubName: string
  school: string
  state: 'pending' | 'approved' | 'rejected'
  reason: string
  code: string
  at: string
}

function fromServer(r: ServerRequest): ClubJoinRequest {
  return {
    id: r.id,
    kind: r.kind,
    clubId: r.clubId || undefined,
    clubName: r.clubName,
    school: r.school,
    at: r.at,
    code: r.code || undefined,
    state: r.state,
    reason: r.reason || undefined,
    server: true,
  }
}

let hydrating = false

/**
 * 서버에 쌓인 내 신청을 읽어 옵니다.
 *
 * 승인은 **다른 사람의 기기**에서 눌립니다. 그래서 이 기기는 물어봐야
 * 알 수 있습니다 — 화면이 처음 그려질 때, 그리고 탭으로 돌아올 때.
 */
export async function hydrateClubJoin() {
  if (hydrating || !hasAuthToken()) return
  hydrating = true
  try {
    const data = await callJoins<{ request: ServerRequest | null }>('mine')
    const before = current?.state
    if (data.request) {
      current = fromServer(data.request)
      save()
    } else if (current?.server) {
      // 서버에서 사라진 신청 — 이 기기에 남겨 두면 없는 것을 기다립니다
      current = null
      save()
    }
    // 받아들여졌으면 소속이 생겼습니다. 서버에 다시 물어서 화면을 엽니다.
    if (current?.state === 'approved' && before !== 'approved') void refreshMembership()
  } catch (e) {
    if (!(e instanceof NoServerError)) console.warn('[clubJoin] 서버 조회 실패', e)
  } finally {
    hydrating = false
  }
}

/* ─────────────────────── 신청 보내기 ─────────────────────── */

/**
 * 보낸 결과 — 신청(`sent`), 이미 부원(`already`), 프로필에 실명이 없어 못 보냄(`need_name`).
 * `joined` 는 초대 링크(부원 코드)나 운영진 코드로 와서 그 자리에서 들어갔을 때의 답입니다.
 */
export type JoinSent = 'joined' | 'sent' | 'already' | 'need_name'

export function rememberClubJoin(req: {
  kind: JoinKind
  clubId?: string
  clubName: string
  school: string
  /** 받은 초대 코드. 운영진 코드면 서버가 이 신청에 그렇게 적고 코드를 버립니다 */
  inviteCode?: string
}) {
  const { inviteCode, ...rest } = req
  // 화면은 기다리지 않습니다 — 먼저 적어 두고 보여 줍니다.
  // 초대 코드는 기기에 적어 두지 않습니다. 한 번 쓰고 버리는 값입니다
  current = {
    ...rest,
    id: `own-${Date.now().toString(36)}`,
    at: new Date().toISOString(),
    state: 'pending',
    code: undefined,
  }
  save()

  if (!hasAuthToken()) return Promise.resolve<JoinSent>('sent')

  const send = async (retried = false): Promise<JoinSent> => {
    try {
      const data = await callJoins<{
        request?: ServerRequest
        alreadyMember?: boolean
        /** 부원 코드가 맞아서 승인 없이 그 자리에서 부원이 됐습니다 */
        joined?: boolean
        membership?: Membership
      }>('create', {
        kind: req.kind,
        clubId: req.clubId ?? '',
        clubName: req.clubName,
        school: req.school,
        ...(inviteCode ? { code: inviteCode } : {}),
        userName: getSession()?.nickname ?? '',
        userInitial: getSession()?.initial ?? '',
      })

      // 이미 부원이면 신청이 아니라 소속입니다 — 두 번 들어갈 일은 없습니다
      /*
        전에는 여기서 신청을 지우기만 해서, 이미 부원인 사람이 초대 링크를 열면
        다음 화면이 「신청한 내역이 없습니다」 였습니다. 부원이라고 알려 줍니다.
      */
      if (data.alreadyMember && data.membership) {
        current = { ...current!, state: 'approved', already: true }
        save()
        setMembership(data.membership)
        return 'already'
      }
      // 서버가 정한 id·코드를 따릅니다 — 받는 쪽은 이 id 로 맞춰 봅니다
      if (data.request) {
        current = fromServer(data.request)
        save()
      }
      // 초대 링크로 왔으면 기다릴 것이 없습니다 — 소속이 같이 돌아옵니다
      if (data.joined && data.membership) {
        setMembership(data.membership)
        // 들어 있는 동아리 목록도 다시 읽습니다 — 방금 든 곳이 거기에 있어야 합니다
        void refreshMembership()
        return 'joined'
      }
      return 'sent'
    } catch (e) {
      if (e instanceof NoServerError) return 'sent'
      // 실명이 없으면 서버가 신청을 안 받습니다 — 기다리는 중으로 두면 영영 안 옵니다
      if (e instanceof JoinApiError && e.code === 'real_name_required') {
        /*
          방금 온보딩에서 실명을 적었으면 그 저장이 아직 서버에 안 닿았을 수
          있습니다(온보딩은 저장을 기다리지 않습니다). 기기에 있는 실명을
          보내 놓고 한 번만 다시 보냅니다.
        */
        const typed = getSession()?.realName?.trim()
        if (typed && !retried) {
          try {
            await callJoins('me-save', { realName: typed })
            return send(true)
          } catch {
            /* 아래로 — 실명을 다시 받습니다 */
          }
        }
        current = null
        save()
        return 'need_name'
      }
      console.warn('[clubJoin] 신청을 서버에 보내지 못했습니다', e)
      return 'sent'
    }
  }
  return send()
}

/**
 * 동아리 등록 — 기다림 없이 그 자리에서 내 동아리가 됩니다.
 *
 * 쪽지가 없으면(서버가 안 붙은 환경) 예전처럼 이 기기에만 만듭니다.
 * 이름이 이미 잡혀 있으면 가로채지 않고 그 동아리를 알려 줍니다 —
 * 거기엔 참여 신청을 보내는 게 맞는 길입니다.
 */
export interface ClaimResult {
  ok: boolean
  membership?: Membership
  /** 이름이 이미 잡혀 있을 때, 그 동아리 */
  taken?: { id: string; name: string; university: string; verified: boolean; sameSchool: boolean }
}

export async function claimClub(req: {
  clubName: string
  school: string
  /** 갈래 id (band · dance …) */
  category?: string
  /** 대략의 부원 수 */
  memberCount?: number
}): Promise<ClaimResult> {
  const who = getSession()
  if (!hasAuthToken()) {
    // 서버가 없으면 이 기기에만. 다른 기기에서는 안 보입니다.
    const membership: Membership = {
      clubId: req.clubName,
      clubName: req.clubName,
      role: 'manager',
      code: makeJoinCode(req.clubName),
    }
    setMembership(membership)
    return { ok: true, membership }
  }

  try {
    const data = await callJoins<{ membership: Membership }>('claim', {
      clubName: req.clubName,
      school: req.school,
      ...(req.category ? { category: req.category } : {}),
      ...(req.memberCount ? { memberCount: req.memberCount } : {}),
      userName: who?.nickname ?? '',
      userInitial: who?.initial ?? '',
    })
    if (data.membership) setMembership(data.membership)
    return { ok: true, membership: data.membership }
  } catch (e) {
    if (e instanceof JoinApiError && e.code === 'name_taken') {
      return { ok: false, taken: e.detail as ClaimResult['taken'] }
    }
    if (e instanceof NoServerError) return { ok: false }
    console.warn('[clubJoin] 등록 실패', e)
    return { ok: false }
  }
}

/**
 * 신청을 받아 줍니다 — **여기서 소속이 처음 생깁니다.**
 *
 * 그동안 앱 전체에서 `setMembership` 을 부르는 곳이 「나가기」 하나뿐이었습니다.
 * 소속을 없애는 길만 있고 주는 길이 없어서, 동아리로 가입한 사람이 영영
 * 관객으로 남았고 운영 화면 일곱 개가 닫혀 있었습니다.
 *
 * 참여 신청만 여기로 옵니다. 동아리를 **등록**하는 쪽은 기다리지 않으니
 * (`claimClub`) 승인할 것이 없습니다.
 */
export function approveClubJoin(): Membership | null {
  if (!current || current.state !== 'pending') return null

  const req = current
  const membership: Membership = {
    clubId: req.clubId ?? req.clubName,
    clubName: req.clubName,
    role: 'member',
    code: makeJoinCode(req.clubName),
  }

  current = { ...req, state: 'approved' }
  save()
  setMembership(membership)
  return membership
}

/**
 * 들어온 신청함에서 한 줄을 받아 줬을 때 부릅니다.
 *
 * **아무 줄이나 받았다고 이 기기에 소속이 생기면 안 됩니다.** 운영진이 윤도현의
 * 신청을 받아 줬는데 운영진 자신이 그 동아리 부원이 되어 버리면 틀린 사람의
 * 권한을 바꾸는 것입니다. 바뀌어야 하는 건 **신청한 사람의 기기**고, 서버가
 * 붙어 있으면 그 판단은 서버가 합니다 (`joinInbox.accept`).
 *
 * 그래서 여기서는 받은 줄이 이 기기가 보낸 신청일 때만 소속을 만듭니다 —
 * 서버가 안 붙은 환경에서 가입을 끝까지 보여 주기 위한 길입니다.
 */
export function approveJoin(requestId: string): Membership | null {
  if (!current || current.id !== requestId) return null
  // 서버가 받아 준 신청은 서버가 소속을 만듭니다. 여기서 또 만들지 않습니다.
  if (current.server) return null
  return approveClubJoin()
}

/** 거절합니다. 소속은 생기지 않고, 까닭이 남습니다 */
export function rejectClubJoin(reason?: string) {
  if (!current || current.state !== 'pending') return

  current = { ...current, state: 'rejected', reason }
  save()
}

export function forgetClubJoin() {
  const req = current
  current = null
  save()

  if (req?.server && hasAuthToken()) {
    // 서버에서도 거둡니다 — 거두지 않으면 받는 쪽 신청함에 계속 떠 있습니다
    void callJoins('cancel', { requestId: req.id }).catch(() => {})
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  void hydrateClubJoin()
  return () => {
    listeners.delete(fn)
  }
}

// 승인은 다른 사람의 기기에서 눌립니다. 탭으로 돌아올 때 다시 물어봅니다.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void hydrateClubJoin()
  })
}

const get = () => snapshot

export function useClubJoin() {
  return useSyncExternalStore(subscribe, get, get)
}
