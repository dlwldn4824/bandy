import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useNavigate } from 'react-router-dom'
import { getSession, needsOnboarding, profileSynced, pullProfile } from './auth/kakao.ts'
import { hasAuthToken } from './auth/bandyApi.ts'
import { rememberReturn } from './auth/returnTo.ts'
import { P } from './paths.ts'
import { looksLikeNickname, looksLikeRealName, looksLikeRealPhone } from './tickets/reservations.ts'
import type { BandyUser } from '../mocks/auth.ts'
import { birthDateProblem } from './birthDate.ts'

/** 가입 칸이 선택이던 때(~2026-12-17) 들어온 사람 — 빠진 칸이 있으면 다시 받습니다 */
export function profileMissing(u: BandyUser) {
  return (
    needsOnboarding(u) ||
    !looksLikeNickname(u.nickname) ||
    !looksLikeRealName(u.realName || '') ||
    !looksLikeRealPhone(String(u.phone || '')) ||
    !!birthDateProblem(u.birthDate || '')
  )
}

/**
 * 사용 기록 — 어느 화면을 열고, 무엇을 누르고, 어디서 막히는지.
 *
 * 서버 길(`/api/analytics` 의 track)은 예전부터 있었는데 새 앱이 안 쓰고
 * 있었습니다. 모아서 묶음으로 보냅니다. 실명 · 전화번호 · 이메일은 넣지
 * 않습니다 — 누른 버튼의 글자와 화면 주소만 남깁니다.
 * 보는 곳은 이 컴퓨터의 `npm run dashboard` 입니다.
 */

const KEY_CLIENT = 'bandy.lightui.cid'
const KEY_SESSION = 'bandy.lightui.sid'
const BATCH = 20
const FLUSH_MS = 10_000

type Props = Record<string, string | number | boolean | string[]>
let queue: Record<string, unknown>[] = []
let timer: ReturnType<typeof setTimeout> | null = null

function idIn(store: Storage, key: string) {
  try {
    let id = store.getItem(key)
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36)
      store.setItem(key, id)
    }
    return id
  } catch {
    return 'none'
  }
}

function deviceType() {
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'mobile' : 'desktop'
  // 홈 화면에 깔아서 연 것인지 — 설치 안내가 먹혔는지 봅니다
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone
  return installed ? `${mobile}-app` : mobile
}

function flush() {
  if (timer) clearTimeout(timer)
  timer = null
  if (queue.length === 0) return
  const events = queue.slice(0, BATCH)
  queue = queue.slice(BATCH)
  void fetch('/api/analytics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'track', events }),
    keepalive: true,
  }).catch(() => {})
  if (queue.length) flush()
}

export function track(eventName: string, properties?: Props) {
  if (typeof window === 'undefined') return
  queue.push({
    eventName,
    clientId: idIn(localStorage, KEY_CLIENT),
    sessionId: idIn(sessionStorage, KEY_SESSION),
    userId: getSession()?.id ?? '',
    pagePath: location.pathname,
    deviceType: deviceType(),
    // 옛 앱 기록과 같은 모음에 쌓입니다 — 대시보드가 이 표시로 새 앱 것만 셉니다
    userRole: 'lightui',
    createdAtClient: Date.now(),
    ...(properties ? { properties } : {}),
  })
  if (queue.length >= BATCH) flush()
  else if (!timer) timer = setTimeout(flush, FLUSH_MS)
}

/**
 * 로그인해 둔 사람이 앱을 열 때도 빠진 가입 정보를 받습니다.
 * 전에는 로그인하는 순간에만 봐서, 가입 칸이 선택이던 때 들어온 사람은
 * 실명 · 번호 없이 계속 썼습니다. 서버 값을 한 번 받아 온 뒤에 봅니다.
 */
export function useProfileGate() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    if (!pathname.startsWith('/ui') || /^\/ui\/(start|auth|legal)/.test(pathname) || !hasAuthToken()) return
    const check = () => {
      const me = getSession()
      if (!me || !profileMissing(me)) return
      rememberReturn(pathname + search)
      navigate(P.onboarding(), { replace: true })
    }
    if (profileSynced()) return check()
    void pullProfile()
      .catch(() => null)
      .then(() => {
        // 서버 값을 못 읽었으면 묻지 않습니다 — 이미 적은 사람에게 또 묻게 됩니다
        if (profileSynced()) check()
      })
  }, [pathname, search, navigate])
}

let wired = false
/** 앱 맨 위에서 한 번 — 화면 이동, 누른 버튼, 오류를 저절로 적습니다 */
export function useAnalytics() {
  const { pathname } = useLocation()
  useEffect(() => {
    track('page_view')
  }, [pathname])

  useEffect(() => {
    if (wired) return
    wired = true
    document.addEventListener(
      'click',
      (e) => {
        const el = (e.target as Element | null)?.closest?.('button, a, [role="button"], summary')
        if (!el) return
        const label = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)
        // 입력 칸 안의 글자는 개인정보일 수 있어 읽지 않습니다 — 버튼 글자만
        track('click', { label: label || el.tagName.toLowerCase() })
      },
      true,
    )
    window.addEventListener('error', (e) => track('js_error', { message: String(e.message).slice(0, 120) }))
    window.addEventListener('unhandledrejection', (e) =>
      track('js_error', { message: String((e.reason as Error)?.message ?? e.reason).slice(0, 120) }),
    )
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush()
    })
  }, [])
}
