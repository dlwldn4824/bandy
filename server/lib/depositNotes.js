/**
 * 운영진 폰이 넘겨준 은행 입금 알림으로 예매를 확인합니다.
 *
 * 은행 계좌를 밖에서 읽을 길은 없습니다. 그런데 통장 주인의 폰에는 돈이
 * 들어올 때마다 은행 알림이 옵니다. 그 알림을 밴디로 넘겨주는 앱을 폰에
 * 깔아 두면(안드로이드의 알림 전달 앱), 밴디는 그 글에서 기다리는 예매의
 * 이름과 금액을 찾아 확인합니다. 밖의 유료 서비스가 필요 없고, 동아리가
 * 몇이든 돈이 들지 않습니다.
 *
 *   주소 만들기   운영진이 앱에서 누릅니다 → 긴 열쇠가 든 주소가 한 번 나옵니다
 *   알림 받기     POST /api/deposit-note?k=<열쇠>  (몸통은 알림 글)
 *
 * **지키는 것**
 *
 * - 열쇠는 서버에 해시로만 남습니다. 주소는 만든 그때만 보입니다
 * - 알림 글은 **저장하지도 적지도(로그) 않습니다.** 잔액이 들어 있습니다.
 *   남기는 것은 「언제 받았고 어떻게 됐는지」 한 줄입니다
 * - 맞는 예매가 **정확히 하나**일 때만 확인합니다. 이름과 금액이 같은 예매가
 *   둘이거나 금액이 다르면 확인하지 않고, 입금 관리 화면에 까닭을 적습니다
 * - 같은 알림이 두 번 와도(전달 앱의 재시도) 한 번만 셉니다
 *
 * 열쇠를 아는 사람은 「이 이름으로 이 금액이 들어왔다」 고 말할 수 있습니다.
 * 운영진이 손으로 누르는 확인과 같은 힘이라, 열쇠는 운영진 폰 밖으로 나가면
 * 안 됩니다. 새로 만들면 옛 열쇠는 그 자리에서 죽습니다.
 */

import crypto from 'node:crypto'
import { Buffer } from 'node:buffer'
import { getAdminDb } from './firebaseAdmin.js'
import {
  CLUBS_COLLECTION,
  CLUB_EVENTS_COLLECTION,
  EVENT_RESERVATIONS_COLLECTION,
  normalizeCount,
  normalizePayState,
  statusForPayState,
  toMillis,
} from './bandyCore.js'
import { notifyPaid } from './bookingSms.js'
import { pushPaid } from './push.js'
import { closeInvoice } from './autoDeposit.js'
import { matchNote } from './depositText.js'

export const DEPOSIT_HOOKS_COLLECTION = 'depositHooks'

const sha = (text) => crypto.createHash('sha256').update(String(text)).digest('hex')

function hookView(hook) {
  if (!hook?.hash) return { active: false, createdAt: null, lastAt: null, lastResult: '' }
  return {
    active: true,
    createdAt: toMillis(hook.createdAt),
    lastAt: toMillis(hook.lastAt),
    lastResult: typeof hook.lastResult === 'string' ? hook.lastResult : '',
  }
}

/**
 * 운영진이 주소를 보고 · 만들고 · 끕니다. 누가 부를 수 있는지는 부르는 쪽
 * (`clubEventsApi` 의 `requireClubAccess`)이 가립니다.
 */
export async function depositHookAction(db, clubId, op) {
  const clubRef = db.collection(CLUBS_COLLECTION).doc(clubId)
  const club = await clubRef.get()
  if (!club.exists) return { status: 404, json: { ok: false, error: 'club_not_found' } }
  const old = club.data()?.depositHook || null

  if (op === 'create' || op === 'revoke') {
    if (old?.hash) await db.collection(DEPOSIT_HOOKS_COLLECTION).doc(old.hash).delete()
  }
  if (op === 'revoke') {
    await clubRef.set({ depositHook: null, updatedAt: new Date() }, { merge: true })
    return { status: 200, json: { ok: true, hook: hookView(null) } }
  }
  if (op === 'create') {
    const key = crypto.randomBytes(24).toString('base64url')
    const hook = { hash: sha(key), createdAt: new Date(), lastAt: null, lastResult: '' }
    await db.collection(DEPOSIT_HOOKS_COLLECTION).doc(hook.hash).set({ clubId, createdAt: hook.createdAt })
    await clubRef.set({ depositHook: hook, updatedAt: new Date() }, { merge: true })
    // 열쇠는 여기서 한 번만 나갑니다
    return { status: 200, json: { ok: true, hook: hookView(hook), key } }
  }
  return { status: 200, json: { ok: true, hook: hookView(old) } }
}

