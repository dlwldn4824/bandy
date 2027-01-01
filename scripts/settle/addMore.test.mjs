/** `npm run test:settle` — 추가 예매가 이미 한 예매에 더해지는지 */
import assert from 'node:assert/strict'
import { addMore } from '../../src/new/lightui/tickets/addMore.ts'

// 처음 예매 — 고른 그대로
assert.deepEqual(addMore(null, 2, [{ id: 'tee', qty: 1 }]), { headcount: 2, addons: [{ id: 'tee', qty: 1 }] })
// 1매 예매한 사람이 1매를 더 사면 2매
assert.equal(addMore({ headcount: 1 }, 1, []).headcount, 2)
// 담아 둔 굿즈는 남고, 같은 품목을 더 담으면 더해집니다
assert.deepEqual(
  addMore({ headcount: 1, addons: [{ id: 'tee', qty: 1 }, { id: 'cola', qty: 2 }] }, 1, [{ id: 'cola', qty: 1 }, { id: 'pin', qty: 1 }]).addons,
  [{ id: 'tee', qty: 1 }, { id: 'cola', qty: 3 }, { id: 'pin', qty: 1 }],
)
// 서버가 받는 10을 넘기지 않습니다
assert.equal(addMore({ headcount: 8 }, 5, []).headcount, 10)
console.log('addMore ok')
