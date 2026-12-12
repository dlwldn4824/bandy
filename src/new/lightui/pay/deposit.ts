/**
 * 입금 안내의 기한과 계좌.
 *
 * 둘 다 목 데이터에 문자열로 적혀 있었습니다. 그래서 운영 주소에서 이렇게 떴습니다.
 *
 *   「11월 20일 (목) 23:59까지 입금하면 자리가 확정됩니다 · 남은 시간 23:41:02」
 *
 * 11월 22일에요. 기한은 이미 지났는데 하루가 남았다고 합니다. 돈을 보내는 화면의
 * 날짜라 적어 두면 반드시 어긋납니다 — 계산해서 그립니다.
 *
 * 계좌도 같은 이유로 여기로 옮깁니다. 목에 있던 `123456-78-901234 · 밴디 (이지우)`
 * 가 운영 주소에 그대로 떠 있었습니다. 형식이 진짜 계좌와 구분이 안 돼서, 누가
 * 보고 실제로 보내면 돈이 엉뚱한 데로 갑니다. 값이 없으면 **지어내지 않고**
 * 「아직 등록 전」 이라고 말합니다.
 */

import { getBankAccount } from './bankAccount.ts'

/**
 * 계좌는 `bankAccount.ts` 가 들고 있고, **그 값은 서버에서 옵니다** —
 * 운영진이 적으면 동아리 문서에 남습니다.
 *
 * 전에는 여기서 환경 변수(`VITE_BANK_*`)만 읽었습니다. 키를 안 넣은
 * 배포에서는 계좌가 영영 없었고, 넣으면 **모든 공연이 같은 계좌**를
 * 보여 줬습니다. 둘 다 틀려서 그 길을 없앴습니다.
 *
 * **어느 동아리 것인지 꼭 주세요.** 안 주면 보는 사람의 소속으로
 * 떨어지는데, 입금 안내를 보는 사람은 예매자입니다.
 */
export function getBank(clubId?: string) {
  const b = getBankAccount(clubId)
  return { ready: b !== null, name: b?.name ?? '', account: b?.account ?? '', holder: b?.holder ?? '' }
}

/** 계좌가 없을 때 그 자리에 들어가는 말 */
export const BANK_UNSET = {
  title: '입금 계좌가 아직 등록되지 않았어요',
  body: '공연을 연 동아리가 계좌를 등록하면 여기에 뜹니다. 그 전에는 입금하지 마세요.',
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']

/** 기한이 코앞이면 하루 미룹니다 — 세 시간 안에 돈을 보내라고 할 수는 없습니다 */
const MIN_LEFT_MS = 3 * 60 * 60 * 1000

/**
 * 입금 기한 — 오늘 23:59. 세 시간도 안 남았으면 다음 날 23:59.
 *
 * 진짜로는 예매 기록에 기한이 들어 있어야 합니다. 아직 그 기록이 없어서 기준
 * 시각에서 계산합니다. 적어 둔 날짜보다는 낫지만 이것도 임시입니다.
 */
export function deadlineFrom(at: Date = new Date()): Date {
  const due = new Date(at)
  due.setHours(23, 59, 0, 0)
  if (due.getTime() - at.getTime() < MIN_LEFT_MS) due.setDate(due.getDate() + 1)
  return due
}

/** 「11월 23일 (일) 23:59까지 입금하면 자리가 확정됩니다.」 */
export function dueText(due: Date): string {
  const md = `${due.getMonth() + 1}월 ${due.getDate()}일`
  const wd = WEEKDAY[due.getDay()]
  const hh = String(due.getHours()).padStart(2, '0')
  const mm = String(due.getMinutes()).padStart(2, '0')
  return `${md} (${wd}) ${hh}:${mm}까지 입금하면 자리가 확정됩니다.`
}

/** 「23:41:02」. 기한이 지났으면 그렇게 말합니다 — 음수를 00:00:00 으로 감추지 않습니다. */
export function remainText(ms: number): string {
  if (ms <= 0) return '기한이 지났어요'
  const total = Math.floor(ms / 1000)
  const h = String(Math.floor(total / 3600)).padStart(2, '0')
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const s = String(total % 60).padStart(2, '0')
  return `${h}:${m}:${s}`
}
