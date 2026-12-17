import { getAdminDb } from './firebaseAdmin.js'
import { CLUB_EVENTS_COLLECTION, serializeClubEvent } from './bandyCore.js'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { storageUrlFor } from './posterUpload.js'
import { renderShowCard, CARD, CARD_LAYOUT } from './ogCard.js'
import { eventJsonLd, jsonLd } from './seoPages.js'

/**
 * 공연 링크의 미리보기 — 카카오톡 · 문자 · 인스타 DM 에 링크를 붙였을 때 뜨는 그림과 글.
 *
 * 메신저는 링크를 받으면 그 주소를 한 번 읽어 가서 `og:` 로 적힌 제목 · 설명 ·
 * 그림을 보여 줍니다. 자바스크립트는 돌리지 않습니다. 우리 화면은 전부
 * 자바스크립트로 그려서, 어느 공연 링크를 보내도 「BANDY · 밴디」 와 로고만
 * 떴습니다.
 *
 * 그래서 읽어 가는 쪽이 메신저일 때만(`vercel.json` 이 가립니다) 이 파일이
 * 그 공연의 제목 · 일시 · 포스터를 적은 짧은 문서를 내줍니다. 사람에게는
 * 지금처럼 앱 화면이 열립니다.
 *
 * 그림은 포스터를 통째로 올린 **티켓 모양 가로 카드**입니다(`ogCard.js`).
 * 포스터를 그대로 주면 메신저가 가로로 잘라서 세로 포스터는 가운데만
 * 보입니다. 카드를 못 그리면 포스터 그대로, 포스터가 없으면 밴디 기본
 * 그림을 내줍니다.
 */

const SITE = 'https://www.hibandy.com'
const FALLBACK_IMAGE = `${SITE}/og-bandy.png`

const DAYS = ['일', '월', '화', '수', '목', '금', '토']

