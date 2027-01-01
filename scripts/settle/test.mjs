/** `npm run test:settle` — 공연별 받은 금액을 제대로 더하는지 */
import assert from 'node:assert/strict'
import { settleOf } from '../../src/new/lightui/pay/settle.ts'

const row = (payState, headcount, addonTotal = 0, addonDue = 0, eventId = 'a') => ({ eventId, payState, headcount, addonTotal, addonDue })
const s = settleOf(
  [
    row('confirmed', 2),                 // 2만
    row('entered', 1, 5000),             // 1만 + 굿즈 5천
    row('confirmed', 1, 8000, 3000),     // 1만 + 굿즈 5천, 3천은 확인 전
    row('waiting', 3),                   // 확인 전 3만
    row('reported', 1, 2000),            // 확인 전 1만 2천
    row('cancelled', 4),                 // 안 셈
    row('refunded', 2),                  // 환불 1건, 금액에는 안 셈
    row('confirmed', 9, 0, 0, 'other'),  // 다른 공연
  ],
  'a',
  10000,
)
assert.deepEqual(s, {
  paid: 50000, ticketPaid: 40000, addonPaid: 10000, paidTickets: 4,
  due: 45000, dueCount: 3, refundedCount: 1, bookings: 5, tickets: 8, entered: 1,
})
// 무료 공연 — 금액은 0, 매수는 셉니다
assert.equal(settleOf([row('confirmed', 2)], 'a', 0).paid, 0)
assert.equal(settleOf([row('confirmed', 2)], 'a', 0).paidTickets, 2)
console.log('settle ok')
