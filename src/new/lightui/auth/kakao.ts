import { mockKakaoUser, type BandyUser } from '../../mocks/auth.ts'
import { saveAuthToken, clearAuthToken, callJoins } from './bandyApi.ts'

/**
 * 카카오 로그인.
 *
 * 흐름은 이렇습니다.
 *   1. `signInWithKakao()` → Kakao SDK 의 `Kakao.Auth.authorize()` 가 카카오 동의 화면으로 보냅니다
 *   2. 카카오가 `/ui/auth/kakao?code=…` 로 돌려보냅니다
 *   3. 그 화면이 `completeKakaoSignIn(code)` 로 코드를 우리 서버에 넘깁니다
 *   4. 서버(`/api/auth/kakao`)가 토큰을 받아 프로필만 돌려줍니다 — 액세스 토큰은 브라우저로 오지 않습니다
 *
 * 토큰 요청에는 REST API 키와 클라이언트 시크릿이 필요해서 브라우저만으로는 끝낼 수 없습니다.
 * 그래서 3~4번이 있습니다.
 *
 * `VITE_KAKAO_JS_KEY` 가 없으면 예전처럼 목으로 동작합니다 — 키를 넣기 전에도 화면이 돌아가게.
 */

/** 카카오 JavaScript SDK (2026.11 기준 최신) */
const SDK_SRC = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js'
const STATE_KEY = 'bandy.lightui.kakaoState'

interface KakaoSdk {
  init: (key: string) => void
  isInitialized: () => boolean
  Auth: { authorize: (o: { redirectUri: string; state?: string; scope?: string }) => void }
}
declare global {
  interface Window {
    Kakao?: KakaoSdk
  }
}

export function kakaoJsKey(): string | undefined {
  const key = import.meta.env.VITE_KAKAO_JS_KEY
  return typeof key === 'string' && key.length > 0 ? key : undefined
}

/** 카카오가 돌아올 주소 — 카카오 개발자 콘솔에 이 값 그대로 등록해야 합니다 */
export function kakaoRedirectUri() {
  return `${window.location.origin}/ui/auth/kakao`
}

/**
 * 스크립트가 **차단되면 onload 도 onerror 도 오지 않습니다.**
 *
 * 사내망·광고 차단기·인앱 브라우저에서 그렇습니다. 그러면 약속이 영원히
 * 끝나지 않고 버튼은 「카카오 연결 중…」 인 채로 멈춥니다 — 눌린 것도
 * 아니고 실패한 것도 아닌 상태라 사용자는 계속 누릅니다.
 *
 * 기다리다 포기하는 쪽이 낫습니다. 포기하면 S1Start 가 「이메일로 시작해
 * 보세요」 를 띄웁니다.
 */
const SDK_WAIT_MS = 8000

function loadSdk(): Promise<KakaoSdk> {
  if (window.Kakao) return Promise.resolve(window.Kakao)
  return new Promise((resolve, reject) => {
    let done = false
    const finish = (fn: () => void) => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      fn()
    }
    const timer = window.setTimeout(
      () => finish(() => reject(new Error('sdk_timeout'))),
      SDK_WAIT_MS,
    )

    const el = document.createElement('script')
    el.src = SDK_SRC
    el.crossOrigin = 'anonymous'
    el.onload = () =>
      finish(() =>
        window.Kakao ? resolve(window.Kakao) : reject(new Error('sdk_missing')),
      )
    el.onerror = () => finish(() => reject(new Error('sdk_load_failed')))
    document.head.appendChild(el)
  })
}

export type KakaoFailure = 'cancelled' | 'failed'

export class KakaoSignInError extends Error {
  code: KakaoFailure
  constructor(code: KakaoFailure, message: string) {
    super(message)
    this.name = 'KakaoSignInError'
    this.code = code
  }
}

const KEY = 'bandy.lightui.user'

/**
 * MOCK: 성공 말고 다른 길도 한 번은 타 볼 수 있게 열어 둔 스위치.
 * 주소에 `?kakao=cancel` 또는 `?kakao=fail` 을 붙이면 그 경로로 갑니다.
 */
function mockOutcome(): KakaoFailure | 'ok' {
  if (typeof window === 'undefined') return 'ok'
  const v = new URLSearchParams(window.location.search).get('kakao')
  if (v === 'cancel') return 'cancelled'
  if (v === 'fail') return 'failed'
  return 'ok'
}

