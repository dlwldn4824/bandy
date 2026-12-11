import { useSyncExternalStore } from 'react'
import { callJoins, hasAuthToken, NoServerError } from './bandyApi.ts'
import { getSession } from './kakao.ts'

/**
 * 내가 어느 동아리에 속해 있는지.
 *
 * 예전에는 「운영진이냐 부원이냐」 만 들고 있었는데, 그건 소속에서 나오는 값이지
 * 따로 고르는 값이 아닙니다. 지금은 소속을 들고 있고 권한은 거기서 읽습니다.
 *
 *   동아리를 만든 사람  → 운영진
 *   참여 코드로 들어온 사람 → 부원
 *   아무 데도 안 든 사람  → 관객 (운영 화면이 아예 안 보입니다)
 *
 * 서버(`/api/club-joins`)의 부원 문서가 참입니다. 기기에 적어 두는 것은
 * 그걸 베껴 둔 것입니다 — 화면이 처음 그려질 때 기다리지 않게. 로그인 쪽지가
 * 없거나 서버가 안 붙은 환경에서는 베껴 둔 것만으로 돕니다.
 *
 * 가입을 한 번도 안 한 기기에서만 데모용으로 멜로딕 운영진을 보여 줍니다.
 * 가입을 거친 사람은 **실제로 든 동아리만** 따릅니다 — 관객으로 가입했는데
 * 「우리 동아리」 가 보이면 가입 때 고른 것이 무시된 셈이니까요.
 */

export type ClubRole = 'manager' | 'member'

/**
 * 어떤 소속인가.
 *
 * 권한이 「동아리 운영진」 하나뿐이어서 생긴 문제가 둘 있습니다. 공연장은
 * 동아리가 아니라 자기 지원 팀 수락과 정산을 못 하고, 반대로 `/ui/venue` 에는
 * 게이트가 없어 **관객이 남의 공연장 운영 화면을 엽니다.** 종류를 나눠 둬야
 * 게이트를 「무엇이 필요한가」 로 물을 수 있습니다.
 */
export type MemberKind = 'club' | 'venue'

export interface Membership {
  /** 없으면 'club' 으로 읽습니다 — 이 칸이 생기기 전에 저장된 기기가 있습니다 */
  kind: MemberKind
  clubId: string
  clubName: string
  role: ClubRole
  /** 참여 코드 — 운영진이 부원에게 알려 주는 값 */
  code: string
  /**
   * 학교 딱지 — 학교 메일로 인증했는가.
   *
   * 없어도 동아리는 돌아갑니다. 학교가 없는 밴드(직장인·연합·지역)는
   * 인증할 길이 없는데 그걸로 막으면 들어올 자리가 없어집니다.
   */
  verified?: boolean
  /** 어느 학교 메일로 달았는지 — kw.ac.kr 같은 값 */
  verifiedDomain?: string
}

/** MOCK: 처음 들어온 사람에게 보여 줄 소속 */
export const DEMO_MEMBERSHIP: Membership = {
  kind: 'club',
  clubId: 'melodic',
  clubName: '멜로딕',
  role: 'manager',
  code: 'MELODIC26',
}

const KEY = 'bandy.lightui.membership'
const listeners = new Set<() => void>()

/** 가입을 거친 기기인지 — 로그인 세션이 있으면 거친 것입니다 */
const SESSION_KEY = 'bandy.lightui.user'

function read(): Membership | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === 'none') return null
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Membership>
      // kind 가 생기기 전에 저장된 기기 — 그때는 동아리밖에 없었습니다
      return { kind: 'club', ...saved } as Membership
    }
    // 가입은 했는데 동아리에 든 적이 없다 = 관객. 데모를 끼워 넣지 않습니다.
    if (localStorage.getItem(SESSION_KEY)) return null
  } catch {
    // 사생활 보호 모드처럼 저장소를 못 읽는 경우입니다. 여기서 데모를 내주면
    // **읽을 수 없다는 이유로 누구나 운영진이 됩니다.** 틀리더라도 관객 쪽으로
    // 틀리는 게 맞습니다 — 운영 화면은 돈과 남의 공연을 건드립니다.
    return null
  }
  return DEMO_MEMBERSHIP
}

