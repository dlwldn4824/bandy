import crypto from 'crypto'
import { getApps } from 'firebase-admin/app'
import { getMessaging } from 'firebase-admin/messaging'

/**
 * 폰 알림 (웹 푸시) 보내기.
 *
 * 받는 쪽(브라우저가 토큰을 받고, 서비스 워커가 알림을 띄우는 것)은 있었는데
 * **보내는 길이 없었습니다.** 토큰을 서버에 올리지도 않아서, 알림을 켠 사람에게도
 * 아무것도 가지 않았습니다. 여기서 토큰을 받아 두고, 일이 생기면 보냅니다.
 *
 * 알림 하나 못 보냈다고 하던 일이 실패하면 안 됩니다. 이 파일의 함수는 던지지
 * 않습니다 — 못 보내면 조용히 0 을 돌려줍니다.
 */

const PUSH_TOKENS_COLLECTION = 'pushTokens'
const TOKEN_MIN = 20
const TOKEN_MAX = 4096
/** 한 사람이 쓰는 기기 수 — 그보다 많으면 오래된 것부터 버립니다 */
const PER_USER = 8

// 토큰에는 문서 이름에 못 쓰는 글자가 있을 수 있어 해시로 이름을 짓습니다
const docId = (token) => crypto.createHash('sha256').update(token).digest('hex')

export function validPushToken(token) {
  return typeof token === 'string' && token.length >= TOKEN_MIN && token.length <= TOKEN_MAX
}

/** 이 기기의 토큰을 이 사람 것으로 적습니다. 다른 사람이 쓰던 기기면 주인이 바뀝니다 */
export async function savePushToken(db, userId, token) {
  await db
    .collection(PUSH_TOKENS_COLLECTION)
    .doc(docId(token))
    .set({ userId, token, updatedAt: Date.now() })
}

/** 알림을 끈 기기 — 내 것일 때만 지웁니다 */
export async function removePushToken(db, userId, token) {
  const ref = db.collection(PUSH_TOKENS_COLLECTION).doc(docId(token))
  const snap = await ref.get()
  if (!snap.exists) return
  if ((snap.data() || {}).userId !== userId) return
  await ref.delete()
}

async function tokensOf(db, userIds) {
  const out = []
  for (const userId of userIds) {
    const snap = await db.collection(PUSH_TOKENS_COLLECTION).where('userId', '==', userId).get()
    const rows = snap.docs
      .map((d) => d.data() || {})
      .filter((r) => validPushToken(r.token))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, PER_USER)
    for (const r of rows) out.push(r.token)
  }
  return [...new Set(out)]
}

/**
 * 실제로 내보내는 자리. 시험에서는 바꿔 끼웁니다 (`setPushSender`).
 *
 * `notification` 을 싣지 않고 `data` 만 보냅니다. 실으면 브라우저가 알림을 한 번
 * 띄우고 서비스 워커가 또 한 번 띄워서 같은 알림이 둘 옵니다.
 */
let sender = async (tokens, message) => {
  if (!getApps().length) return { failed: [] }
  const res = await getMessaging().sendEachForMulticast({
    tokens,
    data: message,
    webpush: { headers: { Urgency: 'high', TTL: '86400' } },
  })
  const failed = []
  res.responses.forEach((r, i) => {
    const code = r.error?.code || ''
    // 지워진 앱 · 만료된 토큰 — 다음부터 보내지 않습니다
    if (
      code === 'messaging/registration-token-not-registered' ||
      code === 'messaging/invalid-registration-token' ||
      code === 'messaging/invalid-argument'
    ) {
      failed.push(tokens[i])
    }
  })
  return { failed }
}

export function setPushSender(fn) {
  sender = fn
}

/**
 * 이 사람들의 기기로 알림을 보냅니다.
 *
 * @param {{ title: string, body: string, link?: string, tag?: string }} message
 * @returns {Promise<number>} 보낸 기기 수
 */
export async function pushToUsers(db, userIds, message) {
  try {
    const ids = [...new Set((userIds || []).filter(Boolean))]
    if (ids.length === 0) return 0
    const tokens = await tokensOf(db, ids)
    if (tokens.length === 0) return 0
    const { failed } = await sender(tokens, {
      title: String(message.title || '밴디').slice(0, 60),
      body: String(message.body || '').slice(0, 140),
      link: String(message.link || '/ui'),
      tag: String(message.tag || 'bandy'),
    })
    for (const token of failed || []) {
      await db.collection(PUSH_TOKENS_COLLECTION).doc(docId(token)).delete().catch(() => {})
    }
    return tokens.length - (failed || []).length
  } catch (error) {
    console.warn('[push] 못 보냈습니다', error?.code || error?.message || error)
    return 0
  }
}

/**
 * 입금이 확인됐다고 예매한 사람의 기기로 알립니다.
 *
 * 「입금했어요」 를 누른 사람은 그 뒤로 티켓을 몇 번이고 다시 열어 봐야
 * QR 이 열렸는지 알 수 있었습니다. 로그인한 채 예매한 사람에게만 갑니다 —
 * 로그인 없이 한 예매는 누구 기기인지 모릅니다(그쪽은 문자).
 */
export async function pushPaid(db, reservation) {
  if (!reservation?.userId || !reservation?.eventId) return 0
  return pushToUsers(db, [reservation.userId], {
    title: '입금이 확인됐습니다',
    body: `${reservation.eventTitle || '예매한 공연'} · 티켓의 QR이 열렸습니다.`,
    link: `/ui/ticket/${encodeURIComponent(reservation.eventId)}`,
    tag: `paid:${reservation.eventId}`,
  })
}
