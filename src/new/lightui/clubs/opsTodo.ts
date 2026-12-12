import { isToday, useDesk } from '../pay/clubDesk.ts'

/**
 * 운영진이 지금 할 일 — 확인할 입금과 오늘 공연.
 *
 * 입금 확인과 입장은 운영진이 제일 자주 하는 일인데, 둘 다 홈에서 세 번
 * 눌러야 나왔습니다 (마이 → 공연 관리 → 입금 관리). 이 값을 홈과 마이에
 * 내놓아서 한두 번에 닿게 합니다.
 *
 * 운영진 화면에서만 부릅니다. 부르면 우리 동아리 예매 명단을 받습니다.
 */
export function useOpsTodo() {
  const { rows, shows } = useDesk()
  const soon = Date.now() - 12 * 60 * 60 * 1000
  return {
    /** 통장을 보고 확인해야 하는 예매 — 입금 관리의 「확인 필요」 와 같은 기준 */
    needPay: rows.filter(
      (r) =>
        (r.payState === 'waiting' || r.payState === 'reported') &&
        (r.startsAt === null || r.startsAt >= soon),
    ).length,
    /** 오늘 여는 공연 */
    today: shows.filter((s) => isToday(s.startsAt)),
  }
}
