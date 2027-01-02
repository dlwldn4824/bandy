import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.tsx'
import { P } from '../paths.ts'
import { useOpsTodo } from './opsTodo.ts'
import { sharedShowLine, type ClubConnection } from './exchange.ts'
import './OpsStrip.css'

/**
 * 홈 위쪽의 운영진 줄 — 할 일이 있을 때만 뜹니다.
 *
 * 홈은 공연을 보러 온 사람의 화면이라 운영 메뉴를 늘 깔아 두지 않습니다.
 * 확인할 입금이 있거나 오늘이 공연 날일 때만, 그 일로 바로 가는 줄을 둡니다.
 * 수락을 기다리는 교류 신청 · 공동 공연 확인 요청도 여기 표시됩니다 — 교류 화면을
 * 열어 봐야만 온 줄 알았습니다.
 */
const OpsStrip = ({ asks = [] }: { asks?: ClubConnection[] }) => {
  const navigate = useNavigate()
  const { needPay, today } = useOpsTodo()
  if (needPay === 0 && today.length === 0 && asks.length === 0) return null

  return (
    <div className="ops-strip">
      {today.length > 0 && (
        <button type="button" className="ops-strip__row ops-strip__row--on" onClick={() => navigate(P.entry)}>
          <span className="ops-strip__main">
            <span className="ops-strip__title">오늘 공연 · 입장 관리</span>
            <span className="ops-strip__sub">{today[0].title} · QR 스캔</span>
          </span>
          <Icon name="chevron-right" size={16} />
        </button>
      )}
      {needPay > 0 && (
        <button type="button" className="ops-strip__row" onClick={() => navigate(P.deposits)}>
          <span className="ops-strip__main">
            <span className="ops-strip__title">확인할 입금 {needPay}건</span>
            <span className="ops-strip__sub">통장을 보고 확인하면 관객의 QR이 표시됩니다</span>
          </span>
          <Icon name="chevron-right" size={16} />
        </button>
      )}
      {asks.length > 0 && (
        <button type="button" className="ops-strip__row" onClick={() => navigate(P.connections)}>
          <span className="ops-strip__main">
            <span className="ops-strip__title">
              {asks.every((a) => a.sharedShow) ? '공동 공연 확인 요청' : '받은 교류 신청'} {asks.length}건
            </span>
            <span className="ops-strip__sub">
              {asks.length > 1
                ? `${asks[0].fromClubName} 외 ${asks.length - 1}곳`
                : asks[0].sharedShow
                  ? `${asks[0].fromClubName} · ${sharedShowLine(asks[0].sharedShow)}`
                  : `${asks[0].fromClubName}에서 보냈습니다`}
            </span>
          </span>
          <Icon name="chevron-right" size={16} />
        </button>
      )}
    </div>
  )
}

export default OpsStrip
