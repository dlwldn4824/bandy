import { normalizeText } from './bandyCore.js'

/**
 * 동아리가 적어 둔 유튜브 채널에서 최근 영상을 받아 옵니다.
 *
 * 등록한 동아리 페이지가 텅 비어 보이는 까닭은 간단합니다 — 인스타·유튜브
 * 주소를 받는 칸은 있는데, 받아만 두고 아무것도 하지 않았습니다. 적을
 * 이유가 없는 칸이었습니다.
 *
 * **열쇠는 쓰지 않습니다.** 유튜브 데이터 API 는 키를 받아야 하고 하루
 * 쓸 수 있는 양이 정해져 있습니다. 대신 열쇠 없이 공개로 열리는 두
 * 군데만 씁니다.
 *
 *   채널 RSS  `youtube.com/feeds/videos.xml?channel_id=UC…` → 최근 15개
 *   oEmbed    `youtube.com/oembed?url=<영상주소>` → 제목·작성자·채널 주소
 *
 * 썸네일 주소는 영상 id 로 화면이 짓습니다 (`i.ytimg.com/vi/<id>/…`).
 * 주소를 받아 두지 않으므로 남의 그림이 섞여 들어올 자리가 없습니다.
 *
 * **인스타그램은 여기 없습니다.** 공개 페이지를 프로그램으로 읽는 길이
 * 막혀 있고 약관으로도 금지입니다. Basic Display API 는 2024년에
 * 없어졌고, 남은 Graph API 는 비즈니스 계정과 메타 앱 심사를 받아야
 * 합니다. 긁는 코드를 두면 막히거나 계정이 정지됩니다 — 그래서 인스타는
 * 주소 모양만 보고 링크로 걸어 둡니다 (`docs/인스타-유튜브-자동채움.md`).
 */

/** 유튜브 채널 id — `UC` 로 시작하는 스물넉 자 */
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/
/** 영상 id — 열한 자 */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
/** 핸들 — `@` 뒤에 올 수 있는 글자 */
const HANDLE = /^[A-Za-z0-9._-]{3,30}$/

const YT_HOSTS = ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']

/** 동아리 페이지에 몇 개까지 둘지. 열다섯 개를 다 그리면 화면이 영상 목록이 됩니다 */
export const VIDEO_LIMIT = 8

/**
 * 못 알아본 주소를 **사람 말로** 돌려줍니다.
 *
 * 「주소가 아니에요」 만 띄우면 고칠 수가 없습니다. 무엇을 어떻게 넣으면
 * 되는지 보기까지 적습니다.
 */
export const YOUTUBE_MESSAGES = {
  youtube_not_youtube: '유튜브 채널 주소를 넣어 주세요. 예: youtube.com/@yourband',
  youtube_no_channel:
    '그 주소에서 채널을 찾지 못했어요. 유튜브에서 동아리 채널을 열고 주소창에 뜬 주소를 그대로 붙여 넣어 주세요.',
  youtube_unreachable: '유튜브에 닿지 못했어요. 주소는 저장했으니 잠시 뒤에 다시 저장해 보세요.',
}

/**
 * 적어 넣은 것이 무엇인지 봅니다 — 네트워크는 쓰지 않습니다.
 *
 * 사람들은 채널을 여러 모양으로 적습니다. 다 받습니다.
 *
 *   youtube.com/@noeulband      → 핸들
 *   @noeulband                  → 핸들 (주소를 아예 안 적는 사람)
 *   youtube.com/channel/UC…     → 채널 id (더 물어볼 것 없음)
 *   youtube.com/c/노을          → 옛 주소. 페이지를 열어 봐야 압니다
 *   youtube.com/user/noeul      → 더 옛 주소. 같습니다
 *   youtu.be/OgvrUz2M94c        → 영상 주소. 그 영상의 채널로 갑니다
 *
 * 돌려주는 값의 `link` 는 저장할 주소입니다. 적은 그대로 두지 않고
 * 한 모양으로 맞춥니다 — 화면이 이 값을 그대로 `href` 에 걸기 때문에
 * `youtube.com/@x` 처럼 `https://` 가 없으면 아무 데도 안 열립니다.
 */