/** 카카오가 이름을 안 줄 때 붙는 기본 닉네임 — 사람 이름이 아닙니다 */
export const KAKAO_DEFAULT_NAME = '밴디 사용자'

/**
 * 예매자 이름으로 쓸 값 — 실명이 먼저, 없으면 닉네임.
 *
 * 닉네임이 카카오 기본값(「밴디 사용자」)이면 비워 둡니다. 전에는 그대로
 * 예매 칸에 채워져서 운영진 명단에 「밴디 사용자 · 1매」 가 떴고, 입금자
 * 이름과도 맞출 수 없었습니다.
 */
export function bookingNameOf(user: BandyUser | null): string {
  const real = (user?.realName ?? '').trim()
  if (real) return real
  const nick = (user?.nickname ?? '').trim()
  return nick && nick !== KAKAO_DEFAULT_NAME ? nick : ''
}

/** 저장된 로그인 — 없으면 null */
export function getSession(): BandyUser | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as BandyUser) : null
  } catch {
    return null
  }
}

function write(user: BandyUser) {
  try {
    localStorage.setItem(KEY, JSON.stringify(user))
  } catch {
    /* 저장이 막혀도 이번 세션 동안은 동작합니다 */
  }
}

/**
 * 로그인한 뒤 부릅니다.
 *
 * **같은 사람이 다시 들어온 것이면 적어 둔 것을 덮지 않습니다.** 로그인은
 * 이름과 이메일만 알고 학교·학과는 모릅니다. 그대로 저장하면 이메일로 다시
 * 들어올 때마다 학교와 학과가 지워지고, 온보딩이 처음부터 다시 떴습니다.
 *
 * 다른 사람이면 통째로 갈아 끼웁니다 — 기기를 넘겨받은 사람에게 앞사람의
 * 학교가 남아 있으면 안 됩니다.
 */
export function saveSession(user: BandyUser) {
  const prev = getSession()
  if (!prev || prev.id !== user.id) return write(user)

  write({
    ...prev,
    ...user,
    // 로그인이 모르는 것들 — 빈 값으로 덮지 않습니다
    school: user.school || prev.school,
    department: user.department || prev.department,
    phone: user.phone ?? prev.phone,
    onboarded: user.onboarded ?? prev.onboarded,
  })
}

/**
 * 온보딩에서 적은 것을 그대로 씁니다.
 *
 * `saveSession` 과 달리 빈 값도 그대로 받습니다 — 학생이었다가 직장인으로
 * 고치면 학교가 비어야 하는데, 합치는 쪽은 옛 학교를 되살려 버립니다.
 */
export function saveProfile(user: BandyUser) {
  write(user)
}

/**
 * 로그아웃이 지우지 **않는** 것.
 *
 * 나머지는 전부 지웁니다. 이쪽이 중요합니다 — 반대로 「지울 목록」 을
 * 적어 두면 새 키가 생길 때마다 여기도 같이 고쳐야 하고, 빠뜨린 키는
 * 다음 사람에게 넘어갑니다. 실제로 그랬습니다: `signOut()` 이 로그인과
 * 쪽지만 지워서, 소속 · 부원 명단 · 들어온 신청 · 운영자 열쇠 · 입금
 * 계좌 · 정산 요청 · 내 표 · 찜 · 차단 목록 · 신고가 다 남았습니다.
 * 폰 하나를 둘이 쓰면 다음 사람이 앞사람의 운영 화면을 봤습니다.
 *
 * 남기는 둘은 **사람이 아니라 이 폰의 것**입니다.
 *   theme  밝게/어둡게. 로그아웃했다고 화면이 번쩍 바뀔 이유가 없습니다
 *   demo   적어 둔 값을 보여 주는 개발용 스위치. 개인정보가 아닙니다
 */
const KEEP_ON_SIGN_OUT = new Set(['bandy.lightui.theme', 'bandy.lightui.demo'])

/** 우리가 적는 키는 전부 이 앞머리를 씁니다 */
const OUR_PREFIX = 'bandy.lightui.'

function wipeStore(store: Storage) {
  const going: string[] = []
  for (let i = 0; i < store.length; i += 1) {
    const key = store.key(i)
    if (!key || !key.startsWith(OUR_PREFIX)) continue
    if (KEEP_ON_SIGN_OUT.has(key)) continue
    going.push(key)
  }
  // 지우면서 훑으면 번호가 밀려서 하나씩 건너뜁니다
  going.forEach((key) => store.removeItem(key))
}

