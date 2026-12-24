import crypto from 'crypto'
import { storageUrlFor } from './posterUpload.js'

/**
 * 공연에 딸린 것 — 굿즈 · 음료, 앵콜 곡 투표.
 *
 * 공연 문서의 `shop` 과 `encore` 칸입니다. 공연 정보(제목 · 일시 · 공연장)와
 * 따로 고칩니다. 같은 칸으로 받으면 이 칸을 모르는 화면이 공연을 고칠 때마다
 * 지워집니다.
 */

export const SHOP_MAX = 30
export const ENCORE_SONGS_MAX = 60
const KINDS = ['goods', 'drink']

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

function count(value, max) {
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(n, max)
}

/**
 * 굿즈 · 음료 목록을 다듬습니다.
 *
 * - 이름이 없는 줄은 버립니다
 * - 그림은 **우리 저장소의 이 동아리 칸**에 올린 것만 받습니다. 아무 주소나
 *   받아 두면 남의 서버 그림이 관객 화면에서 열립니다
 * - 수량을 안 적었으면 `null` 입니다. 0 은 「다 나감」 이라 뜻이 다릅니다
 */
export function cleanShop(list, clubId) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const name = text(raw.name, 40)
    if (!name) continue
    let id = /^[A-Za-z0-9_-]{1,24}$/.test(String(raw.id ?? '')) ? String(raw.id) : ''
    if (!id || seen.has(id)) id = crypto.randomBytes(6).toString('hex')
    seen.add(id)
    const stockGiven = raw.stock !== null && raw.stock !== undefined && raw.stock !== ''
    out.push({
      id,
      kind: KINDS.includes(raw.kind) ? raw.kind : 'goods',
      name,
      price: count(raw.price, 1_000_000),
      stock: stockGiven ? count(raw.stock, 100_000) : null,
      image: storageUrlFor(raw.image, clubId),
    })
    if (out.length >= SHOP_MAX) break
  }
  return out
}

/** 밖으로 내보낼 때 — 저장된 값을 그대로 믿지 않고 모양을 맞춥니다 */
export function shopOf(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((item) => item && typeof item === 'object' && typeof item.name === 'string' && item.name)
    .slice(0, SHOP_MAX)
    .map((item) => ({
      id: String(item.id ?? ''),
      kind: KINDS.includes(item.kind) ? item.kind : 'goods',
      name: item.name,
      price: count(item.price, 1_000_000),
      stock: item.stock === null || item.stock === undefined ? null : count(item.stock, 100_000),
      image: typeof item.image === 'string' ? item.image : '',
    }))
}

/**
 * 재고를 얼마나 움직일지 — 품목 id → 개수. 양수면 가져가고, 음수면 돌려줍니다.
 *
 * `had` 는 이 예매가 이미 쥐고 있던 것, `want` 는 이번에 담은 것입니다.
 * 매수만 고친 재예매에서 맥주 2잔을 3잔으로 바꾸면 1잔만 더 가져갑니다.
 */
export function stockDelta(had = [], want = []) {
  const d = new Map()
  for (const a of want) d.set(a.id, (d.get(a.id) || 0) + a.qty)
  for (const a of had) d.set(a.id, (d.get(a.id) || 0) - a.qty)
  return d
}

/** 가져간 만큼을 되돌릴 때 */
export const negate = (delta) => new Map([...delta].map(([id, n]) => [id, -n]))

/**
 * 판매 목록의 재고를 움직입니다. 수량을 안 적은 품목(`stock: null`)은 세지
 * 않습니다 — 「얼마든지」 입니다. 지운 품목은 건드리지 않습니다.
 *
 * 모자라면 `short` 에 그 품목이 옵니다. 그때는 아무것도 적지 않아야 합니다.
 */
export function takeStock(shop, delta) {
  let changed = false
  let short = null
  const next = shop.map((item) => {
    const d = delta.get(item.id) || 0
    if (!d || item.stock === null) return item
    const left = item.stock - d
    if (left < 0 && d > 0) short = short || item
    changed = true
    return { ...item, stock: Math.max(0, left) }
  })
  return { shop: next, changed, short }
}

/** 「1부」 「앵콜」 같은 줄은 곡이 아니라 구분 줄입니다 (화면의 `setlistRows` 와 같은 규칙) */
const PART = /^(\d+\s*부|앵콜|앙코르|encore|인터미션|intermission|오프닝|opening)$/i
/** 운영진이 이름을 직접 붙인 구역 — 「[첫 무대]」 */
const NAMED = /^\[.+\]$/

/**
 * 셋리스트의 곡 — 앵콜 투표의 후보입니다.
 *
 * 후보를 따로 적게 했더니 셋리스트와 같은 곡을 한 번 더 옮겨 적어야 했습니다.
 * 이제 후보는 기본으로 셋리스트 전체이고, 운영진은 뺄 곡만 고릅니다. 셋리스트를
 * 고치면 후보도 같이 바뀝니다.
 */
export function songsOfSetlist(setlist) {
  const songs = []
  for (const raw of String(setlist || '').split('\n')) {
    const line = raw.trim()
    if (!line || PART.test(line) || NAMED.test(line)) continue
    const song = line.replace(/^(\d+[.)]|[*•·-])\s+/, '').slice(0, 60)
    if (song && !songs.includes(song)) songs.push(song)
    if (songs.length >= ENCORE_SONGS_MAX) break
  }
  return songs
}

/** 뺀 곡 — 셋리스트에 있는 곡만 받습니다 */
function excludedOf(value, all) {
  const list = Array.isArray(value) ? value : []
  return all.filter((song) => list.includes(song))
}

/**
 * 적어 두는 것은 켰는지, 뺀 곡, 결과를 공개했는지입니다. 켜려면 남는 곡이 둘은
 * 있어야 합니다. `excluded` · `revealed` 를 안 보내면 전에 둔 그대로 둡니다
 * (토글 하나만 누른 때).
 */
export function cleanEncore(value, setlist, before) {
  const all = songsOfSetlist(setlist)
  const on = value?.on === true
  const excluded = excludedOf(Array.isArray(value?.excluded) ? value.excluded : before?.excluded, all)
  const revealed = typeof value?.revealed === 'boolean' ? value.revealed : before?.revealed === true
  if (on && all.length - excluded.length < 2) return { error: 'encore_needs_songs' }
  return { encore: { on, excluded, revealed } }
}

/**
 * 읽을 때 — 후보는 그때의 셋리스트에서 뺀 곡을 지운 것입니다.
 * `all` 은 운영진 화면이 곡마다 「제외」 를 보여 주는 데 씁니다.
 */
export function encoreOf(value, setlist) {
  const all = songsOfSetlist(setlist)
  const excluded = excludedOf(value?.excluded, all)
  const songs = all.filter((song) => !excluded.includes(song))
  return { on: value?.on === true && songs.length >= 2, songs, all, excluded, revealed: value?.revealed === true }
}

/** 표를 셉니다. 후보에서 빠진 곡에 던진 표는 세지 않습니다 */
export function tallyEncore(songs, votes) {
  const counts = new Map(songs.map((song) => [song, 0]))
  for (const vote of votes) {
    if (counts.has(vote)) counts.set(vote, counts.get(vote) + 1)
  }
  const rows = songs.map((song) => ({ song, count: counts.get(song) }))
  return { rows, total: rows.reduce((sum, row) => sum + row.count, 0) }
}