export function readYoutubeLink(value) {
  const raw = normalizeText(value, 200)
  if (!raw) return { kind: 'empty', link: '' }

  // 주소 없이 핸들만 적은 경우. 점이 있으면 주소로 봅니다
  if (!raw.includes('/') && !raw.includes('.')) {
    const handle = raw.replace(/^@/, '')
    if (!HANDLE.test(handle)) return { kind: 'bad', error: 'youtube_not_youtube' }
    return { kind: 'handle', handle, link: `https://www.youtube.com/@${handle}` }
  }

  let url
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`)
  } catch {
    return { kind: 'bad', error: 'youtube_not_youtube' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { kind: 'bad', error: 'youtube_not_youtube' }
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase()
  if (!YT_HOSTS.includes(host)) return { kind: 'bad', error: 'youtube_not_youtube' }

  // youtu.be/<영상id> — 길에 영상 id 만 있습니다
  if (host === 'youtu.be') {
    const id = url.pathname.replace(/^\//, '').split('/')[0]
    if (!VIDEO_ID.test(id)) return { kind: 'bad', error: 'youtube_not_youtube' }
    return { kind: 'video', videoId: id, link: '' }
  }

  const parts = url.pathname.split('/').filter(Boolean)
  const v = url.searchParams.get('v')
  if (v && VIDEO_ID.test(v)) return { kind: 'video', videoId: v, link: '' }

  if (parts[0] === 'channel' && CHANNEL_ID.test(parts[1] || '')) {
    return {
      kind: 'channel',
      channelId: parts[1],
      link: `https://www.youtube.com/channel/${parts[1]}`,
    }
  }
  if (
    (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') &&
    VIDEO_ID.test(parts[1] || '')
  ) {
    return { kind: 'video', videoId: parts[1], link: '' }
  }
  if ((parts[0] || '').startsWith('@')) {
    const handle = parts[0].slice(1)
    if (!HANDLE.test(handle)) return { kind: 'bad', error: 'youtube_not_youtube' }
    return { kind: 'handle', handle, link: `https://www.youtube.com/@${handle}` }
  }
  /*
    옛 주소(`/c/이름`, `/user/이름`)는 이름만 보고는 채널 id 를 알 수
    없습니다. 그 주소를 그대로 열어 봐야 합니다. 한글 이름도 있어서
    모양 검사는 하지 않고 길이만 봅니다.
  */
  if ((parts[0] === 'c' || parts[0] === 'user') && parts[1] && parts[1].length <= 80) {
    return {
      kind: 'page',
      page: `https://www.youtube.com/${parts[0]}/${parts[1]}`,
      link: `https://www.youtube.com/${parts[0]}/${parts[1]}`,
    }
  }
  return { kind: 'bad', error: 'youtube_not_youtube' }
}

/**
 * 유튜브를 찌르지 않고 돌아야 하는 자리가 있습니다.
 *
 * 시험이 그렇습니다 — 네트워크가 없는 데서도 돌아야 하고, 돌릴 때마다
 * 남의 서버를 찌르는 시험은 느리고 들쭉날쭉합니다. `YOUTUBE_LOOKUP=off`
 * 면 주소만 저장하고 영상은 받지 않습니다.
 */
function lookupOff() {
  return String(process.env.YOUTUBE_LOOKUP || '').toLowerCase() === 'off'
}

/** 오래 매달려 있지 않습니다. 동아리를 저장하는 사람이 기다리고 있습니다 */
const TIMEOUT_MS = 6000

async function get(url, { asText = true } = {}) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'accept-language': 'ko,en;q=0.8' },
  })
  if (!res.ok) {
    const err = new Error(`youtube_http_${res.status}`)
    err.status = res.status
    throw err
  }
  return asText ? res.text() : res
}

