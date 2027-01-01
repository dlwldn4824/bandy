/**
 * 이미 한 예매에 더 사는 것 — 서버로 보낼 매수 · 굿즈를 셉니다.
 *
 * 서버의 예매는 「공연 + 연락처」 에 하나라, 다시 보내면 매수와 굿즈를 **갈아 끼웁니다**.
 * 예매 화면은 그걸 모르고 고른 매수만 보냈습니다. 1매를 예매한 사람이 「추가로
 * 예매하기」 에서 1매를 고르면 2매가 아니라 그대로 1매였고, 담아 둔 굿즈는 사라졌습니다.
 * 그래서 이미 가진 것에 고른 것을 더해서 보냅니다.
 */
export interface Counted {
  id: string
  qty: number
}

/** 서버(`clubEventsApi` reserve)가 받는 상한과 같습니다 — 매수도 품목당 수량도 10 */
export const BOOK_MAX = 10

export function addMore(
  had: { headcount: number; addons?: Counted[] } | null,
  tickets: number,
  picked: Counted[],
): { headcount: number; addons: Counted[] } {
  const qty = new Map<string, number>()
  for (const a of had?.addons ?? []) qty.set(a.id, a.qty)
  for (const a of picked) qty.set(a.id, (qty.get(a.id) ?? 0) + a.qty)
  return {
    headcount: Math.min(BOOK_MAX, (had?.headcount ?? 0) + tickets),
    addons: [...qty]
      .filter(([, n]) => n > 0)
      .map(([id, n]) => ({ id, qty: Math.min(BOOK_MAX, n) })),
  }
}
