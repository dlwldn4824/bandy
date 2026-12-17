import Button from '../components/Button.tsx'
import './BookerBar.css'

/**
 * 운영진에게만 보이는 「예매자 N명 · 예매자 보기」 한 줄.
 *
 * 운영 탭 맨 위와 공연 페이지 아래 버튼 위에 섭니다. 예매자 명단(S35)은
 * 공연 → 단계 → 예매자로 세 번 들어가야 열렸습니다. 운영진이 예매 기간에
 * 제일 자주 보는 숫자라 바로 보이게 둡니다.
 *
 * 숫자는 부르는 쪽이 셉니다 — 운영 탭은 동아리 예매를 한 번만 불러와
 * 공연별로 나누고, 공연 페이지는 그 공연 것만 씁니다.
 */
export interface BookerCount {
  /** 취소를 뺀 예매 건수 */
  total: number
  /** 취소를 뺀 관객 수 (매수 합) */
  headcount: number
}

const BookerBar = ({
  title,
  count,
  failed,
  onOpen,
  strip,
}: {
  /** 공연 이름 — 운영 탭에서만 적습니다. 공연 페이지에서는 이미 보고 있는 공연입니다 */
  title?: string
  count: BookerCount | null
  failed?: boolean
  onOpen: () => void
  /** 공연 페이지 아래 막대 위에 붙는 모양 */
  strip?: boolean
}) => {
  const value = failed
    ? '예매자 수를 못 불러왔어요'
    : count
      ? `예매자 ${count.headcount}명 · ${count.total}건`
      : '예매자를 세고 있어요'
  return (
    <div className={strip ? 'booker-bar booker-bar--strip' : 'lui-card booker-bar'}>
      <span className="booker-bar__main">
        {title && <span className="booker-bar__title">{`예매 중 · ${title}`}</span>}
        <span className="booker-bar__value">{value}</span>
      </span>
      <Button size="sm" variant={strip ? 'ghost' : 'primary'} onClick={onOpen}>
        예매자 보기
      </Button>
    </div>
  )
}

export default BookerBar
