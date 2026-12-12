import { useState } from 'react'
import { DEMO } from '../demo.ts'

/**
 * 받는 사람 대화창에 뜨는 그림.
 *
 * 실제 공연은 서버가 그린 티켓 모양 카드(`/api/og/:id`)를 그대로 보여 줍니다.
 * 메신저가 가져가는 바로 그 그림입니다. 카드를 못 받으면 포스터로, 포스터가
 * 없으면 밴디 기본 그림으로 내려갑니다. 견본 공연은 서버에 없어 포스터를 씁니다.
 */
const PreviewImage = ({
  showId,
  poster,
  title,
  className,
}: {
  showId: string
  poster?: string
  title: string
  className?: string
}) => {
  const [failed, setFailed] = useState(false)
  const card = !DEMO && poster && showId && !failed ? `/api/og/${encodeURIComponent(showId)}` : ''
  return (
    <img
      className={className}
      src={card || poster || '/og-bandy.png'}
      alt={`${title} 미리보기`}
      onError={card ? () => setFailed(true) : undefined}
    />
  )
}

export default PreviewImage
