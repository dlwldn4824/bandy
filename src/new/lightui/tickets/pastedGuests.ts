/**
 * 시트에서 복사해 붙인 예매자 명단을 읽습니다 — 구글 폼 응답 시트의 줄 그대로.
 *
 * **제목 줄이 있으면 제목으로 칸을 찾습니다**(`tableToGuests`). 「이름 · 성함」 칸이 이름,
 * 「매수 · 인원」 칸이 매수, 「연락처 · 전화」 칸의 끝 네 자리가 뒷자리입니다. 전에는 칸을
 * 모양으로만 짐작해서, 이메일을 받는 폼은 이메일이, 소속을 먼저 묻는 폼은 동아리 이름이
 * 예매자 이름이 됐고, 학번 칸이 전화번호로, 나이 칸이 매수로 읽혔습니다.
 *
 * 제목 줄이 없으면 모양으로 읽습니다. 한 줄에 한 사람. 이름은 처음 나오는 글자 칸,
 * 매수는 한두 자리 숫자, 연락처는 세 자리 이상 숫자의 끝 네 자리입니다. 응답 시각 ·
 * 날짜 · 이메일 칸은 건너뜁니다. 이름 뒤에 오는 글자 칸(「확인했습니다」)은 보지 않습니다.
 */
export interface PastedGuest {
  name: string
  headcount: number
  phoneTail: string
}

const HEADER = /^(성함|이름|예매자|name|타임스탬프|timestamp)$/i
/** 폼 응답 시트의 첫 칸 — 「2026. 12. 25 오후 3:12:44」 */
const looksLikeTime = (cell: string) =>
  /\d{1,2}:\d{2}/.test(cell) || /^\d{4}\s*[.\-/]/.test(cell) || /^\d{1,2}[./]\d{1,2}[./]\d{2,4}$/.test(cell)

/** 제목 칸이 무엇을 묻는가 */
const NAME_H = /성함|이름|예매자|name/i
/** 「동아리 이름」 「팀 이름」 「곡 이름」 은 사람 이름이 아닙니다 */
const NOT_PERSON = /동아리|밴드|팀|공연|학교|소속|학과|곡|노래|계좌|은행/
const PAYER_H = /입금자/
const COUNT_H = /매수|인원|수량|장수|티켓|몇\s*(명|매|장|분)|예매\s*수/
const PHONE_H = /연락처|전화|휴대|핸드폰|폰\s*번호|뒷\s*자리|phone|tel|h\.?p/i

/** 내려받는 양식의 제목 줄 — 이 제목 그대로면 어느 칸인지 헷갈릴 일이 없습니다 */
export const TEMPLATE_HEAD = ['이름', '매수', '연락처']
/** 양식 둘째 시트에 적어 두는 예시. 읽는 것은 첫 시트뿐이라 예매자로 들어가지 않습니다 */
export const TEMPLATE_SAMPLE = [
  ['홍길동', 2, '010-1234-5678'],
  ['김하나', 1, '5678'],
]

/** 「2매」 「1인 2매」 「2명 (본인 포함)」 「2」 → 2. 못 읽으면 1 */
function countOf(cell: string): number {
  const m = cell.match(/(\d+)\s*(매|장)/) ?? cell.match(/(\d+)\s*(명|인|개|분)/) ?? cell.match(/(\d+)/)
  return m ? Math.min(20, Math.max(1, Number(m[1]))) : 1
}

/**
 * 표(줄 × 칸)에서 제목 줄을 찾아 예매자를 읽습니다. 제목 줄이 없으면 `null` 입니다.
 * 제목은 위에서 다섯 줄 안에서 찾습니다 — 폼 이름이나 안내 줄이 위에 붙은 시트가 있습니다.
 */
export function tableToGuests(rows: string[][]): PastedGuest[] | null {
  const clean = (c: unknown) => String(c ?? '').replace(/\s+/g, ' ').trim()
  for (let at = 0; at < Math.min(5, rows.length); at++) {
    const head = rows[at].map(clean)
    const person = (c: string) => c.length <= 40 && !NOT_PERSON.test(c)
    let nameAt = head.findIndex((c) => NAME_H.test(c) && !PAYER_H.test(c) && person(c))
    // 이름 칸 없이 「입금자명」 만 받은 폼
    if (nameAt === -1) nameAt = head.findIndex((c) => PAYER_H.test(c) && c.length <= 40)
    if (nameAt === -1) continue
    const countAt = head.findIndex((c, i) => i !== nameAt && COUNT_H.test(c))
    const phoneAt = head.findIndex((c, i) => i !== nameAt && i !== countAt && PHONE_H.test(c) && !/계좌/.test(c))
    const out: PastedGuest[] = []
    for (const row of rows.slice(at + 1)) {
      const name = clean(row[nameAt]).replace(/,/g, ' ')
      if (!name) continue
      const digits = phoneAt === -1 ? '' : clean(row[phoneAt]).replace(/\D/g, '')
      out.push({
        name: name.slice(0, 40),
        headcount: countAt === -1 ? 1 : countOf(clean(row[countAt])),
        // 시트가 앞의 0 을 지운 뒷자리(0012 → 12)도 칸을 알면 채워 읽습니다
        phoneTail: digits ? digits.slice(-4).padStart(4, '0') : '',
      })
    }
    return out
  }
  return null
}

/**
 * 엑셀 · CSV 에서 읽은 표를 붙여 넣는 칸에 풀 글로. 제목 줄을 알아봤으면 「이름 · 매수 · 뒷자리」
 * 세 칸으로 간추려서, 무엇이 추가될지 그대로 보이고 고칠 수 있게 합니다.
 */
export function tableToText(rows: string[][]): string {
  const guests = tableToGuests(rows)
  if (guests) return guests.map((g) => [g.name, g.headcount, g.phoneTail].filter((v) => v !== '').join('\t')).join('\n')
  return rows.map((r) => r.map((c) => String(c ?? '').replace(/\s+/g, ' ').trim()).join('\t')).join('\n')
}

export function parseGuestLines(text: string): PastedGuest[] {
  // 시트에서 제목 줄까지 같이 복사했으면 제목으로 칸을 찾습니다
  if (text.includes('\t')) {
    const table = tableToGuests(text.split(/\r?\n/).map((line) => line.split('\t')))
    if (table) return table
  }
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
      if (looksLikeTime(cell) || /^\d+\.\d+$/.test(cell) || cell.includes('@')) continue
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
