import { Navigate, useParams } from 'react-router-dom'
import { P } from '../paths.ts'

/** 꺼 둔 「사람」 주소로 오면 그 공연 화면으로 돌려보냅니다 (people/enabled.ts) */
export default function BackToLive() {
  const { showId = '' } = useParams()
  return <Navigate to={showId ? P.live(showId) : P.home} replace />
}
