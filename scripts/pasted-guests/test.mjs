/** `npm run test:pasted-guests` — 붙여 넣은 명단을 제대로 읽는지 */
import assert from 'node:assert/strict'
import { parseGuestLines, tableToGuests, tableToText, TEMPLATE_HEAD, TEMPLATE_SAMPLE } from '../../src/new/lightui/tickets/pastedGuests.ts'

// 구글 폼 응답 시트를 그대로 복사한 모양 (제목 줄 · 응답 시각 · 동의 칸 포함)
const sheet = [
  '타임스탬프\t성함\t예매 수량\t전화번호 뒷자리\t동의',
  '2026. 12. 25 오후 3:12:44\t홍길동\t2\t1234\t확인했습니다.',
  '2026. 12. 26 오전 10:01:09\t김하나\t1매\t0042\t확인했습니다.',
  '',
  '2026. 12. 27 오후 9:30:00\tLee Jiwoo\t3\t010-9876-5432\t확인했습니다.',
].join('\n')
assert.deepEqual(parseGuestLines(sheet), [
  { name: '홍길동', headcount: 2, phoneTail: '1234' },
  { name: '김하나', headcount: 1, phoneTail: '0042' },
  { name: 'Lee Jiwoo', headcount: 3, phoneTail: '5432' },
])

// 손으로 적은 줄 · 쉼표 · 매수나 뒷자리가 빠진 줄
assert.deepEqual(parseGuestLines('박둘 2 7777\n최셋, 5678\n정넷'), [
  { name: '박둘', headcount: 2, phoneTail: '7777' },
  { name: '최셋', headcount: 1, phoneTail: '5678' },
  { name: '정넷', headcount: 1, phoneTail: '' },
])

// 시트가 앞의 0 을 지운 뒷자리(세 자리)는 0 을 채웁니다
assert.deepEqual(parseGuestLines('오다섯\t1\t123'), [{ name: '오다섯', headcount: 1, phoneTail: '0123' }])
assert.deepEqual(parseGuestLines('  \n\n'), [])

// 엑셀 파일 — 화면이 하는 것과 같은 길(첫 시트 → 탭으로 나눈 글)로 읽습니다
{
  const XLSX = await import('xlsx')
  const sheet = XLSX.utils.aoa_to_sheet([
    ['타임스탬프', '성함', '예매 수량', '전화번호', '동의'],
    [46381.634, '엑셀하나', 2, '010-1234-5678', '확인했습니다.'],
    [46382.1, '엑셀둘', 1, 1098765432, '확인했습니다.'],
  ])
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, '응답')
  const again = XLSX.read(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), { type: 'array' })
  const text = XLSX.utils.sheet_to_csv(again.Sheets[again.SheetNames[0]], { FS: '\t', blankrows: false })
  assert.deepEqual(parseGuestLines(text), [
    { name: '엑셀하나', headcount: 2, phoneTail: '5678' },
    { name: '엑셀둘', headcount: 1, phoneTail: '5432' },
  ])
}

