/** `npm run test:settle` — 동아리마다 다음 공연 · 지난 공연을 제대로 고르는지 */
import assert from 'node:assert/strict'
import { showsByClub } from '../../src/new/lightui/shows/clubShows.ts'

const H = 60 * 60 * 1000
const now = 1_000_000 * H
const s = (id, clubId, h) => ({ id, clubId, startsAt: now + h * H })
const { next, last } = showsByClub(
  [s('old', 'a', -900), s('recent', 'a', -100), s('soon', 'a', 30), s('later', 'a', 300), s('onlyPast', 'b', -50), s('running', 'c', -3), s('noClub', '', 5)],
  now,
)
assert.equal(next.get('a').id, 'soon')
assert.equal(last.get('a').id, 'recent')
assert.equal(next.get('b'), undefined)
assert.equal(last.get('b').id, 'onlyPast')
// 시작한 지 세 시간 된 공연은 아직 지난 공연이 아닙니다
assert.equal(next.get('c').id, 'running')
assert.equal(last.get('c'), undefined)
assert.equal(next.has(''), false)
console.log('clubShows ok')
