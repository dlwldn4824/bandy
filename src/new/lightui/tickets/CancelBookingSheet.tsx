import { useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import {
  CANCEL_RULES,
  cancelBlock,
  cancelFailMessage,
  cancelReservation,
  type Reservation,
} from './reservations.ts'
import './tickets.css'

/**
 * 예매 취소 — 관객이 **스스로** 하는 자리.
 *
 * 전에는 티켓이 나오면 취소할 길이 아예 없었습니다. 그래서 안 가게 된
 * 사람은 아무것도 안 하고, 운영진은 올 줄 알고 자리를 비워 뒀습니다.
 *
 * 규칙을 먼저 적습니다. 눌러 보고 나서 「안 됩니다」 라고 하면, 왜 안 되는지
 * 모른 채 같은 버튼을 다시 누릅니다. 막혔으면 그 까닭도 이 자리에서
 * 말합니다 — 「문의해 주세요」 로 넘길 창구가 밴디에는 없습니다.
 */
const CancelBookingSheet = ({
  reservation,
  open,
  onClose,
  onCancelled,
}: {
  reservation: Reservation | null
  open: boolean
  onClose: () => void
  /** 취소가 **서버에서** 끝난 뒤에만 부릅니다 */
  onCancelled?: () => void
}) => {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const blocked = cancelBlock(reservation)
  const pending = reservation?.pending === true

  const close = () => {
    setFailed('')
    onClose()
  }

  const run = () => {
    if (!reservation) return
    setFailed('')
    setBusy(true)
    void cancelReservation(reservation.eventId)
      .then(() => {
        close()
        onCancelled?.()
      })
      .catch((e) => setFailed(cancelFailMessage(e)))
      .finally(() => setBusy(false))
  }

  return (
    <Sheet open={open} title="예매를 취소할까요?" onClose={close}>
      {pending ? (
        /* 서버에 올라간 적이 없는 사본입니다. 취소할 자리가 없으니 그대로 적습니다 */
        <p className="lui-menu__note">
          이 예매는 아직 서버에 올라가지 않았습니다. 서버에는 잡아 둔 자리가 없으니, 이 기기에
          남은 기록만 지웁니다.
        </p>
      ) : (
        <ul className="tk-rules">
          {CANCEL_RULES.map((rule) => (
            <li key={rule}>· {rule}</li>
          ))}
        </ul>
      )}

      {blocked && (
        <>
          <div style={{ height: 12 }} />
          <p className="tk-blocked" role="alert">
            {blocked}
          </p>
        </>
      )}
      {failed && (
        <>
          <div style={{ height: 12 }} />
          <p className="tk-blocked" role="alert">
            {failed}
          </p>
        </>
      )}

      <div style={{ height: 14 }} />
      <div className="tk-pair">
        <Button variant="ghost" onClick={close}>
          그대로 두기
        </Button>
        <Button variant="danger" disabled={busy || blocked !== null} onClick={run}>
          {busy ? '취소하는 중' : pending ? '기록 지우기' : '예매 취소'}
        </Button>
      </div>
    </Sheet>
  )
}

export default CancelBookingSheet
