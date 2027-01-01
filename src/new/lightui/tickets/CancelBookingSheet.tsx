import { useState } from 'react'
import Sheet from '../components/Sheet.tsx'
import Button from '../components/Button.tsx'
import {
  CANCEL_RULES,
  cancelBlock,
  cancelFailMessage,
  cancelReservation,
  mayOweRefund,
  type Reservation,
} from './reservations.ts'
import { bankProblem } from '../pay/bankAccount.ts'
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
  /*
    환불받을 계좌. 운영진이 아는 것은 이름과 연락처뿐이라, 환불하려면 따로 연락해
    계좌를 물어야 했습니다. 입금이 확인된 예매는 꼭 받고, 입금했다고 알리기만 한
    예매는 비워 둘 수 있습니다 (실제로는 안 보냈을 수 있습니다).
  */
  const asksRefund = !pending && mayOweRefund(reservation)
  const mustRefund = reservation?.payState === 'confirmed'
  const [bank, setBank] = useState('')
  const [account, setAccount] = useState('')
  const [holder, setHolder] = useState('')
  const typed = bank.trim() !== '' || account.trim() !== ''
  const refund = { name: bank, account, holder: holder.trim() || reservation?.name || '' }
  const refundBad = asksRefund && (mustRefund || typed) ? bankProblem(refund) : null

  const close = () => {
    setFailed('')
    onClose()
  }

  const run = () => {
    if (!reservation) return
    setFailed('')
    setBusy(true)
    void cancelReservation(reservation.eventId, asksRefund && typed ? refund : undefined)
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
          아직 접수되지 않은 예매입니다. 확보된 좌석이 없으므로 이 기기에 저장된 기록만 삭제됩니다.
        </p>
      ) : (
        <ul className="tk-rules">
          {CANCEL_RULES.map((rule) => (
            <li key={rule}>· {rule}</li>
          ))}
        </ul>
      )}

      {asksRefund && !blocked && (
        <div className="tk-refund">
          <p className="tk-refund__title">환불받을 계좌{mustRefund ? '' : ' (입금하셨다면)'}</p>
          <p className="tk-refund__note">공연을 연 동아리 운영진에게만 전달되고, 환불이 끝나면 지워집니다.</p>
          <input
            className="lui-input"
            aria-label="은행"
            value={bank}
            onChange={(e) => setBank(e.target.value)}
            placeholder="은행 (예: 국민)"
            maxLength={20}
          />
          <input
            className="lui-input"
            aria-label="계좌번호"
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            placeholder="계좌번호 (숫자와 - 만)"
            inputMode="numeric"
            autoComplete="off"
            maxLength={30}
          />
          <input
            className="lui-input"
            aria-label="예금주"
            value={holder}
            onChange={(e) => setHolder(e.target.value)}
            placeholder={`예금주 (비우면 ${reservation?.name ?? '예매자 이름'})`}
            maxLength={30}
          />
          {/* 왜 안 눌리는지 적습니다 — 아무것도 안 적었을 때는 무엇이 필요한지만 */}
          {refundBad && typed && <p className="tk-blocked">{refundBad}</p>}
          {mustRefund && !typed && <p className="tk-refund__note">은행과 계좌번호를 입력하면 취소할 수 있습니다.</p>}
        </div>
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
          닫기
        </Button>
        <Button variant="destroy" disabled={busy || blocked !== null || refundBad !== null} onClick={run}>
          {busy ? '취소하는 중' : pending ? '기록 삭제' : '예매 취소'}
        </Button>
      </div>
    </Sheet>
  )
}

export default CancelBookingSheet
