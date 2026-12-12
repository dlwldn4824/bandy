import { useSyncExternalStore } from 'react'
import { callJoins, hasAuthToken, NoServerError } from './bandyApi.ts'
import { DEMO } from '../demo.ts'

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
 * 소속은 동아리 하나뿐입니다.
 *
 * 한동안 「공연장」 이라는 소속이 하나 더 있었습니다. 공연장은 사람의
 * 종류가 아니라 공연이 열리는 **장소**인데 그걸 사람 쪽에 둔 탓에, 들어갈
 * 길도 둘로 갈리고 게이트도 둘이 됐습니다. 지금은 사람이 셋입니다 —
 * 아무 데도 안 든 **관객**, 동아리 **부원**, 동아리 **운영진**. 권한은
 * `ClubRole` 하나로 읽습니다.
 *
 * 공연의 장소 이름(`venueName`)은 그대로입니다. 없앤 것은 **공연장이라는
 * 사람 종류**이지 장소 정보가 아닙니다.
 */
export interface Membership {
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

/** 적어 둔 소속 — 데모에서만 씁니다 (`lightui/demo.ts`) */
export const DEMO_MEMBERSHIP: Membership = {
  clubId: 'melodic',
  clubName: '멜로딕',
  role: 'manager',
  code: 'MELODIC26',
}

const KEY = 'bandy.lightui.membership'
/**
 * 지금 보고 있는 동아리.
 *
 * 한 사람이 동아리를 여럿 운영할 수 있습니다 — 학교 동아리와 직장인
 * 밴드처럼. 어느 쪽을 보고 있는지는 기기에 남습니다.
 */
const ACTIVE_KEY = 'bandy.lightui.activeClub'
const ALL_KEY = 'bandy.lightui.memberships'
const listeners = new Set<() => void>()

/** 가입을 거친 기기인지 — 로그인 세션이 있으면 거친 것입니다 */
const SESSION_KEY = 'bandy.lightui.user'

/**
 * 로그인한 사람이 있는가.
 *
 * 소속을 읽기 전에 이것부터 봅니다. 안 보고 있었습니다 — 기기에 적어 둔
 * 소속만 읽어서, **로그인하지 않은 사람에게 노을·멜로딕 운영진 화면이
 * 열렸습니다.** 쪽지가 지워졌거나 만료됐거나, 폰을 넘겨받았거나, 그냥
 * 로그인 없이 둘러보는 중인데도요.
 *
 * 서버는 쪽지의 uid 로 보니 실제로 남의 공연을 건드리지는 못합니다.
 * 그래도 보이면 안 됩니다. 운영 화면에는 부원 연락처와 예매자 명단이
 * 있고, 보이는 것만으로도 새어 나갑니다.
 *
 * 데모는 예외입니다 — `?demo=1` 은 보여 주려고 일부러 켜는 스위치입니다.
 */
function signedIn(): boolean {
  try {
    return Boolean(localStorage.getItem(SESSION_KEY))
  } catch {
    // 저장소를 못 읽으면 관객 쪽으로 틉니다. 운영 화면은 돈과 남의
    // 공연을 건드립니다 — 틀리더라도 덜 보여 주는 쪽이 맞습니다.
    return false
  }
}

/**
 * 공연장으로 들어와 있던 줄은 소속으로 치지 않습니다.
 *
 * 공연장이라는 사람 종류를 없애기 전에 그렇게 저장된 기기와 서버 줄이
 * 남아 있을 수 있습니다. 그 줄에는 `role: 'manager'` 가 적혀 있어서, 칸만
 * 떼고 그대로 읽으면 **공연장이던 사람이 말없이 어느 동아리의 운영진이
 * 됩니다.** 그래서 읽는 자리에서 걸러 냅니다 — 그 사람은 관객으로 돌아가고,
 * 서버에 적힌 줄은 지우지 않고 그대로 둡니다.
 */
function asClub(row: unknown): Membership | null {
  if (!row || typeof row !== 'object') return null
  const r = row as Partial<Membership> & { kind?: string }
  if (r.kind === 'venue') return null
  if (!r.clubId) return null
  const { kind: _kind, ...rest } = r
  void _kind
  return rest as Membership
}

function read(): Membership | null {
  if (!signedIn()) return DEMO ? DEMO_MEMBERSHIP : null
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === 'none') return null
    if (raw) {
      const saved = JSON.parse(raw) as unknown
      return asClub(saved)
    }
    // 가입은 했는데 동아리에 든 적이 없다 = 관객. 데모를 끼워 넣지 않습니다.
    if (localStorage.getItem(SESSION_KEY)) return null
  } catch {
    // 사생활 보호 모드처럼 저장소를 못 읽는 경우입니다. 여기서 데모를 내주면
    // **읽을 수 없다는 이유로 누구나 운영진이 됩니다.** 틀리더라도 관객 쪽으로
    // 틀리는 게 맞습니다 — 운영 화면은 돈과 남의 공연을 건드립니다.
    return null
  }
  return DEMO ? DEMO_MEMBERSHIP : null
}

