/**
 * 공연 자리 세기 — 여덟 칸에 나눠 셉니다.
 *
 * 전에는 예매 수를 공연 문서 하나(`reservedCount`)에 셌습니다. 예매 하나가
 * 그 문서를 잠그고 고쳐야 다음 예매가 들어갈 수 있어서, 예매가 열리는 순간
 * 수백 명이 누르면 줄을 서다 시간이 다 돼 오류를 봤습니다.
 *
 * 이제 자리를 여덟 칸(`eventSeatShards`)에 나눠 셉니다. 남은 자리를 칸마다
 * 똑같이 나눠 주고, 예매는 아무 칸 하나만 잠급니다. 그 칸이 차면 다음 칸으로
 * 갑니다. 한 칸에 다 안 들어가는 예매(마지막 몇 자리)만 여덟 칸을 다 보고
 * 나눠 담습니다.
 *
 * 예매에는 어느 칸에 앉았는지(`seatShards`, 한 자리에 하나씩)를 적어 둡니다.
 * 취소하면 그 칸에서 뺍니다. 이 방식 전에 들어온 예매에는 그 기록이 없습니다.
 * 그 자리는 공연 문서의 `seatBase` 에 남아 있고, 취소하면 거기서 뺍니다.
 *
 * 공연 문서의 `reservedCount` 는 이제 화면에 보여 주는 합계입니다
 * (`seatBase` + 여덟 칸). 예매가 끝날 때마다 맞춰 적습니다.
 */

export const SEAT_SHARDS = 8
export const SEAT_SHARDS_COLLECTION = 'eventSeatShards'
const CLUB_EVENTS = 'clubEvents'
/** 합계를 다시 적는 간격. 몰릴 때 공연 문서 하나에 쓰기가 몰리지 않게 합니다 */
const SYNC_GAP_MS = 1500

const range = () => Array.from({ length: SEAT_SHARDS }, (_, i) => i)
const whole = (v) => Math.max(0, Math.floor(Number(v) || 0))
const shardRef = (db, eventId, i) => db.collection(SEAT_SHARDS_COLLECTION).doc(`${eventId}__s${i}`)
const countOf = (snap) => (snap.exists ? whole(snap.data()?.count) : 0)

/** 칸에 안 담긴 자리 — 이 방식 전에 들어온 예매들입니다 */
export function seatBaseOf(eventData) {
  return whole(eventData?.seatBase !== undefined ? eventData.seatBase : eventData?.reservedCount)
}

/** 칸마다 받을 수 있는 자리. 정원이 없으면 `null`(얼마든지) */
function capsOf(capacity, base) {
  if (!(capacity > 0)) return null
  const room = Math.max(0, capacity - base)
  return range().map((i) => Math.floor(room / SEAT_SHARDS) + (i < room % SEAT_SHARDS ? 1 : 0))
}

/** 예매가 앉은 칸들. 기록이 없으면(옛 예매) `null` */
export function seatsHeld(data) {
  if (!Array.isArray(data?.seatShards)) return null
  return data.seatShards.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < SEAT_SHARDS)
}

const holding = (existing) => Boolean(existing) && existing.status === 'reserved'

