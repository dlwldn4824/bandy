/**
 * 시트에서 복사해 붙인 예매자 명단을 읽습니다 — 구글 폼 응답 시트의 줄 그대로.
 *
 * 한 줄에 한 사람. 이름은 처음 나오는 글자 칸, 매수는 한두 자리 숫자,
 * 연락처는 세 자리 이상 숫자의 끝 네 자리입니다. 응답 시각 칸과 제목 줄은
 * 건너뜁니다. 이름 뒤에 오는 글자 칸(「확인했습니다」)은 보지 않습니다.
 */
export interface PastedGuest {
  name: string
  headcount: number
  phoneTail: string
}

const HEADER = /^(성함|이름|예매자|name|타임스탬프|timestamp)$/i
/** 폼 응답 시트의 첫 칸 — 「2026. 12. 25 오후 3:12:44」 */
const looksLikeTime = (cell: string) => /\d{1,2}:\d{2}/.test(cell) || /^\d{4}\s*[.\-/]/.test(cell)

export function parseGuestLines(text: string): PastedGuest[] {
  const out: PastedGuest[] = []
  for (const line of text.split(/\r?\n/)) {
    const byCell = line.split(/\t|,|\s{2,}/).map((c) => c.trim()).filter(Boolean)
    // 칸 구분 없이 「홍길동 2 1234」 처럼 손으로 적은 줄
    const cells = byCell.length > 1 ? byCell : line.trim().split(/\s+/).filter(Boolean)
    let name = ''
    let headcount = 0
    let phoneTail = ''
    for (const cell of cells) {
      // 엑셀이 서식 없이 내준 응답 시각(46381.634)도 건너뜁니다
      if (looksLikeTime(cell) || /^\d+\.\d+$/.test(cell)) continue
      const digits = cell.replace(/\D/g, '')
      if (digits && /^[\d\s-]+(매|장|명|개)?$/.test(cell)) {
        // shortcut: 시트가 앞의 0 을 지운 뒷자리(0012 → 12)는 매수로 읽힙니다. 그런 명단이 나오면 칸 순서로 읽게 바꿉니다
        if (digits.length <= 2) headcount ||= Math.min(20, Math.max(1, Number(digits)))
        else phoneTail ||= digits.slice(-4).padStart(4, '0')
      } else if (!name) {
        name = cell
      }
    }
    if (!name || HEADER.test(name)) continue
    out.push({ name: name.slice(0, 40), headcount: headcount || 1, phoneTail })
  }
  return out
}