let current: Membership | null = read()

/** 내가 들어 있는 모든 동아리 — 서버가 참입니다 */
let all: Membership[] = readAll()

function readAll(): Membership[] {
  // 로그인하지 않았으면 들어 있는 동아리도 없습니다 — read() 와 같은 이유
  if (!signedIn()) return current ? [current] : []
  try {
    const raw = localStorage.getItem(ALL_KEY)
    // 여기도 걸러 냅니다. 안 걸렀더니 「내 권한」 은 「동아리에 속해 있지
    // 않아요」 인데 바로 위 「내 동아리」 에는 공연장이 운영진으로 떴습니다.
    if (raw) {
      return (JSON.parse(raw) as unknown[]).map(asClub).filter((m): m is Membership => m !== null)
    }
  } catch {
    /* 못 읽으면 서버에서 다시 받습니다 */
  }
  return current ? [current] : []
}

export function getMemberships() {
  return all
}

/**
 * 보고 있는 동아리를 바꿉니다.
 *
 * 나가는 것도 드는 것도 아닙니다 — 들어 있는 것 중에 어느 쪽을 볼지만
 * 고릅니다. 그래서 서버에 아무 말도 하지 않습니다.
 */
export function switchMembership(clubId: string) {
  const found = all.find((m) => m.clubId === clubId)
  if (!found || found.clubId === current?.clubId) return
  try {
    localStorage.setItem(ACTIVE_KEY, clubId)
  } catch {
    /* 저장이 막혀도 이번 세션 동안은 바뀝니다 */
  }
  write(found)
}

export function getMembership() {
  return current
}

/**
 * 소속을 갈아 끼웁니다. 화면에는 바로 보이고, 서버에도 알립니다.
 *
 * 어떤 전환인지에 따라 서버에 보낼 말이 다릅니다.
 *   null 로        → 나가기 (부원 문서를 지웁니다)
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
        // 나간 동아리가 바꾸는 자리에 남아 있으면, 눌러서 돌아가집니다
        all = all.filter((m) => m.clubId !== prev.clubId)
        write(all[0] ?? null)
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
    const data = await callJoins<{
      membership: Membership | null
      memberships?: Membership[]
    }>('membership')

    // 공연장으로 들어와 있던 줄은 걸러 냅니다 — `asClub` 을 보세요
    const served = data.memberships ?? (data.membership ? [data.membership] : [])
    all = served.map(asClub).filter((m): m is Membership => m !== null)
    try {
      localStorage.setItem(ALL_KEY, JSON.stringify(all))
    } catch {
      /* 저장이 막혀도 이번 세션 동안은 동작합니다 */
    }

    // 보던 동아리가 아직 내 것이면 그대로 둡니다 — 탭을 돌아올 때마다
    // 첫 번째로 튕기면 두 번째 동아리는 볼 수가 없습니다.
    let asked: string | null = null
    try {
      asked = localStorage.getItem(ACTIVE_KEY)
    } catch {
      /* 못 읽으면 기본값으로 */
    }
    const active = all.find((m) => m.clubId === asked) ?? all[0] ?? null

    // 서버가 「없다」 고 하면 관객입니다. 기기에 남아 있던 소속은 지웁니다 —
    // 승인받지 않은 소속이 기기에만 남아 운영 화면을 열고 있던 자리입니다.
    write(active)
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

  // 방금 만든 동아리는 아직 목록에 없습니다. 넣어 두지 않으면 바꾸는
  // 자리에 안 떠서, 두 번째로 등록한 동아리로 돌아갈 길이 없습니다.
  if (next) {
    const i = all.findIndex((m) => m.clubId === next.clubId)
    all = i === -1 ? [...all, next] : all.map((m, k) => (k === i ? next : m))
  }

  try {
    localStorage.setItem(KEY, next ? JSON.stringify(next) : 'none')
    localStorage.setItem(ALL_KEY, JSON.stringify(all))
    if (next) localStorage.setItem(ACTIVE_KEY, next.clubId)
    else localStorage.removeItem(ACTIVE_KEY)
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
  const list = useSyncExternalStore(subscribe, getMemberships, getMemberships)
  return {
    membership: m,
    /** 내가 들어 있는 모든 동아리 — 둘 이상이면 화면에 바꾸는 자리를 둡니다 */
    memberships: list,
    switchMembership,
    /** 동아리에 들어 있는가 — 아니면 관객입니다 */
    inClub: m !== null,
    /** 동아리 운영진인가 */
    isManager: m?.role === 'manager',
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
