/**
 * 유튜브 채널 주소 하나로 동아리 페이지에 쓸 것을 모읍니다.
 *
 * 운영진이 인스타 · 유튜브만 적어도 동아리 페이지가 비어 보이지 않게 하려는
 * 것입니다. 키가 필요한 YouTube Data API 대신, 누구나 볼 수 있는 채널
 * 페이지와 채널 RSS 를 읽습니다.
 *
 * - 채널 페이지: 채널 id, 프로필 사진(로고 후보), 채널 소개
 * - RSS: 최근 영상 id 와 제목
 *
 * 우리가 만든 youtube.com 주소만 엽니다. 받은 문자열을 그대로 열면 남의
 * 서버를 대신 두드려 주는 길이 됩니다. 인스타그램은 로그인 없이 읽을 수
 * 있는 길이 없어 링크만 둡니다.
 */

const TIMEOUT_MS = 6000
const AVATAR_HOSTS = ['yt3.ggpht.com', 'yt3.googleusercontent.com']
const AVATAR_MAX = 1_500_000

let fetcher = (...args) => fetch(...args)
/** 시험에서 바꿔 끼웁니다 */
export function setYoutubeFetch(next) {
  fetcher = next || ((...args) => fetch(...args))
}

async function get(url, { binary = false } = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetcher(url, {
      headers: { 'Accept-Language': 'ko-KR,ko;q=0.9', 'User-Agent': 'Mozilla/5.0 (compatible; BandyBot/1.0)' },
      redirect: 'follow',
      signal: ctrl.signal,
    })
    if (!res.ok) return null
    return binary ? new Uint8Array(await res.arrayBuffer()) : await res.text()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** 저장해 둔 유튜브 주소에서 채널 경로만 — 영상 주소나 엉뚱한 경로는 버립니다 */
export function channelPath(url) {
  let u
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^(www\.|m\.)/, '')
  if (host !== 'youtube.com') return null
  const m = u.pathname.match(/^\/(@[\w.\-%]{1,100}|channel\/UC[\w-]{22}|c\/[\w.\-%]{1,100}|user\/[\w.\-%]{1,100})\/?/)
  return m ? `/${m[1]}` : null
}

function decode(s) {
  return String(s)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
}

const meta = (html, prop) => {
  const m =
    html.match(new RegExp(`<meta[^>]+(?:property|name)="${prop}"[^>]+content="([^"]*)"`, 'i')) ||
    html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${prop}"`, 'i'))
  return m ? decode(m[1]).trim() : ''
}

/**
 * @returns {Promise<null | { channelId: string, title: string, about: string, avatar: string, videos: {id: string, title: string}[] }>}
 */
export async function readChannel(url) {
  const path = channelPath(url)
  if (!path) return null
  const html = await get(`https://www.youtube.com${path}`)
  if (!html) return null
  const id =
    html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ||
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1] ||
    html.match(/"channelId":"(UC[\w-]{22})"/)?.[1]
  if (!id) return null

  const avatar = meta(html, 'og:image')
  const about = meta(html, 'og:description')
  const title = meta(html, 'og:title')

  const videos = []
  const xml = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`)
  if (xml) {
    for (const entry of xml.split('<entry>').slice(1)) {
      const vid = entry.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1]
      const vt = entry.match(/<title>([^<]*)<\/title>/)?.[1]
      if (vid) videos.push({ id: vid, title: vt ? decode(vt).slice(0, 120) : '' })
      if (videos.length === 3) break
    }
  }
  return { channelId: id, title, about, avatar, videos }
}

/** 프로필 사진 바이트 — 유튜브 사진 서버에서 온 것만, 크기를 넘으면 버립니다 */
export async function readAvatar(src) {
  let u
  try {
    u = new URL(src)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || !AVATAR_HOSTS.includes(u.hostname)) return null
  const bytes = await get(u.href, { binary: true })
  if (!bytes || bytes.length > AVATAR_MAX) return null
  return bytes
}