/** `12.26 (토) 18:30` — 서버 시계가 어디에 있든 한국 시간으로 적습니다 */
export function whenInSeoul(ms) {
  if (!ms) return ''
  const d = new Date(ms + 9 * 60 * 60 * 1000)
  const hm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()} (${DAYS[d.getUTCDay()]}) ${hm}`
}

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** 주소에 실려 온 공연 id — 우리가 짓는 모양(영문 · 숫자 · 한글 · `-` `_`)만 받습니다 */
function cleanId(value) {
  const id = String(value ?? '').trim()
  return /^[A-Za-z0-9가-힣_-]{1,120}$/.test(id) ? id : ''
}

/**
 * 누구에게나 보여도 되는 공연만 읽습니다. 초안은 주소를 알아도 없는 것으로
 * 칩니다 — 미리보기로 제목과 포스터가 새면 「우리만 봅니다」 가 거짓말이 됩니다.
 */
async function readOpenShow(db, eventId) {
  const id = cleanId(eventId)
  if (!id) return null
  const snap = await db.collection(CLUB_EVENTS_COLLECTION).doc(id).get()
  if (!snap.exists) return null
  const event = serializeClubEvent(snap.id, snap.data())
  if (event.stage === 'draft') return null
  return event
}

/** 우리 저장소에 올린 포스터만 씁니다. 없으면 밴디 기본 그림 */
function posterOf(event) {
  return (event && storageUrlFor(event.poster, event.clubId)) || ''
}

/** 포스터가 바뀌면 그림 주소도 바뀌게 — 메신저와 CDN 이 옛 그림을 들고 있지 않도록 */
function versionOf(poster) {
  return createHash('sha1').update(`${CARD_LAYOUT}:${poster}`).digest('hex').slice(0, 10)
}

/** 미리보기 그림 주소. 포스터가 없으면 밴디 기본 그림 */
function cardUrl(id, poster) {
  return poster ? `${SITE}/api/og/${encodeURIComponent(id)}?v=${versionOf(poster)}` : FALLBACK_IMAGE
}

/** 포스터를 받아 옵니다. 너무 크거나 오래 걸리면 그만둡니다 */
async function fetchPoster(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
  if (!res.ok) throw new Error(`poster ${res.status}`)
  if (Number(res.headers.get('content-length') || 0) > 8_000_000) throw new Error('poster too large')
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length === 0 || bytes.length > 8_000_000) throw new Error('poster size')
  return bytes
}

/**
 * `/api/og/:eventId` — 그 공연의 미리보기 카드(1200×630 JPEG).
 *
 * `draw` 는 시험에서 갈아 끼우는 자리입니다. 평소에는 `sharp` 를 여기서
 * 불러옵니다 — 맨 위에서 불러오면 이 도구가 없는 자리에서 API 전체가 죽습니다.
 */
export async function handleOgTicketRequest(req, res, eventId, db, draw) {
  if (!cleanId(eventId)) {
    return res.status(400).json({ ok: false, error: 'event_id_required' })
  }
  let poster = ''
  try {
    poster = posterOf(await readOpenShow(db ?? getAdminDb(), eventId))
  } catch {
    poster = ''
  }
  if (!poster) {
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600')
    return res.redirect(302, FALLBACK_IMAGE)
  }

  try {
    const render =
      draw ??
      (async (bytes) => {
        const { default: sharp } = await import('sharp')
        return renderShowCard(sharp, bytes)
      })
    const card = await render(await fetchPoster(poster))
    res.setHeader('Content-Type', 'image/jpeg')
    // 주소에 포스터 판(`v`)이 붙어 있으면 그 그림은 바뀌지 않습니다 — 오래 둡니다
    res.setHeader(
      'Cache-Control',
      req?.query?.v
        ? 'public, max-age=86400, s-maxage=2592000, immutable'
        : 'public, max-age=300, s-maxage=600, stale-while-revalidate=3600',
    )
    return res.status(200).send(card)
  } catch (e) {
    console.error('og card failed', e?.message || e)
    // 카드를 못 그렸으면 포스터 그대로 — 가운데만 보이더라도 로고보다 낫습니다
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60')
    return res.redirect(302, poster)
  }
}

/** `/api/show-preview/:eventId` — 메신저가 읽어 가는 짧은 문서 */
export async function handleShowPreviewRequest(req, res, eventId, db) {
  const id = cleanId(eventId)
  let event = null
  try {
    event = id ? await readOpenShow(db ?? getAdminDb(), id) : null
  } catch {
    event = null
  }

  const url = id ? `${SITE}/ui/show/${encodeURIComponent(id)}` : `${SITE}/ui`
  const title = event?.title ? `${event.title} · BANDY` : 'BANDY · 밴디'
  const host = [event?.clubName, ...(event?.coHosts ?? []).map((c) => c.clubName)].filter(Boolean).join(' × ')
  const description = event
    ? [whenInSeoul(event.startsAt), event.venueName, host].filter(Boolean).join(' · ')
    : '대학 밴드 동아리 공연을 찾고 예매합니다.'
  const poster = posterOf(event)
  const image = cardUrl(id, poster)
  // 구글은 이걸 읽어 검색 결과에 날짜와 장소가 붙은 「이벤트」 칸을 만듭니다
  const ld = event ? eventJsonLd(event, url, image) : null

  const html = `<!doctype html>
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
<meta property="og:image" content="${esc(image)}" />${poster ? `
<meta property="og:image:width" content="${CARD.w}" />
<meta property="og:image:height" content="${CARD.h}" />` : ''}
<meta property="og:image:alt" content="${esc(event?.title || 'BANDY')}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${esc(image)}" />
${ld ? jsonLd(ld) : ''}
</head>
<body>
<h1>${esc(event?.title || 'BANDY')}</h1>
<p>${esc(description)}</p>
${event?.venueAddress ? `<p>${esc(event.venueAddress)}</p>` : ''}
${event?.description ? `<p>${esc(String(event.description).slice(0, 2000))}</p>` : ''}
${event?.clubId ? `<p><a href="${esc(`${SITE}/ui/club/${encodeURIComponent(event.clubId)}`)}">${esc(event.clubName || '동아리')}</a></p>` : ''}
<p><a href="${esc(url)}">공연 보기</a></p>
</body>
</html>
`
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  // 포스터나 일시를 고치면 십 분 안에 새 미리보기가 나갑니다
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600')
  return res.status(event || !id ? 200 : 404).send(html)
}
