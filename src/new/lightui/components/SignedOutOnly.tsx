import { ReactNode, useEffect } from 'react'
import { useNavigate, useNavigationType } from 'react-router-dom'
import { hasAuthToken } from '../auth/bandyApi.ts'
import { getSession, needsOnboarding } from '../auth/kakao.ts'
import { P } from '../paths.ts'

/**
 * 로그인 화면을 감쌉니다 — 로그인을 마친 사람이 **뒤로가기로** 오면 한 걸음 더 지나칩니다.
 *
 * 버튼을 눌러 들어온 것(다시 로그인하기)은 막지 않습니다.
 */
const SignedOutOnly = ({ children }: { children: ReactNode }) => {
  const navigate = useNavigate()
  const cameBack = useNavigationType() === 'POP'
  const me = getSession()
  const pass = cameBack && hasAuthToken() && me !== null && !needsOnboarding(me)

  useEffect(() => {
    if (!pass) return
    // 첫 화면이 로그인이었으면 더 돌아갈 데가 없습니다
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
    else navigate(P.home, { replace: true })
  }, [pass, navigate])

  useEffect(() => {
    // 카카오 화면에서 뒤로 오면 브라우저가 떠날 때의 화면을 그대로 꺼냅니다.
    // 「카카오 연결 중…」 에 멈춰 있고, 로그인한 것도 모릅니다
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])

  return pass ? null : <>{children}</>
}

export default SignedOutOnly
