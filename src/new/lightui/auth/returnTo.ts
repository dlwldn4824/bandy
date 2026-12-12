/**
 * 로그인하고 돌아갈 자리.
 *
 * 공유받은 공연 주소를 로그인 안 된 창에서 열면 로그인 화면을 먼저 봅니다.
 * 로그인을 마치면 홈이 아니라 **열려던 그 공연**이 나와야 합니다. 카카오에
 * 다녀오는 동안에는 주소가 사라지므로(`/ui/auth/kakao?code=…` 로만 돌아옵니다)
 * 떠나기 전에 적어 둡니다.
 *
 * 30분이 지난 것은 버립니다. 며칠 전에 열다 만 공연이 다음 로그인 때
 * 갑자기 뜨면 안 됩니다.
 */

const KEY = 'bandy.lightui.returnTo'
const KEEP_MS = 30 * 60 * 1000

/** 우리 앱 안의 길만 받습니다 — 적어 둔 값으로 밖으로 내보내지 않습니다 */
function safe(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    path.startsWith('/ui/') &&
    !path.startsWith('/ui/start') &&
    !path.startsWith('/ui/auth') &&
    !path.includes('//') &&
    !path.includes('\\') &&
    path.length <= 500
  )
}

export function rememberReturn(path: string) {
  if (!safe(path)) return
  try {
    localStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }))
  } catch {
    /* 저장이 막히면 로그인 뒤 홈으로 갑니다 */
  }
}

/** 적어 둔 자리를 보기만 합니다 */
export function peekReturn(): string | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as { path?: unknown; at?: unknown }
    if (typeof saved.at !== 'number' || Date.now() - saved.at > KEEP_MS) return null
    return safe(saved.path) ? saved.path : null
  } catch {
    return null
  }
}

/** 적어 둔 자리를 꺼내고 지웁니다. 없으면 `null` */
export function takeReturn(): string | null {
  const path = peekReturn()
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 못 지워도 30분 뒤에는 안 읽습니다 */
  }
  return path
}

/**
 * 들어온 주소를 적어 둡니다. 앱이 뜰 때 한 번 부릅니다.
 *
 * 동아리 페이지처럼 로그인 없이 열리는 화면은 `SignedInOnly` 를 거치지 않아
 * 적히는 것이 없었습니다. 공유받은 동아리 주소로 들어와 로그인하면 홈이
 * 나왔습니다. 로그인 안 된 창이 처음 연 주소를 적어 두면 로그인 뒤 그 자리로
 * 돌아갑니다. 로그인돼 있으면 적지 않습니다.
 */
export function rememberEntry(signedIn: boolean) {
  if (signedIn) return
  try {
    rememberReturn(`${window.location.pathname}${window.location.search}`)
  } catch {
    /* 주소를 못 읽으면 로그인 뒤 홈으로 갑니다 */
  }
}