/**
 * 로그아웃 — 이 기기에서 이 사람의 것을 전부 버립니다.
 *
 * 저장된 것을 지우는 것만으로는 모자랍니다. 화면을 그리는 모듈들이
 * 읽어 둔 값을 메모리에 들고 있어서(`myShows` · `membership` · `remember`
 * · 차단 목록), 로그아웃한 자리에서 화면만 옮기면 앞사람의 공연 목록이
 * 그대로 보입니다. 그래서 **주소를 통째로 다시 엽니다** — 로그아웃은
 * 한 번 하는 일이고, 그 한 번은 깨끗한 게 맞습니다.
 *
 * `where` 를 받는 이유: 여기서 `paths.ts` 를 불러오면 길이 돌아옵니다
 * (paths → mocks → …). 부르는 쪽이 어디로 갈지 적어 줍니다.
 */
export function signOut(where?: string) {
  try {
    wipeStore(localStorage)
  } catch {
    /* 사생활 보호 모드 등 */
  }
  try {
    wipeStore(sessionStorage)
  } catch {
    /* 무시 */
  }
  // 신원 쪽지도 같이 버립니다 — 로그아웃한 기기에 남아 있을 이유가 없습니다.
  // 위에서 이미 지워지지만, 쪽지를 들고 있는 자리가 하나가 아닐 수 있어 둡니다
  clearAuthToken()

  if (where && typeof window !== 'undefined') {
    // replace 입니다 — 뒤로 가기로 로그인한 화면에 돌아가지 못하게
    window.location.replace(where)
  }
}

/**
 * 「처음이시네요」 를 보여 줘야 하는 사용자인지.
 *
 * 학교·학과가 찼는지로 보면 안 됩니다. 직장인·그 외·공연장에게는 학교를
 * 묻지 않아서 그 칸이 영영 비고, 앱을 다시 열 때마다 온보딩이 처음부터
 * 다시 떴습니다 — 시뮬레이션에서 2,021명(40.4%)이 여기 걸렸습니다.
 */
export function needsOnboarding(user: BandyUser) {
  if (user.onboarded) return false
  // onboarded 가 생기기 전에 끝낸 기기 — 학교·학과가 차 있으면 끝낸 것으로 봅니다
  return !(user.school && user.department)
}

/**
 * 카카오로 로그인합니다.
 *
 * 키가 있으면 카카오 동의 화면으로 **이동**하므로 이 함수는 끝나지 않습니다.
 * 키가 없으면 예전처럼 목 사용자를 돌려줍니다.
 */
export async function signInWithKakao(): Promise<BandyUser> {
  const key = kakaoJsKey()
  if (key) {
    let Kakao: KakaoSdk
    try {
      Kakao = await loadSdk()
    } catch {
      // 차단·시간 초과 — 어느 쪽이든 사용자가 할 수 있는 일은 같습니다
      throw new KakaoSignInError(
        'failed',
        '카카오가 열리지 않습니다. 이메일로 시작해 보세요.',
      )
    }
    if (!Kakao.isInitialized()) Kakao.init(key)

    // 돌아왔을 때 우리가 보낸 요청이 맞는지 확인할 값
    const state = Math.random().toString(36).slice(2)
    try {
      sessionStorage.setItem(STATE_KEY, state)
    } catch {
      /* 저장이 막히면 state 검사만 건너뜁니다 */
    }

    Kakao.Auth.authorize({ redirectUri: kakaoRedirectUri(), state })
    // 여기서 페이지가 카카오로 넘어갑니다
    return new Promise<BandyUser>(() => {})
  }

  // MOCK: 키가 없을 때만 — 잠깐 기다렸다가 결과를 돌려줍니다
  await new Promise((r) => setTimeout(r, 600))

  const outcome = mockOutcome()
  if (outcome === 'cancelled') {
    throw new KakaoSignInError('cancelled', '카카오 로그인을 취소했습니다.')
  }
  if (outcome === 'failed') {
    throw new KakaoSignInError('failed', '카카오 로그인이 안 됐습니다. 잠시 뒤에 다시 눌러 주세요.')
  }

  // MOCK: 실제로는 카카오 프로필 + Firebase 커스텀 토큰으로 만든 사용자
  const saved = getSession()
  const user = saved ?? { ...mockKakaoUser }
  saveSession(user)

  /*
    서버에 적어 둔 이름이 있으면 그걸 씁니다.

    카카오가 주는 이름은 동의 범위에 따라 비거나 「밴디 사용자」 가 됩니다.
    그대로 두면 사람이 고쳐 적은 이름이 로그인 한 번에 날아갑니다.

    기다리지 않습니다 — 서버가 느리거나 없어도 로그인은 끝나야 합니다.
    읽어 오면 그때 기기 쪽 값을 덮고, 화면은 다음 그리기에서 따라옵니다.
  */
  void pullProfile().catch(() => {})

  return user
}

