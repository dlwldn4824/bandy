import { Buffer } from 'node:buffer'
import { LOGO_PNG_BASE64 } from './ogLogo.js'

/**
 * 공연 링크 미리보기에 쓰는 가로 카드 (1200×630) — 티켓 모양.
 *
 * 메신저는 미리보기 그림을 가로로 잘라 보여 줍니다. 세로 포스터를 그대로
 * 주면 가운데만 남고 위아래가 잘립니다. 그래서 포스터를 **통째로** 티켓
 * 왼쪽에 올리고, 남는 자리는 같은 포스터를 흐리게 깔아 채웁니다.
 *
 * 세로 포스터는 **눕혀서**(시계 반대 방향 90° — 포스터 위가 왼쪽) 넣습니다. 세워 넣으면 가로 칸의
 * 가운데 3분의 1만 차고 양옆이 흐린 바탕이었습니다. 눕히면 칸을 거의 다
 * 채웁니다. 칸과 비율이 조금 다르면(12% 이하) 가장자리를 살짝 잘라 꽉
 * 채우고, 더 다르면 자르지 않고 통째로 넣습니다.
 *
 * 글자는 그리지 않습니다. 제목 · 일시 · 공연장은 메신저가 그림 아래에 글로
 * 보여 주고, 서버에는 한글 글꼴이 없어 그리면 네모로 깨집니다.
 */

export const CARD = { w: 1200, h: 630 }

/** 카드 모양이 바뀌면 올립니다 — 그림 주소(`?v=`)에 섞여 메신저 · CDN 이 옛 카드를 버립니다 */
export const CARD_LAYOUT = '3'

/** 칸과 비율이 이만큼까지 다르면 잘라서 꽉 채웁니다 */
const MAX_CROP = 0.12

/** 티켓의 자리 */
const T = { x: 70, y: 55, w: 1060, h: 520, r: 30 }
/** 절취선 — 왼쪽이 포스터, 오른쪽이 꼬리표 */
const CUT = T.x + 740
/** 포스터가 들어가는 칸 */
const PANEL = { x: T.x + 26, y: T.y + 26, w: 688, h: 468, r: 18 }

const svg = (body, w = CARD.w, h = CARD.h) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)

/** 둥근 네모로 오려 냅니다 */
async function rounded(sharp, input, w, h, r) {
  return sharp(input)
    .composite([{ input: svg(`<rect width="${w}" height="${h}" rx="${r}" ry="${r}" fill="#fff"/>`, w, h), blend: 'dest-in' }])
    .png()
    .toBuffer()
}

/** 꼬리표 아래의 줄무늬 — 표처럼 보이게 하는 장식입니다. 읽히는 값이 아닙니다 */
function stripes() {
  const widths = [4, 2, 6, 2, 3, 5, 2, 4, 2, 6, 3, 2, 5, 2, 4, 3, 6, 2, 3, 4, 2, 5]
  const gap = 4
  const total = widths.reduce((sum, w) => sum + w + gap, -gap)
  // 꼬리표 가운데에 맞춥니다
  let x = Math.round(CUT + (T.x + T.w - CUT) / 2 - total / 2)
  let out = ''
  for (const [i, w] of widths.entries()) {
    if (i % 2 === 0) out += `<rect x="${x}" y="${T.y + T.h - 96}" width="${w}" height="44" fill="#17181c"/>`
    x += w + gap
  }
  return out
}

/**
 * 포스터 바이트를 받아 카드 JPEG 를 돌려줍니다.
 * `sharp` 는 부르는 쪽이 넘깁니다 — 이 도구가 없는 자리에서도 나머지 API 가 죽지 않게.
 */
export async function renderShowCard(sharp, posterBytes) {
  // 사진 방향(EXIF)을 먼저 바로잡고, 세로면 눕힙니다. sharp 는 한 번에 한 번만 돌려서 두 번에 나눕니다
  const upright = await sharp(posterBytes, { failOn: 'none', limitInputPixels: 60_000_000 })
    .rotate()
    .png()
    .toBuffer({ resolveWithObject: true })
  const portrait = upright.info.height > upright.info.width
  const laid = portrait ? await sharp(upright.data).rotate(270).png().toBuffer() : upright.data
  const open = () => sharp(laid)

  // 바탕 — 같은 포스터를 흐리고 어둡게
  const backdrop = await open()
    .resize(CARD.w, CARD.h, { fit: 'cover' })
    .blur(30)
    .modulate({ brightness: 0.5, saturation: 1.1 })
    .toBuffer()

  // 티켓 — 흰 종이에 위아래 반달 홈
  const ticket = svg(`
    <defs><mask id="m">
      <rect x="${T.x}" y="${T.y}" width="${T.w}" height="${T.h}" rx="${T.r}" ry="${T.r}" fill="#fff"/>
      <circle cx="${CUT}" cy="${T.y}" r="24" fill="#000"/>
      <circle cx="${CUT}" cy="${T.y + T.h}" r="24" fill="#000"/>
    </mask></defs>
    <rect x="${T.x}" y="${T.y}" width="${T.w}" height="${T.h}" fill="#ffffff" mask="url(#m)"/>
    <line x1="${CUT}" y1="${T.y + 44}" x2="${CUT}" y2="${T.y + T.h - 44}" stroke="#d5d7dc" stroke-width="3" stroke-dasharray="10 10"/>
    ${stripes()}
  `)

  // 포스터 칸 — 흐린 포스터를 깔고 그 위에 포스터를 통째로
  const panel = await rounded(
    sharp,
    await open().resize(PANEL.w, PANEL.h, { fit: 'cover' }).blur(20).modulate({ brightness: 0.72 }).png().toBuffer(),
    PANEL.w,
    PANEL.h,
    PANEL.r,
  )
  const lw = portrait ? upright.info.height : upright.info.width
  const lh = portrait ? upright.info.width : upright.info.height
  const ratio = lw / lh
  const panelRatio = PANEL.w / PANEL.h
  const crop = 1 - Math.min(ratio, panelRatio) / Math.max(ratio, panelRatio)
  const fitted = await open()
    .resize(PANEL.w, PANEL.h, { fit: crop <= MAX_CROP ? 'cover' : 'inside' })
    .png()
    .toBuffer({ resolveWithObject: true })
  const fw = fitted.info.width
  const fh = fitted.info.height
  // 칸을 꽉 채우면 칸의 둥근 모서리를 그대로, 아니면 조금만 둥글립니다
  const whole = await rounded(sharp, fitted.data, fw, fh, fw === PANEL.w && fh === PANEL.h ? PANEL.r : 10)

  const logo = Buffer.from(LOGO_PNG_BASE64, 'base64')
  const logoMeta = await sharp(logo).metadata()
  const stubCenter = CUT + (T.x + T.w - CUT) / 2

  return sharp(backdrop)
    .composite([
      { input: ticket, left: 0, top: 0 },
      { input: panel, left: PANEL.x, top: PANEL.y },
      { input: whole, left: Math.round(PANEL.x + (PANEL.w - fw) / 2), top: Math.round(PANEL.y + (PANEL.h - fh) / 2) },
      {
        input: logo,
        left: Math.round(stubCenter - (logoMeta.width ?? 220) / 2),
        top: Math.round(T.y + T.h / 2 - (logoMeta.height ?? 74) / 2 - 30),
      },
    ])
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer()
}
