/**
 * 은행 글에서 예매자 이름과 금액을 찾습니다.
 *
 * 쓰는 곳이 둘입니다.
 *
 *   붙여 넣기   운영진이 은행 앱의 입금 내역을 복사해 붙이면, 기다리는 예매와
 *              맞는 줄을 찾아 보여 줍니다. 확인은 운영진이 보고 누릅니다
 *              (브라우저에서 돕니다. 붙인 글은 서버로 가지 않습니다)
 *   알림 전달   운영진 폰이 넘겨준 은행 입금 알림 한 통을 읽고, 맞는 예매가
 *              하나뿐이면 확인합니다 (`depositNotes.js`)
 *
 * **은행마다 글 모양이 다르고, 그 모양을 다 알지 못합니다.** 그래서 글을
 * 풀어 읽지 않습니다. 거꾸로 갑니다 — 기다리는 예매의 이름과 금액이 그 글에
 * 들어 있는지를 봅니다. 모르는 모양이면 못 찾고 끝나고, 그 예매는 지금처럼
 * 운영진이 눌러 확인합니다. 틀리게 확인하는 것보다 못 찾는 쪽이 낫습니다.
 *
 * 순수한 계산만 있습니다. 브라우저와 서버가 같은 파일을 씁니다.
 */

const NUMBER = /\d{1,3}(?:,\d{3})+|\d+/g
const WORD_CHAR = /[\p{L}\p{N}]/u

/** 빈칸을 뺀 이름. 한 글자 이름은 아무 데나 걸려서 맞추지 않습니다 */
export function matchableName(name) {
  const flat = String(name ?? '').replace(/\s+/g, '').toLowerCase()
  return Array.from(flat).length >= 2 ? flat : ''
}

/**
 * 글 안의 숫자 가운데 금액일 수 있는 것.
 *
 * 날짜 · 시각 · 계좌번호의 토막은 뺍니다. 「잔액」 뒤의 숫자와 나간 돈은
 * 표시만 해 두고, 맞출 때 쓰지 않습니다.
 */
