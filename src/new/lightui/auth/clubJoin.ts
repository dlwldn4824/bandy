import { useSyncExternalStore } from 'react'
import { makeJoinCode, setMembership, refreshMembership, type Membership } from './membership.ts'
import { callJoins, hasAuthToken, NoServerError } from './bandyApi.ts'
import { getAdminToken } from './adminGate.ts'
import { getSession } from './kakao.ts'

/**
 * 동아리 참여 · 생성 신청.
 *
 * 운영진인지 자동으로 알아낼 방법이 없습니다. 「이 사람이 멜로딕 운영진이다」
 * 를 증명해 주는 외부 신원이 없어서, 학교 이메일로도 *그 학교 학생* 까지만
 * 증명됩니다. 그래서 첫 한 명만 사람이 확인하고 나머지는 그 사람이 올립니다.
 *
 *   있는 동아리  → 참여 신청 → 그 동아리 운영진이 받아 주면 부원
 *   없는 동아리  → 생성 신청 → 밴디가 확인하면 첫 운영진
 *
 * 생성을 바로 승인하지 않는 이유는 **이름 선점** 때문입니다. 자동이면
 * 아무나 「멜로딕」 을 먼저 등록해 버릴 수 있고, 그 계정으로 티켓값을
 * 받게 됩니다. 승인 전까지는 이름만 잡아 두고 공연은 못 올립니다.
 *
 * 신청은 **서버에 쌓입니다** (`/api/club-joins`). 전에는 기기 안에만 쌓여서
 * 신청을 보낸 사람과 받는 사람이 같은 기기일 때만 가입이 끝까지 돌았습니다 —
 * 다른 두 사람이 각자 폰으로 들어오면 서로의 신청이 보이지 않았습니다.
 *
 * 로그인 쪽지가 없거나 서버가 안 붙은 환경에서는 예전처럼 기기 안에서만
 * 돕니다. 화면 흐름은 끊기지 않고, 대신 다른 기기에서는 안 보입니다.
 */

const KEY = 'bandy.lightui.clubJoin'

export type JoinKind = 'join' | 'create'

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

/** 확인용 코드 — 동아리 공식 계정에서 이 코드를 보내 달라고 합니다 */
function newCode(): string {
  const n = Math.floor(Math.random() * 1_000_000)
  return `BANDY-${String(n).padStart(6, '0')}`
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

export function rememberClubJoin(req: {
  kind: JoinKind
  clubId?: string
  clubName: string
  school: string
}) {
  // 화면은 기다리지 않습니다 — 먼저 적어 두고 보여 줍니다
  current = {
    ...req,
    id: `own-${Date.now().toString(36)}`,
    at: new Date().toISOString(),
    state: 'pending',
    code: req.kind === 'create' ? newCode() : undefined,
  }
  save()

  if (!hasAuthToken()) return

  const send = async () => {
    try {
      const data = await callJoins<{
        request?: ServerRequest
        alreadyMember?: boolean
        membership?: Membership
      }>('create', {
        kind: req.kind,
        clubId: req.clubId ?? '',
        clubName: req.clubName,
        school: req.school,
        userName: getSession()?.nickname ?? '',
        userInitial: getSession()?.initial ?? '',
      })

      // 이미 부원이면 신청이 아니라 소속입니다 — 두 번 들어갈 일은 없습니다
      if (data.alreadyMember && data.membership) {
        current = null
        save()
        setMembership(data.membership)
        return
      }
      // 서버가 정한 id·코드를 따릅니다 — 받는 쪽은 이 id 로 맞춰 봅니다
      if (data.request) {
        current = fromServer(data.request)
        save()
      }
    } catch (e) {
      if (e instanceof NoServerError) return
      console.warn('[clubJoin] 신청을 서버에 보내지 못했습니다', e)
    }
  }
  void send()
}

/**
 * 신청을 받아 줍니다 — **여기서 소속이 처음 생깁니다.**
 *
 * 그동안 앱 전체에서 `setMembership` 을 부르는 곳이 「나가기」 하나뿐이었습니다.
 * 소속을 없애는 길만 있고 주는 길이 없어서, 동아리로 가입한 사람이 영영
 * 관객으로 남았고 운영 화면 일곱 개가 닫혀 있었습니다.
 *
 * 참여 신청은 부원으로, 생성 신청은 운영진으로 들어갑니다 — 동아리를 만든
 * 사람이 첫 운영진입니다.
 *
 * 생성 신청이고 운영자 쪽지가 있으면 **서버에서** 확인합니다 (S32). 쪽지가
 * 없으면 이 기기에만 남습니다 — 다시 열면 서버가 참이라 사라집니다.
 */
export function approveClubJoin(): Membership | null {
  if (!current || current.state !== 'pending') return null

  const req = current
  const admin = getAdminToken()
  if (req.server && req.kind === 'create' && admin) {
    const decide = async () => {
      try {
        await callJoins('admin-decide', { requestId: req.id, state: 'approved' }, { token: admin })
        await hydrateClubJoin()
        await refreshMembership()
      } catch (e) {
        if (e instanceof NoServerError) return
        console.warn('[clubJoin] 서버 승인 실패', e)
      }
    }
    void decide()
    // 화면은 바로 바뀝니다. 참은 서버에 있고, 다음 조회에서 맞춰집니다.
    current = { ...req, state: 'approved' }
    save()
    return null
  }

  const role = req.kind === 'create' ? 'manager' : 'member'
  const membership: Membership = {
    kind: 'club',
    clubId: req.clubId ?? req.clubName,
    clubName: req.clubName,
    role,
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

  const req = current
  const admin = getAdminToken()
  if (req.server && req.kind === 'create' && admin && reason) {
    const decide = async () => {
      try {
        await callJoins('admin-decide', { requestId: req.id, state: 'rejected', reason }, { token: admin })
        await hydrateClubJoin()
      } catch (e) {
        if (e instanceof NoServerError) return
        console.warn('[clubJoin] 서버 거절 실패', e)
      }
    }
    void decide()
  }

  current = { ...req, state: 'rejected', reason }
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
