/**
 * 유튜브에서 실제로 받아 오는지 봅니다 — **네트워크가 필요합니다.**
 *
 * 가입 시험(`npm run test:club-join`)은 유튜브를 끄고 돕니다. 돌릴 때마다
 * 남의 서버를 찌르는 시험은 느리고 들쭉날쭉해서, 주소를 알아보는 것까지만
 * 거기서 봅니다. 「열쇠 없이 공개로 된다」 는 우리 코드가 아니라 유튜브
 * 쪽 사실이라 따로 확인해야 합니다.
 *
 *   npm run check:youtube
 *   npm run check:youtube -- youtube.com/@우리동아리
 *
 * 주소를 안 적으면 아무 공개 밴드 채널로 봅니다. **데이터베이스에는
 * 아무것도 적지 않습니다** — 지어낸 주소를 넣지 않기 위해서입니다.
 */
const { readYoutubeLink, resolveYoutubeChannel, fetchChannelVideos } = await import(
  new URL('../../server/lib/youtubeChannel.js', import.meta.url).href
)

// 적어 둔 동아리의 실제 채널을 모르므로, 공개된 밴드 채널 하나로 봅니다
const target = process.argv[2] || 'youtube.com/@hyukoh'

let failed = 0
const ok = (word, pass, extra = '') => {
  console.log(`${pass ? '✓' : '✗'} ${word}${extra ? `  →  ${extra}` : ''}`)
  if (!pass) failed += 1
}

console.log(`\n── 주소 알아보기 (네트워크 없이) ──`)
for (const [raw, want] of [
  ['youtube.com/@noeulband', 'handle'],
  ['@noeulband', 'handle'],
  ['https://www.youtube.com/channel/UCuvdmRlSWAlwB_rJZgg1cmQ', 'channel'],
  ['https://youtu.be/OgvrUz2M94c', 'video'],
  ['아무말', 'bad'],
]) {
  const got = readYoutubeLink(raw)
  ok(`「${raw}」 → ${want}`, got.kind === want, got.kind)
}

console.log(`\n── 실제 채널 (${target}) ──`)
const found = await resolveYoutubeChannel(target)
ok('채널 id 를 찾음', found.state === 'ok' && Boolean(found.channelId), JSON.stringify(found))

if (found.channelId) {
  const got = await fetchChannelVideos(found.channelId)
  ok('최근 영상을 받아 옴', got.videos.length > 0, `${got.channelTitle} · ${got.videos.length}개`)
  for (const v of got.videos.slice(0, 3)) {
    const when = v.publishedAt ? new Date(v.publishedAt).toISOString().slice(0, 10) : '날짜 모름'
    console.log(`    ${when}  ${v.title}`)
    console.log(`              https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`)
  }
  // 썸네일 주소가 실제로 열려야 포스터로 쓸 수 있습니다
  const first = got.videos[0]
  if (first) {
    const res = await fetch(`https://i.ytimg.com/vi/${first.id}/hqdefault.jpg`, { method: 'HEAD' })
    ok('썸네일 주소가 열림', res.ok, String(res.status))
  }
}

console.log(`\n── 영상 주소를 채널이라고 적은 경우 ──`)
const fromVideo = await resolveYoutubeChannel('https://youtu.be/OgvrUz2M94c')
ok('그 영상의 채널로 감', fromVideo.state === 'ok', JSON.stringify(fromVideo))

console.log(failed === 0 ? '\n전부 통과' : `\n${failed}개 안 됨`)
process.exit(failed === 0 ? 0 : 1)