let current: Membership | null = read()

export function getMembership() {
  return current
}

/**
 * 소속을 갈아 끼웁니다. 화면에는 바로 보이고, 서버에도 알립니다.
 *
 * 어떤 전환인지에 따라 서버에 보낼 말이 다릅니다.
 *   null 로        → 나가기 (부원 문서를 지웁니다)
 *   공연장으로     → 등록 (온보딩에서 적은 그 공연장이 곧 자기 것입니다)
 *   동아리로       → 아무것도 보내지 않습니다. 동아리 소속은 **승인**에서만
 *                    생기고, 그건 서버가 이미 만들었습니다. 여기서 보내면
 *                    누르는 것만으로 소속이 생기는 길이 하나 더 열립니다.
 */
export function setMembership(next: Membership | null) {
  const prev = current
  write(next)

  if (!hasAuthToken()) return

  const tell = async () => {
    try {
      if (!next && prev) {
        await callJoins('leave', { clubId: prev.clubId })
      } else if (next?.kind === 'venue' && prev?.clubId !== next.clubId) {
        const who = getSession()
        const data = await callJoins<{ membership: Membership }>('claim-venue', {
          clubName: next.clubName,
          userName: who?.nickname ?? '',
          userInitial: who?.initial ?? '',
        })
        // 서버가 정한 id 를 따릅니다 — 기기마다 다른 id 가 생기지 않게
        if (data.membership) write(data.membership)
      }
    } catch (e) {
      if (e instanceof NoServerError) return
      console.warn('[membership] 서버 반영 실패', e)
    }
  }
  void tell()
}

/* ───────────────────────── 서버 ───────────────────────── */

let hydrated = false

/** 서버의 부원 문서를 읽어 베껴 둔 것을 맞춥니다 */
export async function hydrateMembership() {
  if (hydrated || !hasAuthToken()) return
  hydrated = true
  try {
    const data = await callJoins<{ membership: Membership | null }>('membership')
    // 서버가 「없다」 고 하면 관객입니다. 기기에 남아 있던 소속은 지웁니다 —
    // 승인받지 않은 소속이 기기에만 남아 운영 화면을 열고 있던 자리입니다.
    write(data.membership ?? null)
  } catch (e) {
    // 서버가 안 붙었으면 베껴 둔 것으로 그대로 돕니다
    if (!(e instanceof NoServerError)) console.warn('[membership] 서버 조회 실패', e)
  }
}

/** 다시 물어봅니다 — 승인은 다른 사람의 기기에서 눌립니다 */
export async function refreshMembership() {
  hydrated = false
  await hydrateMembership()
}

function write(next: Membership | null) {
  current = next
  try {
    localStorage.setItem(KEY, next ? JSON.stringify(next) : 'none')
  } catch {
    /* 저장이 막혀도 이번 세션 동안은 동작합니다 */
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  void hydrateMembership()
  return () => {
    listeners.delete(fn)
  }
}

export function useMembership() {
  const m = useSyncExternalStore(subscribe, getMembership, getMembership)
  return {
    membership: m,
    /** 동아리에 들어 있는가 — 아니면 관객입니다 */
    inClub: m?.kind === 'club',
    /** 공연장으로 들어와 있는가 */
    isVenue: m?.kind === 'venue',
    /** 동아리 운영진인가. 공연장 운영자는 여기 들지 않습니다 */
    isManager: m?.kind === 'club' && m.role === 'manager',
    setMembership,
  }
}

/** 참여 코드 만들기 — 보고 불러 주기 쉬운 글자만 씁니다 (0/O, 1/I 제외) */
export function makeJoinCode(seed: string) {
  const letters = seed.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4) || 'BAND'
  const chars = '23456789ACDEFGHJKLMNPQRSTUVWXYZ'
  let tail = ''
  for (let i = 0; i < 4; i++) tail += chars[Math.floor(Math.random() * chars.length)]
  return `${letters}${tail}`
}

// 승인은 다른 사람의 기기에서 눌립니다. 탭으로 돌아올 때 다시 물어봅니다.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshMembership()
  })
}
