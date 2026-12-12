import { P } from '../paths.ts'

/**
 * 로그인하고 돌아갈 「동아리 찾기」 — 초대 링크에 실려 온 코드까지 같이.
 *
 * 초대 링크는 `/ui/start/club?code=…` 입니다. 로그인 안 된 사람이 누르면 먼저
 * 로그인(처음이면 가입)을 하고, 끝나면 **코드가 적힌 채로** 동아리 찾기가
 * 열려야 합니다. 카카오에 다녀오는 동안 주소가 사라지므로 떠나기 전에 적어
 * 둡니다. `returnTo` 는 `/ui/start…` 를 받지 않아서(가입 화면으로 되돌아가는
 * 고리를 막으려고) 따로 둡니다.
 *
 * 두 시간이 지난 것은 버립니다.
 */

const KEY = 'bandy.lightui.pendingPick'
const KEEP_MS = 2 * 60 * 60 * 1000

/** 우리 주소의 물음표 뒤만 받습니다 — 적어 둔 값으로 다른 곳에 보내지 않습니다 */
function safe(search: unknown): search is string {
  return (
    typeof search === 'string' &&
    search.startsWith('?') &&
    search.length <= 300 &&
    !/[\s<>"'\\]/.test(search)
  )
}

export function rememberPick(search: string) {
  if (!safe(search)) return
  try {
    localStorage.setItem(KEY, JSON.stringify({ search, at: Date.now() }))
  } catch {
    /* 저장이 막히면 로그인 뒤 코드를 다시 넣어야 합니다 */
  }
}

/** 적어 둔 자리를 보기만 합니다. 없으면 `null` */
export function peekPick(): string | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as { search?: unknown; at?: unknown }
    if (typeof saved.at !== 'number' || Date.now() - saved.at > KEEP_MS) return null
    return safe(saved.search) ? `${P.clubPick()}${saved.search}` : null
  } catch {
    return null
  }
}

/** 초대 코드가 실려 있는가 — 로그인 화면이 「초대를 받으셨습니다」 를 말할 때 봅니다 */
export function pickHasCode(): boolean {
  return /[?&]code=[^&]/.test(peekPick() ?? '')
}

export function forgetPick() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 못 지워도 두 시간 뒤에는 안 읽습니다 */
  }
}

/** 꺼내고 지웁니다 */
export function takePick(): string | null {
  const path = peekPick()
  forgetPick()
  return path
}
