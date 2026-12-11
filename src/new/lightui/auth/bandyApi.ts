/**
 * 서버에 말을 걸 때 쓰는 자리 — 신원 쪽지와 `/api/club-joins` 호출.
 *
 * 로그인할 때 서버가 서명해 준 쪽지(`token`)를 들고 있다가 `Authorization`
 * 머리에 붙여 보냅니다. 「나는 누구다」 를 몸통에 적으면 남의 id 를 적어
 * 자기 신청을 자기가 승인할 수 있습니다 (server/lib/sessionToken.js).
 *
 * 쪽지가 없는 때가 셋입니다 — 아직 로그인하지 않았을 때, 서버에
 * `SESSION_TOKEN_SECRET` 이 없을 때, 쪽지가 생기기 전에 로그인해 둔 기기일
 * 때. 그 세 경우에는 `NoServerError` 를 내고, 부르는 쪽이 예전처럼 기기
 * 안에서만 돕니다. 화면은 끊기지 않고, 대신 다른 기기에서는 안 보입니다.
 */

const TOKEN_KEY = 'bandy.lightui.token'

/** 서버가 안 붙어 있을 때 — 부르는 쪽이 기기 안 저장으로 물러납니다 */
export class NoServerError extends Error {
  constructor() {
    super('no_server')
    this.name = 'NoServerError'
  }
}

/** 서버가 거절했을 때 — 까닭이 `code` 에 있습니다 */
export class JoinApiError extends Error {
  code: string
  /** 서버가 같이 보낸 것 — 이름이 잡혀 있을 때 그 동아리 같은 것 */
  detail: unknown
  constructor(code: string, detail?: unknown) {
    super(code)
    this.name = 'JoinApiError'
    this.code = code
    this.detail = detail
  }
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY) || null
  } catch {
    return null
  }
}

/** 로그인 응답에 `token` 이 있을 때만 저장합니다 — 없으면 그대로 둡니다 */
export function saveAuthToken(token: unknown) {
  if (typeof token !== 'string' || !token) return
  try {
    localStorage.setItem(TOKEN_KEY, token)
  } catch {
    /* 저장이 막히면 이번 탭에서만 서버가 안 붙은 것처럼 돕니다 */
  }
}

export function clearAuthToken() {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* 무시 */
  }
}

/** 서버에 물어볼 수 있는 상태인지 — 쪽지가 있어야 합니다 */
export function hasAuthToken(): boolean {
  return Boolean(getAuthToken())
}

interface ApiShape {
  ok?: boolean
  error?: string
  [key: string]: unknown
}

/**
 * `/api/club-joins` 를 부릅니다.
 *
 * `token` 을 따로 주면 그걸 씁니다 — 운영자 쪽지로 생성 신청을 확인하는
 * 자리(`admin-*`)에서만 그렇습니다. 보통은 로그인 쪽지를 씁니다.
 */
/**
 * 공연 쪽 길. `/api/club-joins` 와 같은 모양이고 주소만 다릅니다.
 *
 * 한 함수로 합치려다 두었습니다. 합치면 호출할 때마다 어느 주소인지
 * 적어야 하고, 적는 걸 빠뜨리면 엉뚱한 곳으로 갑니다.
 */
export async function callEvents<T extends ApiShape>(
  action: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const token = getAuthToken()

  let res: Response
  try {
    res = await fetch('/api/club-events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action, ...body }),
    })
  } catch {
    throw new NoServerError()
  }

  // API 가 아예 없으면 SPA 폴백이 HTML 을 돌려주고, JSON 파싱이 터집니다
  const text = await res.text()
  let data: ApiShape
  try {
    data = JSON.parse(text) as ApiShape
  } catch {
    throw new NoServerError()
  }

  if (!res.ok || !data.ok) {
    const code = String(data.error ?? 'server_error')
    if (code === 'server_not_configured') throw new NoServerError()
    throw new JoinApiError(code, data.detail ?? null)
  }
  return data as T
}

/**
 * 교류 쪽 길 (`/api/club-connections`).
 *
 * 공연 쪽과 모양이 같고 주소만 다릅니다. 신원은 로그인 쪽지로 봅니다 —
 * 서버가 그 쪽지의 uid 로 「이 동아리 운영진인가」 를 확인합니다.
 */
export async function callConnections<T extends ApiShape>(
  action: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const token = getAuthToken()
  if (!token) throw new NoServerError()

  let res: Response
  try {
    res = await fetch('/api/club-connections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...body }),
    })
  } catch {
    throw new NoServerError()
  }

  // API 가 아예 없으면 SPA 폴백이 HTML 을 돌려주고, JSON 파싱이 터집니다
  const text = await res.text()
  let data: ApiShape
  try {
    data = JSON.parse(text) as ApiShape
  } catch {
    throw new NoServerError()
  }

  if (!res.ok || !data.ok) {
    const code = String(data.error ?? 'server_error')
    if (code === 'server_not_configured') throw new NoServerError()
    throw new JoinApiError(code, data.detail ?? null)
  }
  return data as T
}

export async function callJoins<T extends ApiShape>(
  action: string,
  body: Record<string, unknown> = {},
  options: { token?: string | null } = {},
): Promise<T> {
  const token = options.token ?? getAuthToken()
  if (!token) throw new NoServerError()

  let res: Response
  try {
    res = await fetch('/api/club-joins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...body }),
    })
  } catch {
    // 네트워크가 끊겼거나 로컬에서 API 를 안 띄웠습니다
    throw new NoServerError()
  }

  // API 가 아예 없으면 SPA 폴백이 HTML 을 돌려주고, JSON 파싱이 터집니다
  const text = await res.text()
  let data: ApiShape
  try {
    data = JSON.parse(text) as ApiShape
  } catch {
    throw new NoServerError()
  }

  if (!res.ok || !data.ok) {
    const code = String(data.error ?? 'server_error')
    // 서버에 Firebase 키가 없는 환경 — 붙지 않은 것과 같습니다
    if (code === 'server_not_configured') throw new NoServerError()
    // 쪽지가 만기됐거나 비밀값이 바뀌었습니다. 들고 있어도 쓸 데가 없습니다.
    if (code === 'unauthorized') {
      // 따로 받은 쪽지는 지우지 않습니다 — 내 로그인 쪽지가 아닙니다
      if (!options.token) clearAuthToken()
      throw new NoServerError()
    }
    throw new JoinApiError(code, data.club ?? data.detail ?? null)
  }

  return data as T
}
