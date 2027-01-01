/** `npm run test:settle` 에 함께 돕니다 — 추천 근거의 순서 */
import assert from 'node:assert/strict'
import { whyClub } from '../../src/new/lightui/recommend.ts'

const none = { asked: false, together: 0, mates: 0, sameSchool: false, sameKind: '', sharedTags: [], isNew: false, connections: 0 }
assert.deepEqual(whyClub(none), { score: 0, reasons: [] })
// 함께 공연한 다른 학교 동아리가 같은 학교 동아리보다 위
const joint = whyClub({ ...none, together: 1, sameKind: '밴드', isNew: true })
const school = whyClub({ ...none, sameSchool: true, sameKind: '밴드' })
assert.ok(joint.score > school.score)
assert.deepEqual(joint.reasons, ['함께 공연 1회', '같은 밴드 동아리', '새로 들어온 동아리'])
// 교류 신청이 온 곳이 맨 위, 근거는 셋까지
const asked = whyClub({ ...none, asked: true, together: 1, sameSchool: true, connections: 2 })
assert.equal(asked.reasons[0], '교류 신청이 왔습니다')
assert.equal(asked.reasons.length, 3)
console.log('recommend ok')