/** 전달 앱마다 몸통 모양이 다릅니다. 글자로 된 값을 다 모아 한 글로 봅니다 */
function textOf(body) {
  const parts = []
  const walk = (value, depth) => {
    if (parts.length >= 20 || depth > 3) return
    if (typeof value === 'string') {
      if (value.trim()) parts.push(value)
    } else if (Buffer.isBuffer(value)) {
      parts.push(value.toString('utf8'))
    } else if (value && typeof value === 'object') {
      for (const v of Object.values(value)) walk(v, depth + 1)
    }
  }
  walk(body, 0)
  return parts.join('\n').slice(0, 1000).trim()
}

/** 이 동아리에서 입금을 기다리는 예매와, 각자 보내야 하는 돈 */
async function waitingOf(db, clubId) {
  const snap = await db.collection(EVENT_RESERVATIONS_COLLECTION).where('clubId', '==', clubId).get()
  const waiting = snap.docs.filter((d) => {
    const state = normalizePayState(d.data()?.payState, d.data()?.status)
    return state === 'waiting' || state === 'reported'
  })
  const prices = new Map()
  for (const id of new Set(waiting.map((d) => d.data()?.eventId).filter(Boolean))) {
    const event = await db.collection(CLUB_EVENTS_COLLECTION).doc(id).get()
    prices.set(id, event.exists ? normalizeCount(event.data()?.price, { max: 1000000, fallback: 0 }) : 0)
  }
  return waiting.map((d) => {
    const data = d.data() || {}
    const headcount = normalizeCount(data.headcount, { min: 1, max: 20, fallback: 1 })
    return { id: d.id, name: data.name || '', amount: (prices.get(data.eventId) ?? 0) * headcount }
  })
}

async function remember(db, clubId, result) {
  const ref = db.collection(CLUBS_COLLECTION).doc(clubId)
  const hook = (await ref.get()).data()?.depositHook
  if (!hook?.hash) return
  await ref.set({ depositHook: { ...hook, lastAt: new Date(), lastResult: result } }, { merge: true })
}

/** POST /api/deposit-note?k=<열쇠> */
export async function handleDepositNoteRequest(req, res) {
  try {
    const key = String(req.query?.k || req.headers?.['x-bandy-key'] || '').trim()
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(key)) return res.status(404).json({ ok: false, error: 'unknown_key' })

    const db = getAdminDb()
    const hook = await db.collection(DEPOSIT_HOOKS_COLLECTION).doc(sha(key)).get()
    const clubId = hook.exists ? hook.data()?.clubId : ''
    if (!clubId) return res.status(404).json({ ok: false, error: 'unknown_key' })

    // 주소가 살아 있는지 브라우저로 열어 볼 수 있게
    if (req.method === 'GET') return res.status(200).json({ ok: true, ready: true })
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method_not_allowed' })

    const text = textOf(req.body)
    if (!text) return res.status(400).json({ ok: false, error: 'no_text' })

    const found = matchNote(text, await waitingOf(db, clubId))
    const col = db.collection(EVENT_RESERVATIONS_COLLECTION)
    let result = found.kind

    if (found.kind === 'match') {
      // 같은 알림이 다시 온 것이면 세지 않습니다 — 이름과 금액이 같은 다음
      // 예매가 앞사람의 알림으로 확인되면 안 됩니다
      const noteHash = sha(`${clubId}\n${text}`)
      const seen = await col.where('autoNoteHash', '==', noteHash).get()
      if (!seen.empty) {
        result = 'duplicate'
      } else {
        const ref = col.doc(found.id)
        const cur = (await ref.get()).data() || {}
        await ref.set(
          {
            payState: 'confirmed',
            status: statusForPayState('confirmed'),
            paidAt: new Date(),
            paidBy: 'auto',
            autoPayState: 'paid',
            autoNoteHash: noteHash,
            updatedAt: new Date(),
          },
          { merge: true },
        )
        // 다른 길(페이싱크)로 기다리던 주문이 있으면 닫습니다
        await closeInvoice(ref, cur, 'confirmed_by_note')
        await notifyPaid(db, { ref, reservation: cur })
        await pushPaid(db, cur)
        result = 'confirmed'
      }
    } else if (found.kind === 'ambiguous') {
      for (const id of found.ids) await col.doc(id).set({ autoPayState: 'conflict' }, { merge: true })
    } else if (found.kind === 'amount_differs') {
      await col.doc(found.id).set({ autoPayState: 'amount_mismatch' }, { merge: true })
    }

    await remember(db, clubId, result)
    return res.status(200).json({ ok: true, result })
  } catch (error) {
    // 알림 글은 적지 않습니다
    console.error('[depositNotes] error:', error?.message || 'unknown')
    return res.status(503).json({ ok: false, error: 'try_again' })
  }
}