// 엑셀 파일을 칸 단위로 — 화면이 하는 것과 같은 길(첫 시트 → 줄 × 칸 → 붙여 넣는 칸의 글 → 읽기)
{
  const XLSX = await import('xlsx')
  const viaFile = (rows) => {
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), '응답')
    const again = XLSX.read(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), { type: 'array' })
    const table = XLSX.utils.sheet_to_json(again.Sheets[again.SheetNames[0]], { header: 1, raw: false, defval: '', blankrows: false })
    return parseGuestLines(tableToText(table))
  }
  const t = new Date(2026, 11, 25, 15, 12, 44)
  const hong = { name: '홍길동', headcount: 2, phoneTail: '5678' }
  // 구글 폼 응답 그대로 — 응답 시각이 날짜로만 찍혀도 이름이 되지 않습니다
  assert.deepEqual(viaFile([['타임스탬프', '성함', '연락처', '예매 매수', '입금 확인'], [t, '홍길동', '010-1234-5678', '2매', '확인했습니다'], [t, '김하나', '01098765678', 1, '네']]), [
    hong,
    { name: '김하나', headcount: 1, phoneTail: '5678' },
  ])
  // 이메일을 받는 폼 · 소속을 먼저 묻는 폼 — 이름 칸을 제목으로 찾습니다
  assert.deepEqual(viaFile([['타임스탬프', '이메일 주소', '성함', '연락처', '매수'], [t, 'gildong@example.com', '홍길동', '010-1234-5678', 2]]), [hong])
  assert.deepEqual(viaFile([['타임스탬프', '소속 동아리 이름', '이름', '전화번호', '매수'], [t, '노을', '홍길동', '010-1234-5678', 2]]), [hong])
  // 긴 제목은 예매자가 되지 않습니다
  assert.deepEqual(viaFile([['이름(입금자명과 같게)', '매수', '전화번호 뒷자리'], ['홍길동', 2, '5678']]), [hong])
  // 여러 줄로 적은 답이 사람으로 늘지 않습니다
  assert.deepEqual(viaFile([['타임스탬프', '성함', '연락처', '매수', '하고 싶은 말'], [t, '홍길동', '010-1234-5678', 2, '기대돼요\n화이팅'], [t, '김하나', '010-9876-5678', 1, '']]).map((g) => g.name), ['홍길동', '김하나'])
  // 학번이 전화번호로, 나이가 매수로 읽히지 않습니다
  assert.deepEqual(viaFile([['성함', '학번', '나이', '연락처', '매수'], ['홍길동', 2021123456, 23, '010-1234-5678', 2]]), [hong])
  // 시트가 앞의 0 을 지운 뒷자리도 칸을 알면 채웁니다
  assert.deepEqual(viaFile([['이름', '매수', '뒷자리'], ['홍길동', 1, 12]]), [{ name: '홍길동', headcount: 1, phoneTail: '0012' }])
  // 매수 칸이 없으면 1매, 「1인 2매」 는 2매
  assert.deepEqual(viaFile([['성함', '연락처'], ['홍길동', '010-1234-5678']]), [{ ...hong, headcount: 1 }])
  assert.deepEqual(viaFile([['성함', '매수'], ['홍길동', '1인 2매']]), [{ name: '홍길동', headcount: 2, phoneTail: '' }])
  // 이름 칸 없이 입금자명만 받은 폼, 위에 안내 줄이 붙은 시트
  assert.deepEqual(viaFile([['노을 공연 예매 명단'], ['입금자명', '수량'], ['홍길동', 2]]), [{ name: '홍길동', headcount: 2, phoneTail: '' }])
  // 제목 줄이 없으면 표로 읽지 않고 모양으로 읽습니다
  assert.equal(tableToGuests([['홍길동', '2', '5678']]), null)
  assert.deepEqual(viaFile([['홍길동', 2, '5678']]), [hong])
}
// 제목 줄까지 같이 복사해 붙여 넣은 시트 — 이메일 칸이 있어도 이름을 찾습니다
assert.deepEqual(parseGuestLines('타임스탬프\t이메일 주소\t성함\t매수\n12/25/26\ta@example.com\t홍길동\t2'), [{ name: '홍길동', headcount: 2, phoneTail: '' }])
// 제목 없이 붙여 넣어도 날짜 · 이메일은 이름이 되지 않습니다
assert.deepEqual(parseGuestLines('12/25/26\ta@example.com\t홍길동\t2\t1234'), [{ name: '홍길동', headcount: 2, phoneTail: '1234' }])
// 내려받는 양식 — 빈 채로 올리면 0명, 예시 줄을 채우면 그대로 읽힙니다
assert.deepEqual(tableToGuests([TEMPLATE_HEAD]), [])
assert.deepEqual(tableToGuests([TEMPLATE_HEAD, ...TEMPLATE_SAMPLE.map((r) => r.map(String))]), [
  { name: '홍길동', headcount: 2, phoneTail: '5678' },
  { name: '김하나', headcount: 1, phoneTail: '5678' },
])
console.log('pasted-guests ok')
