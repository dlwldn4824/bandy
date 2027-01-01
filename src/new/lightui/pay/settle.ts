/**
 * 한 공연에서 받은 금액 — 입금 관리와 같은 셈법입니다 (티켓값 × 매수 + 굿즈 · 음료).
 *
 * 수수료 · 공연장 몫은 세지 않습니다. 티켓 값은 예매자가 동아리 계좌로 바로
 * 보내고, 밴디가 아는 것은 운영진이 확인한 예매뿐입니다.
 */
export interface SettleRow {
  eventId: string
  headcount: number
  addonTotal: number
  /** 입금 확인 뒤에 더 담아 아직 안 받은 굿즈 값 (addonTotal 안에 들어 있습니다) */
  addonDue: number
  payState: string
}

export interface Settle {
  /** 입금 확인된 금액 = ticketPaid + addonPaid */
  paid: number
  ticketPaid: number
  addonPaid: number
  paidTickets: number
  /** 아직 확인 전인 금액과 그 예매 건수 */
  due: number
  dueCount: number
  refundedCount: number
  /** 취소 · 환불을 뺀 예매 건수와 매수 */
  bookings: number
  tickets: number
  entered: number
}

export function settleOf(rows: SettleRow[], showId: string, price: number): Settle {
  const out: Settle = {
    paid: 0, ticketPaid: 0, addonPaid: 0, paidTickets: 0,
    due: 0, dueCount: 0, refundedCount: 0, bookings: 0, tickets: 0, entered: 0,
  }
  for (const r of rows) {
    if (r.eventId !== showId || r.payState === 'cancelled') continue
    if (r.payState === 'refunded') {
      out.refundedCount += 1
      continue
    }
    const n = r.headcount || 1
    const addon = r.addonTotal || 0
    const addonDue = Math.min(r.addonDue || 0, addon)
    out.bookings += 1
    out.tickets += n
    if (r.payState === 'confirmed' || r.payState === 'entered') {
      out.ticketPaid += price * n
      out.addonPaid += addon - addonDue
      out.paidTickets += n
      out.due += addonDue
      if (addonDue > 0) out.dueCount += 1
      if (r.payState === 'entered') out.entered += n
    } else {
      out.due += price * n + addon
      out.dueCount += 1
    }
  }
  out.paid = out.ticketPaid + out.addonPaid
  return out
}