function shuffled() {
  const list = range()
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

/**
 * 자리를 잡고 예매를 적습니다.
 *
 * `payloadFor(existing, seatShards)` 가 적을 예매를 만듭니다. 같은 트랜잭션
 * 안에서 부르므로 `existing` 은 그 순간의 예매입니다.
 *
 * @returns {Promise<{ ok: true, payload: object, existing: object|null, legacyFreed: number }
 *   | { error: 'sold_out', seatsLeft: number }>}
 */
export async function reserveSeats(db, { eventId, resRef, capacity, base, headcount, payloadFor }) {
  const caps = capsOf(capacity, base)
  for (const k of shuffled()) {
    const r = await db.runTransaction(async (tx) => {
      const resSnap = await tx.get(resRef)
      const ref = shardRef(db, eventId, k)
      const snap = await tx.get(ref)
      const existing = resSnap.exists ? resSnap.data() || {} : null
      // 이미 자리를 쥔 예매의 매수를 고치는 것 — 쥔 칸을 풀어야 해서 다 봅니다
      if (holding(existing)) return { across: true }
      const count = countOf(snap)
      if (caps && count + headcount > caps[k]) return { full: true }
      const payload = payloadFor(existing, Array(headcount).fill(k))
      tx.set(resRef, payload, { merge: true })
      tx.set(ref, { eventId, shard: k, count: count + headcount, updatedAt: new Date() }, { merge: true })
      return { ok: true, payload, existing }
    })
    if (r.ok) return { ...r, legacyFreed: 0 }
    if (r.across) break
  }
  return reserveAcross(db, { eventId, resRef, capacity, base, headcount, payloadFor })
}

/** 여덟 칸을 다 보고 나눠 담습니다 — 마지막 몇 자리와 매수 고치기에만 옵니다 */
function reserveAcross(db, { eventId, resRef, capacity, base, headcount, payloadFor }) {
  return db.runTransaction(async (tx) => {
    const resSnap = await tx.get(resRef)
    const refs = range().map((i) => shardRef(db, eventId, i))
    const snaps = []
    for (const ref of refs) snaps.push(await tx.get(ref))
    const existing = resSnap.exists ? resSnap.data() || {} : null

    const before = snaps.map(countOf)
    const counts = [...before]
    let legacyFreed = 0
    if (holding(existing)) {
      const held = seatsHeld(existing)
      if (held) for (const i of held) counts[i] = Math.max(0, counts[i] - 1)
      else legacyFreed = Math.max(1, whole(existing.headcount))
    }

    const caps = capsOf(capacity, base - legacyFreed)
    const room = counts.map((c, i) => (caps ? Math.max(0, caps[i] - c) : Infinity))
    const left = caps ? room.reduce((a, b) => a + b, 0) : Infinity
    if (left < headcount) return { error: 'sold_out', seatsLeft: left }

    const seats = []
    const order = range().sort((a, b) => room[b] - room[a])
    for (const i of order) {
      while (seats.length < headcount && room[i] > 0) {
        seats.push(i)
        room[i] -= 1
        counts[i] += 1
      }
    }

    const payload = payloadFor(existing, seats)
    tx.set(resRef, payload, { merge: true })
    counts.forEach((c, i) => {
      if (c !== before[i]) tx.set(refs[i], { eventId, shard: i, count: c, updatedAt: new Date() }, { merge: true })
    })
    return { ok: true, payload, existing, legacyFreed }
  })
}

/**
 * 예매를 지우거나 취소할 때 자리를 돌려놓을 준비 — 트랜잭션 안에서, 쓰기 전에 부릅니다.
 * 돌려준 값을 `applyRelease(tx, plan)` 에 넘기면 씁니다.
 */
export async function readRelease(tx, db, eventId, data) {
  if (!holding(data) && data?.status !== 'attended') return null
  const held = seatsHeld(data)
  if (held) {
    const minus = new Map()
    for (const i of held) minus.set(i, (minus.get(i) || 0) + 1)
    const shards = []
    // 칸 번호 순서로 잠급니다 — 둘이 서로 다른 순서로 잠그면 서로를 기다립니다
    for (const [i, n] of [...minus].sort((a, b) => a[0] - b[0])) {
      const ref = shardRef(db, eventId, i)
      shards.push({ ref, count: countOf(await tx.get(ref)), n })
    }
    return { shards }
  }
  // 옛 예매 — 공연 문서에 센 자리입니다
  const ref = db.collection(CLUB_EVENTS).doc(eventId)
  const snap = await tx.get(ref)
  if (!snap.exists) return null
  return { event: { ref, data: snap.data() || {}, n: Math.max(1, whole(data.headcount)) } }
}

export function applyRelease(tx, plan) {
  if (!plan) return
  for (const s of plan.shards || []) {
    tx.set(s.ref, { count: Math.max(0, s.count - s.n), updatedAt: new Date() }, { merge: true })
  }
  if (plan.event) {
    const { ref, data, n } = plan.event
    tx.set(
      ref,
      {
        ...(data.seatBase !== undefined ? { seatBase: Math.max(0, whole(data.seatBase) - n) } : {}),
        reservedCount: Math.max(0, whole(data.reservedCount) - n),
        updatedAt: new Date(),
      },
      { merge: true },
    )
  }
}

/** 지금 칸들에 담긴 자리 수 */
export async function shardSum(db, eventId) {
  const snaps = await Promise.all(range().map((i) => shardRef(db, eventId, i).get()))
  return snaps.reduce((a, s) => a + countOf(s), 0)
}

/** 공연 하나의 지금 예매 수 — 화면에 남은 자리를 정확히 보여 줄 때 */
export async function liveReserved(db, eventId, eventData) {
  return seatBaseOf(eventData) + (await shardSum(db, eventId))
}

/**
 * 공연 문서의 합계(`reservedCount`)를 맞춰 적습니다. 목록 화면이 이 값을 봅니다.
 *
 * 몰릴 때는 1.5초에 한 번만 적습니다. 공연 하나를 열면 그 자리에서 다시
 * 세므로(`liveReserved`) 예매 화면의 남은 자리는 늘 맞습니다.
 * `baseDelta` — 옛 예매의 매수를 고쳐 칸 밖의 자리가 줄었을 때.
 * 못 적어도 예매는 이미 끝났습니다. 던지지 않습니다.
 */
export async function syncSeatCount(db, eventId, { baseDelta = 0, force = false } = {}) {
  try {
    const ref = db.collection(CLUB_EVENTS).doc(eventId)
    if (baseDelta) {
      const sum = await shardSum(db, eventId)
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref)
        if (!snap.exists) return
        const base = Math.max(0, seatBaseOf(snap.data()) + baseDelta)
        tx.set(
          ref,
          { seatBase: base, shardSeats: sum, reservedCount: base + sum, seatsSyncedAt: Date.now() },
          { merge: true },
        )
      })
      return
    }
    const snap = await ref.get()
    if (!snap.exists) return
    const data = snap.data() || {}
    if (!force && Date.now() - whole(data.seatsSyncedAt) < SYNC_GAP_MS) return
    const sum = await shardSum(db, eventId)
    const base = seatBaseOf(data)
    await ref.set(
      {
        // 칸 밖의 자리는 처음 한 번만 적습니다. 그 뒤로는 취소가 트랜잭션으로 고칩니다
        ...(data.seatBase === undefined ? { seatBase: base } : {}),
        shardSeats: sum,
        reservedCount: base + sum,
        seatsSyncedAt: Date.now(),
      },
      { merge: true },
    )
  } catch (error) {
    console.warn('[seats] 합계를 못 적었습니다', eventId, error?.code || error?.message || error)
  }
}

/** 공연을 지울 때 칸도 지웁니다 */
export async function removeSeatShards(db, eventId) {
  await Promise.all(range().map((i) => shardRef(db, eventId, i).delete().catch(() => {})))
}