export function amountTokens(text) {
  const out = []
  for (const m of String(text).matchAll(NUMBER)) {
    const start = m.index
    const end = start + m[0].length
    const prev = text[start - 1] ?? ''
    const prev2 = text[start - 2] ?? ''
    const next = text[end] ?? ''
    const next2 = text[end + 1] ?? ''
    // 12/12 · 21:03 · 302-****-1234 · 2026.12.12
    if (/[:/*]/.test(prev) || /[:/*]/.test(next)) continue
    if (prev === '.' && /\d/.test(prev2)) continue
    if (next === '.' && /\d/.test(next2)) continue
    if (next === '-' && /[\d*]/.test(next2)) continue
    if (prev === '-' && /[\d*]/.test(prev2)) continue
    const before = text.slice(Math.max(0, start - 14), start)
    const lineBefore = before.slice(before.lastIndexOf('\n') + 1)
    out.push({
      start,
      end,
      value: Number(m[0].replace(/,/g, '')),
      balance: /잔액\s*[:：]?\s*$/.test(lineBefore),
      out: prev === '-' || /출금/.test(lineBefore),
      // 「5,000」 「5000원」 「+5000」 처럼 돈으로 적힌 숫자
      money: m[0].includes(',') || /^\s?원/.test(text.slice(end, end + 2)) || prev === '+',
    })
  }
  return out
}

/** 글 안에서 그 이름이 **한 낱말로** 나오는 자리. 「김민」 이 「김민수」 에 걸리면 안 됩니다 */
export function nameSpots(text, name) {
  const want = matchableName(name)
  if (!want) return []
  const hay = String(text).toLowerCase()
  const spots = []
  let from = 0
  for (;;) {
    const at = hay.indexOf(want, from)
    if (at < 0) break
    const end = at + want.length
    const prev = hay[at - 1] ?? ''
    const next = hay[end] ?? ''
    const cleanBefore = !WORD_CHAR.test(prev)
    // 「홍길동님」 「홍길동님이」 는 받습니다
    const cleanAfter = !WORD_CHAR.test(next) || next === '님'
    if (cleanBefore && cleanAfter) spots.push({ start: at, end })
    from = at + 1
  }
  return spots
}

function gapBetween(a, b) {
  return a.end <= b.start ? [a.end, b.start] : b.end <= a.start ? [b.end, a.start] : [a.start, a.start]
}

/** 두 자리가 같은 입금 한 건에 속할 만큼 가까운가 — 120자 안, 줄바꿈 세 번 안 */
function near(text, a, b) {
  const [from, to] = gapBetween(a, b)
  if (to - from > 120) return false
  return (text.slice(from, to).match(/\n/g) ?? []).length <= 3
}

/** 운영진에게 보여 줄 토막 — 이름과 금액이 든 줄 */
function snippet(text, a, b) {
  const lo = Math.min(a.start, b.start)
  const hi = Math.max(a.end, b.end)
  const from = text.lastIndexOf('\n', lo - 1) + 1
  const nl = text.indexOf('\n', hi)
  const cut = text.slice(from, nl < 0 ? text.length : nl).replace(/\s+/g, ' ').trim()
  return cut.length > 140 ? `${cut.slice(0, 140)}…` : cut
}

/**
 * 붙여 넣은 입금 내역과 기다리는 예매를 맞춥니다.
 *
 * `wants` — `{ id, name, amount }` 들. 금액은 그 예매가 보내야 하는 돈입니다.
 *
 * 돌려주는 것:
 *   matches   이름과 금액이 가까이 같이 나온 예매 — 확인해도 되는 것
 *   differs   이름은 나오는데 금액이 다른 예매 — 운영진이 보고 정합니다
 *   unclear   이름과 금액이 같은 예매가 둘 이상이라 누구 돈인지 가릴 수 없는 것
 */
export function matchPaste(text, wants) {
  const body = String(text ?? '')
  const tokens = amountTokens(body)
  const matches = []
  const differs = []
  const unclear = []

  const groups = new Map()
  for (const w of wants) {
    const name = matchableName(w.name)
    if (!name || !(w.amount > 0)) continue
    const key = `${name}\n${w.amount}`
    groups.set(key, [...(groups.get(key) ?? []), w])
  }

  for (const group of groups.values()) {
    const { name, amount } = group[0]
    const spots = nameSpots(body, name)
    if (spots.length === 0) continue

    /*
      이름 하나에 딸린 금액은 **가장 가까운 돈**입니다. 같은 줄에 있으면 그것,
      없으면 위아래 줄에서 가장 가까운 것. 금액이 같은 숫자를 근처에서 아무거나
      집으면 옆 사람의 입금이 이 사람 것으로 맞춰집니다.
    */
    let hit = null
    let other = null
    for (const spot of spots) {
      const lineFrom = body.lastIndexOf('\n', spot.start - 1) + 1
      const nl = body.indexOf('\n', spot.end)
      const lineTo = nl < 0 ? body.length : nl
      const best = tokens
        .filter((t) => !t.balance && (t.money || t.out || t.value === amount) && near(body, spot, t))
        .map((t) => {
          const [from, to] = gapBetween(spot, t)
          return { t, rank: (t.start >= lineFrom && t.end <= lineTo ? 0 : 1000) + (to - from) }
        })
        .sort((x, y) => x.rank - y.rank)[0]?.t
      // 나간 돈이면 이 자리는 입금이 아닙니다
      if (!best || best.out) continue
      if (best.value === amount) {
        hit = { spot, token: best }
        break
      }
      if (!other && best.value >= 100) other = { spot, token: best }
    }
    if (hit) {
      const line = snippet(body, hit.spot, hit.token)
      if (group.length > 1) for (const w of group) unclear.push({ id: w.id, line })
      else matches.push({ id: group[0].id, line })
    } else if (other) {
      // 이름은 있는데 금액이 다릅니다 — 운영진이 보고 정합니다
      const line = snippet(body, other.spot, other.token)
      for (const w of group) differs.push({ id: w.id, seen: other.token.value, line })
    }
  }
  return { matches, differs, unclear }
}

/** 들어온 돈을 알리는 글인가. 나간 돈 알림과 광고는 여기서 걸러집니다 */
export function looksLikeDeposit(text) {
  const body = String(text ?? '')
  if (/출금/.test(body)) return false
  return /입금|보냈|받았|들어왔/.test(body)
}

/**
 * 은행 입금 알림 한 통과 기다리는 예매를 맞춥니다.
 *
 * 사람이 보지 않고 확인까지 가는 길이라 붙여 넣기보다 좁게 봅니다. 맞는
 * 예매가 **정확히 하나**일 때만 `match` 입니다.
 *
 *   not_deposit     들어온 돈 알림이 아닙니다
 *   no_match        맞는 예매가 없습니다
 *   match           `id` 하나
 *   ambiguous       이름과 금액이 같은 예매가 여럿 — `ids`
 *   amount_differs  이름은 하나로 맞는데 금액이 다릅니다 — `id`, `seen`
 */
export function matchNote(text, wants) {
  const body = String(text ?? '').slice(0, 1000)
  if (!looksLikeDeposit(body)) return { kind: 'not_deposit' }

  const tokens = amountTokens(body).filter((t) => !t.balance && !t.out)
  const named = wants.filter((w) => w.amount > 0 && nameSpots(body, w.name).length > 0)
  if (named.length === 0) return { kind: 'no_match' }

  const exact = named.filter((w) => tokens.some((t) => t.value === w.amount))
  if (exact.length === 1) return { kind: 'match', id: exact[0].id }
  if (exact.length > 1) return { kind: 'ambiguous', ids: exact.map((w) => w.id) }

  const money = tokens.filter((t) => t.money && t.value >= 100)
  if (named.length === 1 && money.length === 1) {
    return { kind: 'amount_differs', id: named[0].id, seen: money[0].value }
  }
  return { kind: 'no_match' }
}
