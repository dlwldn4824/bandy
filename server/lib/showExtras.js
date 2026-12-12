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
export const ENCORE_SONGS_MAX = 10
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
 * 앵콜 곡 투표 설정을 다듬습니다. 후보는 한 줄에 한 곡, 같은 곡은 한 번만.
 *
 * 켜려면 후보가 둘은 있어야 합니다. 하나뿐이면 고를 것이 없습니다.
 */
export function cleanEncore(value) {
  const songs = []
  for (const raw of Array.isArray(value?.songs) ? value.songs : []) {
    const song = text(raw, 60)
    if (song && !songs.includes(song)) songs.push(song)
    if (songs.length >= ENCORE_SONGS_MAX) break
  }
  const on = value?.on === true
  if (on && songs.length < 2) return { error: 'encore_needs_songs' }
  return { encore: { on, songs } }
}

export function encoreOf(value) {
  const songs = Array.isArray(value?.songs) ? value.songs.filter((s) => typeof s === 'string' && s) : []
  return { on: value?.on === true && songs.length >= 2, songs: songs.slice(0, ENCORE_SONGS_MAX) }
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