/**
 * 카카오에서 돌아온 뒤 — 인가 코드를 서버에 넘겨 프로필을 받습니다.
 * 성공하면 저장까지 하고 사용자를 돌려줍니다.
 */
export async function completeKakaoSignIn(code: string, state?: string | null): Promise<BandyUser> {
  let expected: string | null = null
  try {
    expected = sessionStorage.getItem(STATE_KEY)
    sessionStorage.removeItem(STATE_KEY)
  } catch {
    /* 저장이 막혀 있었다면 검사를 건너뜁니다 */
  }
  if (expected && state && expected !== state) {
    throw new KakaoSignInError('failed', '로그인이 중간에 끊겼습니다. 처음부터 다시 눌러 주세요.')
  }

  let res: Response
  try {
    res = await fetch('/api/auth/kakao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, redirectUri: kakaoRedirectUri() }),
    })
  } catch {
    throw new KakaoSignInError('failed', '서버에 연결하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.')
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) {
    if (data.error === 'kakao_not_configured') {
      throw new KakaoSignInError('failed', '서버에 카카오 키가 아직 없습니다.')
    }
    throw new KakaoSignInError('failed', '카카오 로그인이 안 됐습니다. 잠시 뒤에 다시 눌러 주세요.')
  }

  // 서버가 서명해 준 신원 쪽지. 이게 있어야 가입 신청이 서버에 쌓입니다
  // (없으면 기기 안에서만 돕니다 — bandyApi.ts).
  saveAuthToken(data.token)

  /*
    서버가 돌려준 줄을 먼저 믿습니다. 기기에 남은 것은 거들 뿐입니다.

    학교·학과를 **기기에서만** 읽고 있었습니다. 로그아웃하면 그게
    지워지니 다시 들어왔을 때 빈 칸이었고, `onboarded` 는 아예 안
    읽었습니다. 그래서 가입을 끝낸 사람이 로그아웃하고 카카오로 다시
    들어오면 「처음이시네요, 어디서 오셨어요?」 가 또 떴습니다. 적어 둔
    학교·학과가 서버에 멀쩡히 있는데도요.
  */
  const saved = getSession()
  const s = data.user
  const user: BandyUser = {
    id: s.id,
    provider: 'kakao',
    nickname: s.nickname,
    realName: s.realName ?? saved?.realName ?? '',
    school: s.school ?? saved?.school ?? '',
    department: s.department ?? saved?.department ?? '',
    onboarded: s.onboarded ?? saved?.onboarded ?? false,
    email: s.email ?? saved?.email ?? '',
    emailVerifiedAt: s.emailVerifiedAt ?? saved?.emailVerifiedAt ?? null,
    phoneVerifiedAt: s.phoneVerifiedAt ?? saved?.phoneVerifiedAt ?? null,
    phone: s.phone ?? saved?.phone ?? '',
    birthDate: s.birthDate || saved?.birthDate || '',
    who: s.who || saved?.who || '',
    initial: (s.nickname || '').slice(0, 1),
    // 서버는 처음부터 사진 주소를 돌려주고 있었는데 여기서 버리고 있었습니다.
    profileImage: s.profileImage ?? null,
    role: saved?.role ?? 'member',
  }
  saveSession(user)
  return user
}

/* ─────────────────── 서버에 남는 내 프로필 ─────────────────── */

/**
 * 프로필이 기기 안에만 있던 문제.
 *
 * 이름·학교·학과가 localStorage 에만 있었습니다. 브라우저 기록을 지우거나
 * 다른 기기로 가면 통째로 사라졌고, 카카오가 닉네임 동의를 안 받은 계정은
 * 로그인할 때마다 「밴디 사용자」 로 떨어졌습니다 — 고쳐 적어도 다음
 * 로그인에 또 「밴디 사용자」 였습니다.
 *
 * 이제 `users` 모음에 한 줄을 둡니다. 문서 이름이 로그인 id 라, 같은
 * 계정이면 어느 기기에서 들어와도 같은 줄을 봅니다.
 *
 * 서버가 없거나 닿지 않아도 **앱은 그대로 돕니다.** 저장이 안 될 뿐,
 * 기기 안의 값으로 예전처럼 움직입니다 — 로그인 길을 서버에 묶지 않습니다.
 */