const CHANNEL_IN_PAGE = /(?:channel\/|channel_id=|"externalId":")(UC[A-Za-z0-9_-]{22})/

/**
 * 채널 페이지에서 채널 id 를 읽습니다.
 *
 * 핸들(`@노을밴드`)로는 RSS 를 받을 수 없습니다 — RSS 는 `channel_id`
 * 만 받습니다. 그 id 는 채널 페이지 HTML 안에 세 군데 적혀 있습니다
 * (`rel="canonical"`, `channel_id=`, `"externalId"`).
 *
 * 페이지가 3MB 라서 통째로 받지 않습니다. 앞에서부터 읽으며 id 가
 * 보이면 그 자리에서 끊습니다 — id 는 1MB 안에 나옵니다. 운영진이
 * 주소를 저장할 때 한 번만 하는 일이고, 찾은 id 는 적어 둡니다.
 */
export async function resolveChannelId(pageUrl) {
  const res = await get(pageUrl, { asText: false })
  const reader = res.body?.getReader?.()
  if (!reader) {
    const found = String(await res.text()).match(CHANNEL_IN_PAGE)
    return found ? found[1] : ''
  }

  const decoder = new TextDecoder()
  let buf = ''
  let read = 0
  /*
    1.5MB 까지만 봅니다. 그보다 뒤에 있으면 못 찾은 것으로 둡니다 —
    끝까지 받으면 3MB 를 받고도 못 찾는 경우가 생깁니다.
  */
  const CAP = 1_500_000
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      read += value.byteLength
      buf += decoder.decode(value, { stream: true })
      const found = buf.match(CHANNEL_IN_PAGE)
      if (found) return found[1]
      // 토막 경계에서 잘린 id 를 놓치지 않을 만큼만 남깁니다
      if (buf.length > 4000) buf = buf.slice(-200)
      if (read > CAP) break
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return ''
}

/** 영상 주소로 그 영상이 올라간 채널을 찾습니다 — oEmbed 는 공개입니다 */
async function channelFromVideo(videoId) {
  const target = `https://www.youtube.com/watch?v=${videoId}`
  const body = await get(`https://www.youtube.com/oembed?url=${encodeURIComponent(target)}&format=json`)
  let data
  try {
    data = JSON.parse(body)
  } catch {
    return { channelId: '', link: '' }
  }
  const authorUrl = typeof data?.author_url === 'string' ? data.author_url : ''
  if (!authorUrl) return { channelId: '', link: '' }
  const read = readYoutubeLink(authorUrl)
  if (read.kind === 'channel') return { channelId: read.channelId, link: read.link }
  if (read.kind === 'handle') {
    return { channelId: await resolveChannelId(read.link), link: read.link }
  }
  return { channelId: '', link: '' }
}

/**
 * 적어 넣은 것을 채널 id 와 저장할 주소로 바꿉니다.
 *
 * 돌려주는 값
 *   `{ state: 'ok', channelId, link }`     — 찾았습니다
 *   `{ state: 'empty', link: '' }`         — 비워 뒀습니다 (지운 것)
 *   `{ state: 'bad', error }`              — 주소가 아닙니다. 사람 말로 알려 줍니다
 *   `{ state: 'no_channel', link }`        — 주소는 맞는데 채널이 없습니다
 *   `{ state: 'unreachable', link }`       — 유튜브에 못 닿았습니다. 주소는 둡니다
 */
export async function resolveYoutubeChannel(value) {
  const read = readYoutubeLink(value)
  if (read.kind === 'empty') return { state: 'empty', link: '', channelId: '' }
  if (read.kind === 'bad') return { state: 'bad', error: read.error, link: '', channelId: '' }
  if (read.kind === 'channel') return { state: 'ok', channelId: read.channelId, link: read.link }

  // 채널 id 를 알려면 유튜브를 열어 봐야 합니다. 못 열면 주소는 둡니다
  if (lookupOff()) return { state: 'unreachable', channelId: '', link: read.link }

  try {
    if (read.kind === 'video') {
      const found = await channelFromVideo(read.videoId)
      if (!found.channelId) return { state: 'no_channel', channelId: '', link: found.link }
      return { state: 'ok', channelId: found.channelId, link: found.link }
    }
    const channelId = await resolveChannelId(read.kind === 'page' ? read.page : read.link)
    if (!channelId) return { state: 'no_channel', channelId: '', link: read.link }
    return { state: 'ok', channelId, link: read.link }
  } catch {
    return { state: 'unreachable', channelId: '', link: read.link }
  }
}

/** `<title>혁오 &amp; 친구들</title>` 안의 `&amp;` 같은 것을 풉니다 */
function unescapeXml(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

/**
 * 채널 RSS 에서 최근 영상을 읽습니다.
 *
 * RSS 는 32KB 쯤이고 최근 15개를 줍니다. 열쇠도, 심사도 없습니다.
 * 파서를 따로 들이지 않고 필요한 세 칸만 꺼냅니다 — 남의 XML 을
 * 통째로 믿고 객체로 펼치는 것보다 꺼낼 것만 꺼내는 편이 안전합니다.
 */
export async function fetchChannelVideos(channelId) {
  if (!CHANNEL_ID.test(String(channelId))) return { videos: [], channelTitle: '' }
  const xml = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`)

  // 채널 이름 — 맨 앞 <title> 은 채널 것이고, 그 뒤는 영상 것입니다
  const head = xml.split('<entry>')[0]
  const titleMatch = head.match(/<title>([\s\S]*?)<\/title>/)
  const channelTitle = titleMatch ? unescapeXml(titleMatch[1]).trim().slice(0, 80) : ''

  const videos = []
  const seen = new Set()
  for (const chunk of xml.split('<entry>').slice(1)) {
    const id = (chunk.match(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/) || [])[1] || ''
    if (!id || seen.has(id)) continue
    const title = (chunk.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || ''
    const published = (chunk.match(/<published>([^<]*)<\/published>/) || [])[1] || ''
    const at = Date.parse(published)
    seen.add(id)
    videos.push({
      id,
      title: unescapeXml(title).trim().slice(0, 120),
      publishedAt: Number.isNaN(at) ? null : at,
    })
    if (videos.length === VIDEO_LIMIT) break
  }
  return { videos, channelTitle }
}

/**
 * 하루에 한 번만 새로 받아 옵니다.
 *
 * 동아리 페이지를 열 때마다 유튜브를 찌르면, 관객 한 명이 새로 고치는
 * 만큼 요청이 늘어나고 언젠가 막힙니다. 동아리가 영상을 올리는 간격은
 * 학기 단위라 하루면 넉넉합니다.
 *
 * 받아 온 것은 **동아리 문서에 적어 둡니다.** 컬렉션을 새로 만들지
 * 않는 까닭 둘 — 동아리 페이지는 이미 이 문서를 읽으므로 읽기가 한 번도
 * 늘지 않고, 저장소를 파이어베이스에서 슈퍼베이스로 옮기는 중인데
 * 옮길 표가 하나 늘지 않습니다.
 */
export const CHANNEL_CACHE_MS = 24 * 60 * 60 * 1000

/**
 * 적어 둔 채널에서 영상을 받아 동아리 문서에 넣습니다.
 *
 * `force` 는 운영진이 방금 주소를 저장했을 때입니다 — 그 자리에서
 * 영상이 떠야 「적으면 무슨 일이 생기는지」 가 보입니다.
 */
export async function refreshChannelVideos(ref, club, { force = false } = {}) {
  const channelId = typeof club?.youtubeChannelId === 'string' ? club.youtubeChannelId : ''
  const cached = Array.isArray(club?.channelVideos) ? club.channelVideos : []
  if (!CHANNEL_ID.test(channelId)) return { videos: [], fetched: false }
  if (lookupOff()) return { videos: cached, fetched: false }

  const at = Number(club?.channelVideosAt) || 0
  if (!force && Date.now() - at < CHANNEL_CACHE_MS) return { videos: cached, fetched: false }

  let got
  try {
    got = await fetchChannelVideos(channelId)
  } catch {
    /*
      못 받아 왔다고 들고 있던 것을 버리지 않습니다. 유튜브가 잠깐
      안 될 때 동아리 페이지가 같이 비어 버리면 안 됩니다.

      다만 때는 적어 둡니다 — 안 적으면 다음 사람이 또 찌르고, 유튜브가
      내려가 있는 동안 페이지를 여는 사람마다 6초씩 기다립니다.
    */
    await ref.set({ channelVideosAt: Date.now() }, { merge: true }).catch(() => {})
    return { videos: cached, fetched: false, failed: true }
  }

  await ref.set(
    { channelVideos: got.videos, channelVideosAt: Date.now(), channelTitle: got.channelTitle },
    { merge: true },
  )
  return { videos: got.videos, channelTitle: got.channelTitle, fetched: true }
}
