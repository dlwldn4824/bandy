import { useState } from 'react'
import Button from '../components/Button.tsx'
import {
  pendingFailMessage,
  pushPending,
  type Reservation,
} from './reservations.ts'
import './tickets.css'

/**
 * 「아직 서버에 안 올라갔어요」.
 *
 * 비행기 모드나 서버 장애에서도 화면은 멈추지 않습니다. 대신 **올라간
 * 척하지 않습니다.** 올라간 줄 알면 관객은 공연 날 공연장에 오고, 명단에
 * 없는 사람으로 입구에서 막힙니다.
 */
const PendingNotice = ({ reservation }: { reservation: Reservation }) => {
  const [busy, setBusy] = useState(false)
  if (!reservation.pending) return null

  // 서버가 받아 주지 않은 까닭이 있으면 그걸 먼저 말합니다 (마감·매진 등)
  if (reservation.failed) {
    return (
      <div className="tk-pending">
        <p className="tk-pending__title">이 예매는 들어가지 못했습니다</p>
        <p className="tk-pending__body">
          {pendingFailMessage(reservation)} 이 기기에만 남은 기록이라 자리는 잡혀 있지 않습니다.
        </p>
      </div>
    )
  }

  return (
    <div className="tk-pending">
      <p className="tk-pending__title">아직 서버에 안 올라갔습니다</p>
      <p className="tk-pending__body">
        인터넷이 끊겨 예매를 서버에 보내지 못했습니다. 지금은 이 기기에만 남아 있어서 운영진
        명단에는 없고, 다른 기기에서도 보이지 않습니다. 연결되면 다시 보냅니다.
      </p>
      <div className="tk-pending__row">
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void pushPending().finally(() => setBusy(false))
          }}
        >
          {busy ? '보내는 중' : '지금 다시 보내기'}
        </Button>
      </div>
    </div>
  )
}

export default PendingNotice
