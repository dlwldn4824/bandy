import { useEffect } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { P } from './paths.ts'

/** 이 창에서 지나온 주소 — 자리 번호는 라우터가 history.state.idx 에 적는 것 그대로입니다 */
const trail: string[] = []
const here = (): number => window.history.state?.idx ?? 0

const plain = (path: string) => {
  try {
    return decodeURI(path)
  } catch {
    return path
  }
}

/** 앱 맨 위에서 한 번 — 지나온 주소를 적어 둡니다 */
export function useTrail() {
  const { pathname, search } = useLocation()
  const type = useNavigationType()
  useEffect(() => {
    trail[here()] = plain(pathname + search)
    // 새로 들어가면 그 앞으로 가던 기록은 브라우저에서도 사라집니다
    if (type === 'PUSH') trail.length = here() + 1
  }, [pathname, search, type])
}

/** 뒤에 있는 같은 화면까지 몇 걸음인지. 없으면 0 */
function stepsBackTo(to: string): number {
  const want = plain(to)
  for (let i = here() - 1; i >= 0; i--) {
    const at = trail[i]
    if (at === want || (!want.includes('?') && at?.split('?')[0] === want)) return here() - i
  }
  return 0
}

/**
 * 뒤로가기.
 *
 * `navigate(-1)` 만 쓰면 URL 로 바로 들어온 화면에서는 돌아갈 데가 없어 아무 일도
 * 일어나지 않거나, 엉뚱한 직전 페이지로 튑니다. 라우터가 쌓은 기록이 없으면
 * (자리 번호가 0) 정해 둔 곳으로 보냅니다.
 *
 * `location.key` 로 보면 안 됩니다 — 자리를 바꾸기만 해도(replace) 새 값이 생겨서,
 * 알림으로 들어와 뒤로를 한 번 누른 화면에서는 두 번째 뒤로가 먹지 않았습니다.
 *
 * 예매 · 저장처럼 **일을 끝내고 나갈 때도** 주소를 주고 이것을 씁니다.
 * `navigate(to)` 로 나가면 다 쓴 양식이 기록에 남아, 휴대폰의 뒤로가기를
 * 누르면 예매 화면이나 수정 화면이 다시 나옵니다.
 */
export function useGoBack(fallback: string = P.home) {
  const navigate = useNavigate()

  return (to?: string | false) => {
    if (typeof to === 'string') {
      // 지나온 화면이면 거기로 되돌아가고, 아니면 지금 자리를 바꿉니다. 새로 쌓지 않습니다 —
      // 쌓으면 두 화면 사이를 오가며 빠져나갈 수 없습니다
      const steps = stepsBackTo(to)
      if (steps > 0) navigate(-steps)
      else navigate(to, { replace: true })
      return
    }
    if (here() > 0) {
      navigate(-1)
      return
    }
    navigate(fallback, { replace: true })
  }
}
