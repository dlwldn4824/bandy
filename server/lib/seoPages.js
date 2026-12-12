import { getAdminDb } from './firebaseAdmin.js'
import {
  CLUB_CATEGORIES,
  CLUBS_COLLECTION,
  CLUB_EVENTS_COLLECTION,
  serializeClub,
  serializeClubEvent,
} from './bandyCore.js'

/**
 * 검색 로봇에게 보여 줄 문서들.
 *
 * 앱 화면(/ui/...)은 자바스크립트로 그려집니다. 네이버 로봇(Yeti)은
 * 자바스크립트를 거의 돌리지 않아서 동아리와 공연 화면이 빈 페이지로
 * 보였고, 사이트맵에는 소개와 약관 여섯 장만 있었습니다. 그래서
 * 「광운대 밴드 동아리」를 찾아도 밴디의 동아리 화면은 나올 수 없었습니다.
 *
 * vercel.json 이 로봇의 요청만 여기로 돌려보냅니다. 사람은 그대로 앱을
 * 받습니다. 담는 내용은 앱 화면에 보이는 것과 같아야 합니다. 로봇에게만
 * 다른 글을 보이면 검색 엔진이 속임수로 봅니다.
 */

export const SITE = 'https://www.hibandy.com'
const FALLBACK_IMAGE = `${SITE}/og-bandy.png`

export const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** JSON-LD 를 <script> 안에 넣을 때 `</script>` 로 끊기지 않게 */
export function jsonLd(value) {
  return `<script type="application/ld+json">${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`
}

/** 우리가 짓는 id 모양만 받습니다 */
function cleanId(value) {
  const id = String(value ?? '').trim()
  return /^[A-Za-z0-9가-힣_.-]{1,120}$/.test(id) ? id : ''
}

/** 서울 시간의 ISO 8601 (`2026-12-26T18:30:00+09:00`). 구글 이벤트 결과가 이 모양을 씁니다 */
function isoInSeoul(ms) {
  if (!ms) return ''
  const d = new Date(ms + 9 * 60 * 60 * 1000)
  return `${d.toISOString().slice(0, 19)}+09:00`
}

const DAYS = ['일', '월', '화', '수', '목', '금', '토']
function dateInSeoul(ms) {
  if (!ms) return ''
  const d = new Date(ms + 9 * 60 * 60 * 1000)
  const hm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()} (${DAYS[d.getUTCDay()]}) ${hm}`
}

/**
 * 공연 하나를 schema.org Event 로. 구글은 이걸 읽어 검색 결과에 날짜와
 * 장소를 붙인 「이벤트」 칸을 만듭니다.
 */
export function eventJsonLd(event, url, image) {
  if (!event?.startsAt) return null
  const organizers = [
    { clubName: event.clubName, clubId: event.clubId },
    ...(event.coHosts ?? []),
  ].filter((c) => c.clubName)
  return {
    '@context': 'https://schema.org',
    '@type': 'MusicEvent',
    name: event.title,
    startDate: isoInSeoul(event.startsAt),
    eventStatus:
      event.stage === 'cancelled' ? 'https://schema.org/EventCancelled' : 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url,
    image: [image || FALLBACK_IMAGE],
    ...(event.description ? { description: String(event.description).slice(0, 500) } : {}),
    location: {
      '@type': 'Place',
      name: event.venueName || '공연장',
      ...(event.venueAddress
        ? { address: { '@type': 'PostalAddress', streetAddress: event.venueAddress, addressCountry: 'KR' } }
        : {}),
    },
    organizer: organizers.map((c) => ({
      '@type': 'Organization',
      name: c.clubName,
      ...(c.clubId ? { url: `${SITE}/ui/club/${encodeURIComponent(c.clubId)}` } : {}),
    })),
    performer: organizers.map((c) => ({ '@type': 'MusicGroup', name: c.clubName })),
    offers: {
      '@type': 'Offer',
      url,
      price: String(event.price || 0),
      priceCurrency: 'KRW',
      availability:
        event.stage === 'selling' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
    },
  }
}

/** 공개해도 되는 공연인지 — 초안은 주소를 알아도 없는 것으로 칩니다 */
function isPublicShow(event) {
  return event && event.stage !== 'draft'
}

function page({ title, description, url, image, body, ld }) {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<link rel="canonical" href="${esc(url)}" />
<meta name="description" content="${esc(description)}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="BANDY" />
<meta property="og:locale" content="ko_KR" />
<meta property="og:url" content="${esc(url)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:image" content="${esc(image || FALLBACK_IMAGE)}" />
<meta name="twitter:card" content="summary_large_image" />
${ld ? jsonLd(ld) : ''}
</head>
<body>
${body}
</body>
</html>
`
}

