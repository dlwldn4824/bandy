import { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { getSession } from '../auth/kakao.ts'
import { rememberReturn } from '../auth/returnTo.ts'
import { P } from '../paths.ts'

/**
 * 로그인한 사람에게만 여는 화면을 감쌉니다.
 *
 * 로그인 안 된 창에서 열면 로그인 화면을 먼저 보여 주고, 열려던 주소를
 * 적어 둡니다. 로그인을 마치면 그 주소로 돌아옵니다 (`auth/returnTo.ts`).
 *
 * 주소를 바꿔 끼웁니다(replace). 쌓아 두면 로그인 화면에서 뒤로가기를
 * 눌렀을 때 이 화면으로 돌아와 다시 로그인 화면으로 튕깁니다.
 */
const SignedInOnly = ({ children }: { children: ReactNode }) => {
  const location = useLocation()
  if (getSession()) return <>{children}</>
  rememberReturn(`${location.pathname}${location.search}`)
  return <Navigate to={P.start()} replace />
}

export default SignedInOnly
