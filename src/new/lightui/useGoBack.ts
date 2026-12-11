import { useLocation, useNavigate } from 'react-router-dom'
import { P } from './paths.ts'

/**
 * 뒤로가기.
 *
 * `navigate(-1)` 만 쓰면 URL 로 바로 들어온 화면에서는 돌아갈 데가 없어 아무 일도
 * 일어나지 않거나, 엉뚱한 직전 페이지로 튑니다. 라우터가 쌓은 기록이 없으면
 * (`location.key === 'default'`) 정해 둔 곳으로 보냅니다.
 */
export function useGoBack(fallback: string = P.home) {
  const navigate = useNavigate()
  const location = useLocation()

  return (to?: string | false) => {
    if (typeof to === 'string') {
      /**
       * 뒤로는 기록을 쌓지 않습니다.
       *
       * navigate(to) 는 새 기록을 밀어 넣었습니다. 그래서 「함께 공연할
       * 팀」 에서 뒤로 → 공연 관리가 쌓이고, 공연 관리의 뒤로는
       * navigate(-1) 이라 다시 팀으로 갔습니다. 둘 사이를 영원히
       * 오가며 빠져나갈 수 없었습니다.
       *
       * 뒤로 간 자리를 덮어쓰면 그 위의 기록이 사라져서, 다시 뒤로
       * 누르면 원래 왔던 길로 나갑니다.
       */
      navigate(to, { replace: true })
      return
    }
    if (location.key !== 'default') {
      navigate(-1)
      return
    }
    navigate(fallback, { replace: true })
  }
}