/** `/api/club-preview/:clubId` — 동아리 화면을 로봇에게 */
export async function handleClubPreviewRequest(req, res, clubId, db) {
  let raw = String(clubId ?? '')
  try {
    raw = decodeURIComponent(raw)
  } catch {
    /* 이미 풀린 주소 */
  }
  const id = cleanId(raw)
  const store = db ?? getAdminDb()
  let club = null
  let shows = []
  try {
    const snap = id ? await store.collection(CLUBS_COLLECTION).doc(id).get() : null
    if (snap?.exists) {
      club = serializeClub(snap.id, snap.data())
      const evs = await store.collection(CLUB_EVENTS_COLLECTION).where('clubId', '==', id).limit(40).get()
      shows = evs.docs
        .map((d) => serializeClubEvent(d.id, d.data()))
        .filter(isPublicShow)
        .sort((a, b) => (b.startsAt || 0) - (a.startsAt || 0))
        .slice(0, 20)
    }
  } catch {
    club = null
  }

  const url = id ? `${SITE}/ui/club/${encodeURIComponent(id)}` : `${SITE}/ui/clubs`
  if (!club) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600')
    return res.status(404).send(
      page({ title: 'BANDY · 밴디', description: '대학 밴드 동아리 공연을 찾고 예매합니다.', url, body: '<h1>동아리를 찾을 수 없습니다</h1>' }),
    )
  }

  // 「기타」 는 악기 이름으로 읽혀서(기타 동아리) 갈래를 붙이지 않습니다
  const label = CLUB_CATEGORIES.find((c) => c.id === club.category)?.label || '밴드'
  const kind = label === '기타' ? '동아리' : `${label} 동아리`
  const title = `${club.name}${club.university ? ` · ${club.university}` : ''} ${kind} | BANDY`
  const description =
    [club.tagline, club.intro].map((s) => String(s || '').trim()).find(Boolean)?.slice(0, 160) ||
    `${club.university || ''} ${club.name} ${kind}의 공연과 소식을 밴디에서 볼 수 있습니다.`.trim()

  const showItems = shows
    .map((s) => {
      const showUrl = `${SITE}/ui/show/${encodeURIComponent(s.id)}`
      const meta = [dateInSeoul(s.startsAt), s.venueName].filter(Boolean).join(' · ')
      return `<li><a href="${esc(showUrl)}">${esc(s.title)}</a>${meta ? ` <span>${esc(meta)}</span>` : ''}</li>`
    })
    .join('\n')

  const body = `<h1>${esc(club.name)}</h1>
<p>${esc([club.university, kind, club.foundedYear ? `${club.foundedYear}년 창단` : '', club.memberCount ? `부원 ${club.memberCount}명` : ''].filter(Boolean).join(' · '))}</p>
${club.tagline ? `<p>${esc(club.tagline)}</p>` : ''}
${club.intro ? `<p>${esc(club.intro)}</p>` : ''}
${showItems ? `<h2>공연</h2>\n<ul>\n${showItems}\n</ul>` : ''}
<p><a href="${esc(url)}">밴디에서 보기</a></p>`

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'MusicGroup',
    name: club.name,
    url,
    description,
    ...(club.university ? { memberOf: { '@type': 'CollegeOrUniversity', name: club.university } } : {}),
    ...(club.foundedYear ? { foundingDate: String(club.foundedYear) } : {}),
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600')
  return res.status(200).send(page({ title, description, url, body, ld }))
}

/** 바뀌지 않는 공개 페이지. 약관류는 빌드 때 정적 HTML 로 찍힙니다 */
const STATIC_PAGES = [
  { loc: '/', priority: '1.0', changefreq: 'weekly' },
  { loc: '/brand', priority: '0.9', changefreq: 'weekly' },
  { loc: '/ui/clubs', priority: '0.8', changefreq: 'daily' },
  { loc: '/privacy', priority: '0.3', changefreq: 'yearly' },
  { loc: '/terms', priority: '0.3', changefreq: 'yearly' },
  { loc: '/refund', priority: '0.3', changefreq: 'yearly' },
  { loc: '/account-deletion', priority: '0.3', changefreq: 'yearly' },
]

function lastmod(ms) {
  return ms ? `<lastmod>${new Date(ms).toISOString().slice(0, 10)}</lastmod>` : ''
}

/**
 * `/sitemap.xml` — 동아리와 공연을 데이터에서 바로 뽑습니다. 손으로 고치는
 * 정적 파일이었을 때는 새 동아리가 생겨도 검색 엔진이 알 길이 없었습니다.
 */
export async function handleSitemapRequest(req, res, db) {
  const store = db ?? getAdminDb()
  const urls = STATIC_PAGES.map(
    (p) => `<url><loc>${SITE}${p.loc}</loc><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`,
  )
  try {
    const [clubs, events] = await Promise.all([
      store.collection(CLUBS_COLLECTION).limit(2000).get(),
      store.collection(CLUB_EVENTS_COLLECTION).limit(2000).get(),
    ])
    for (const d of clubs.docs) {
      const ms = serializeClub(d.id, d.data()).updatedAt
      urls.push(
        `<url><loc>${SITE}/ui/club/${esc(encodeURIComponent(d.id))}</loc>${lastmod(ms)}<changefreq>weekly</changefreq><priority>0.7</priority></url>`,
      )
    }
    for (const d of events.docs) {
      const event = serializeClubEvent(d.id, d.data())
      if (!isPublicShow(event)) continue
      urls.push(
        `<url><loc>${SITE}/ui/show/${esc(encodeURIComponent(d.id))}</loc>${lastmod(event.updatedAt)}<changefreq>daily</changefreq><priority>0.6</priority></url>`,
      )
    }
  } catch (error) {
    console.error('sitemap failed', error?.message || error)
  }

  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400')
  return res
    .status(200)
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`)
}