interface ServerUser {
  nickname?: string
  realName?: string
  who?: string
  school?: string
  department?: string
  email?: string
  emailVerifiedAt?: string | null
  phoneVerifiedAt?: string | null
  phone?: string
  birthDate?: string
  profileImage?: string
  onboarded?: boolean
}

/** 보내는 중인 저장 — 끝나기 전에 읽으면 방금 적은 값을 옛 값으로 덮습니다 */
let saving: Promise<unknown> = Promise.resolve()
let synced = false
/** 이번에 앱을 연 뒤로 서버의 내 정보를 한 번이라도 읽었는지 */
export const profileSynced = () => synced

/** 서버에 적어 둔 내 프로필을 기기 쪽에 덮습니다. 못 읽으면 아무것도 안 합니다. */
export async function pullProfile(): Promise<BandyUser | null> {
  await saving
  const here = getSession()
  if (!here) return null

  let saved: ServerUser | null = null
  try {
    const out = await callJoins<{ user: ServerUser | null }>('me')
    saved = out.user
    synced = true
  } catch {
    // 서버가 없거나 쪽지가 만기 — 기기 안의 값으로 그대로 돕니다
    return here
  }
  if (!saved) return here

  /*
    서버에 적힌 것이 이깁니다. 그게 사람이 직접 고쳐 적은 값이고,
    로그인이 들고 오는 이름은 카카오 동의 범위에 따라 비거나
    「밴디 사용자」 가 되기 때문입니다.

    다만 서버 칸이 비어 있으면 기기 값을 지키지 않고 덮으면 안 됩니다 —
    아직 한 번도 저장한 적 없는 계정이 그렇습니다.
  */
  const merged: BandyUser = {
    ...here,
    nickname: saved.nickname || here.nickname,
    realName: saved.realName || here.realName,
    school: saved.school ?? here.school,
    department: saved.department ?? here.department,
    onboarded: saved.onboarded ?? here.onboarded,
    email: saved.email || here.email,
    emailVerifiedAt: saved.emailVerifiedAt ?? null,
    phoneVerifiedAt: saved.phoneVerifiedAt ?? null,
    phone: saved.phone || here.phone,
    birthDate: saved.birthDate || here.birthDate,
    who: saved.who || here.who,
    // 사람이 올린 사진이 있으면 그것 — 없을 때만 카카오가 준 것으로 둡니다
    profileImage: saved.profileImage || here.profileImage,
  }
  merged.initial = (merged.nickname || '·').slice(0, 1)
  write(merged)
  return merged
}

/**
 * 온보딩이나 프로필 고치기에서 적은 것을 서버에 올립니다.
 *
 * 서버에 저장됐으면 true. 가입 정보처럼 안 남으면 다시 묻게 되는 자리는
 * 기다렸다가 봅니다. 나머지는 기다리지 않아도 됩니다.
 */
export function pushProfile(user: {
  nickname?: string
  realName?: string
  who?: string | null
  school?: string
  department?: string
  email?: string
  phone?: string
  birthDate?: string
  profileImage?: string
  agreed?: boolean
  onboarded?: boolean
}): Promise<boolean> {
  const body: Record<string, unknown> = {}
  if (user.nickname !== undefined) body.nickname = user.nickname
  if (user.realName !== undefined) body.realName = user.realName
  if (user.who !== undefined && user.who !== null) body.who = user.who
  if (user.school !== undefined) body.school = user.school
  if (user.department !== undefined) body.department = user.department
  if (user.onboarded !== undefined) body.onboarded = user.onboarded
  if (user.email !== undefined) body.email = user.email
  if (user.phone !== undefined) body.phone = user.phone
  if (user.birthDate) body.birthDate = user.birthDate
  if (user.profileImage !== undefined) body.profileImage = user.profileImage
  if (user.agreed) body.agreed = true

  const sent = callJoins('me-save', body).then(
    () => true,
    () => false,
  )
  saving = sent
  return sent
}
